package main

import (
	"encoding/json"
	"testing"
)

func TestControllerSnapshotPreservesRightStickVerticalAxis(t *testing.T) {
	for _, rightY := range []int16{-32768, 0, 32767} {
		frame := snapshot{
			ForegroundPID: 42,
			Controllers: []controller{{
				Index: 0, Buttons: 0x0200, LeftX: 120, LeftY: -240, RightY: rightY,
			}},
		}
		encoded, err := json.Marshal(frame)
		if err != nil {
			t.Fatal(err)
		}
		var wire struct {
			ForegroundPID uint32 `json:"foregroundPid"`
			Controllers   []struct {
				Buttons uint16 `json:"buttons"`
				LeftX   int16  `json:"leftX"`
				LeftY   int16  `json:"leftY"`
				RightY  *int16 `json:"rightY"`
			} `json:"controllers"`
		}
		if err := json.Unmarshal(encoded, &wire); err != nil {
			t.Fatal(err)
		}
		if wire.ForegroundPID != 42 || len(wire.Controllers) != 1 {
			t.Fatalf("snapshot identity changed: %s", encoded)
		}
		pad := wire.Controllers[0]
		if pad.RightY == nil || *pad.RightY != rightY {
			t.Fatalf("rightY must retain its signed XInput value %d: %s", rightY, encoded)
		}
		if pad.Buttons != 0x0200 || pad.LeftX != 120 || pad.LeftY != -240 {
			t.Fatalf("existing controller fields changed: %s", encoded)
		}
	}
}
