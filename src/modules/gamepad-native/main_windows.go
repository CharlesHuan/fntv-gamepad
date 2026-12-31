package main

import (
	"encoding/json"
	"io"
	"os"
	"syscall"
	"time"
	"unsafe"
)

type xinputGamepad struct {
	Buttons      uint16
	LeftTrigger  uint8
	RightTrigger uint8
	LeftX        int16
	LeftY        int16
	RightX       int16
	RightY       int16
}

type xinputState struct {
	Packet  uint32
	Gamepad xinputGamepad
}

type controller struct {
	Index        uint32 `json:"index"`
	Buttons      uint16 `json:"buttons"`
	LeftTrigger  uint8  `json:"leftTrigger"`
	RightTrigger uint8  `json:"rightTrigger"`
	LeftX        int16  `json:"leftX"`
	LeftY        int16  `json:"leftY"`
	RightY       int16  `json:"rightY"`
}

type snapshot struct {
	ForegroundPID uint32       `json:"foregroundPid"`
	Controllers   []controller `json:"controllers"`
}

func main() {
	// The parent owns stdin. End the helper if the parent exits unexpectedly.
	go func() {
		_, _ = io.Copy(io.Discard, os.Stdin)
		os.Exit(0)
	}()

	var getState *syscall.LazyProc
	for _, name := range []string{"xinput1_4.dll", "xinput1_3.dll", "xinput9_1_0.dll"} {
		candidate := syscall.NewLazyDLL(name).NewProc("XInputGetState")
		if candidate.Find() == nil {
			getState = candidate
			break
		}
	}
	if getState == nil {
		os.Stderr.WriteString("XInput is unavailable\n")
		os.Exit(1)
	}

	user32 := syscall.NewLazyDLL("user32.dll")
	foregroundWindow := user32.NewProc("GetForegroundWindow")
	windowProcessID := user32.NewProc("GetWindowThreadProcessId")
	encoder := json.NewEncoder(os.Stdout)
	ticker := time.NewTicker(time.Second / 30)
	defer ticker.Stop()
	for range ticker.C {
		frame := snapshot{Controllers: make([]controller, 0, 4)}
		window, _, _ := foregroundWindow.Call()
		windowProcessID.Call(window, uintptr(unsafe.Pointer(&frame.ForegroundPID)))
		for index := uint32(0); index < 4; index++ {
			var state xinputState
			result, _, _ := getState.Call(uintptr(index), uintptr(unsafe.Pointer(&state)))
			if result != 0 {
				continue
			}
			pad := state.Gamepad
			frame.Controllers = append(frame.Controllers, controller{
				Index: index, Buttons: pad.Buttons, LeftTrigger: pad.LeftTrigger,
				RightTrigger: pad.RightTrigger, LeftX: pad.LeftX, LeftY: pad.LeftY,
				RightY: pad.RightY,
			})
		}
		if encoder.Encode(frame) != nil {
			return
		}
	}
}
