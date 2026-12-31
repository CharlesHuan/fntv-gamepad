const { ipcRenderer } = require('electron');
let panel;

// Cancel held test inputs before the production preload removes its IPC listener.
window.addEventListener('pagehide', () => {
    panel?.dispose();
    panel = undefined;
}, { once: true });

require('../../dest/preload/index.js');

const { ScreenControllerPanel } = require('../../dest/preload/gamepad/screenController.js');

function installTestController() {
    if (panel) return;
    panel = new ScreenControllerPanel({
        handleAction: action => ipcRenderer.emit('gamepad-action', {}, action),
        toggleFullscreen: () => ipcRenderer.send('gamepad-command', 'fullscreen'),
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installTestController, { once: true });
} else {
    installTestController();
}
