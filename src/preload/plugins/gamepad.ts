import { ipcRenderer } from 'electron';
import { HookType, registerHook } from '../core/hooks';
import { GamepadController, isGamepadAction } from '../gamepad/controller';

let controller: GamepadController | null = null;

function install(): void {
    if (controller) return;
    controller = new GamepadController({
        sendCommand: (command) => ipcRenderer.send('gamepad-command', command),
    });
}

function handleAction(_event: Electron.IpcRendererEvent, action: unknown): void {
    if (!isGamepadAction(action)) return;
    install();
    controller?.handleAction(action);
}

registerHook(HookType.OnReady, install);
ipcRenderer.on('gamepad-action', handleAction);
window.addEventListener('pagehide', () => {
    ipcRenderer.off('gamepad-action', handleAction);
    controller?.dispose();
    controller = null;
}, { once: true });
