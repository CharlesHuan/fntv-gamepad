import { app, IpcMainEvent } from 'electron';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { GamepadInput, parseControllerSnapshot } from '../../common/gamepadInput';
import { getMainWindow } from '../../common/mainwin';
import { registerHandler } from '../core/ipcHandler';
import { registerAppHook } from '../core/appHook';
import { controlCurrentPlayer, getCurrentPlayerProcessId, updatePlayerForegroundProcess } from './media';
import * as log from '../../../modules/logger';

let helper: ChildProcess | null = null;
let restartTimer: NodeJS.Timeout | null = null;
let stopping = false;
let restartAttempts = 0;
let nativeHoverToken: string | null = null;
const input = new GamepadInput();

function startInputHelper(): void {
    const root = app.isPackaged ? path.dirname(process.execPath) : app.getAppPath();
    const helperPath = path.join(root, 'third_party', 'gamepad', 'fntv-gamepad-input.exe');
    if (!fs.existsSync(helperPath)) {
        log.warn('未找到手柄输入组件，请重新构建 Windows 手柄版');
        return;
    }

    const child = spawn(helperPath, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    helper = child;
    let pending = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
        pending += chunk;
        if (pending.length > 16384) {
            log.warn('手柄组件返回的数据超出限制');
            child.kill();
            return;
        }
        let end = pending.indexOf('\n');
        while (end >= 0) {
            const line = pending.slice(0, end);
            pending = pending.slice(end + 1);
            processFrame(line);
            end = pending.indexOf('\n');
        }
    });
    child.stderr?.on('data', () => {
        // No controller identifiers or arbitrary helper output enter application logs.
        log.warn('手柄输入组件报告错误');
    });
    child.on('error', (error: Error) => log.error('无法启动手柄输入组件:', error.message));
    child.on('close', () => {
        if (helper === child) helper = null;
        cancelSeek();
        input.reset();
        if (!stopping && restartAttempts < 3) {
            restartAttempts += 1;
            restartTimer = setTimeout(startInputHelper, 1000);
        }
    });
}

function processFrame(line: string): void {
    let value: unknown;
    try {
        value = JSON.parse(line);
    } catch {
        log.warn('手柄组件返回了无效的数据');
        return;
    }
    const frame = parseControllerSnapshot(value);
    if (!frame) return;
    updatePlayerForegroundProcess(frame.foregroundPid);

    const window = getMainWindow();
    if (window.isDestroyed()) return;
    const playerPid = getCurrentPlayerProcessId();
    const playerFocused = playerPid !== null && playerPid === frame.foregroundPid;
    let target: string | null = null;
    if (playerFocused) target = `player:${playerPid}`;
    else if (window.isFocused() && frame.foregroundPid === process.pid) target = `web:${window.webContents.id}`;

    for (const action of input.update(frame, target, Date.now())) {
        if (action === 'seek-cancel') {
            cancelSeek();
            continue;
        }
        if (playerFocused) {
            controlCurrentPlayer(action).catch((error: unknown) => {
                log.warn('手柄播放控制失败:', error instanceof Error ? error.message : '未知错误');
            });
        } else {
            window.webContents.send('gamepad-action', action);
        }
    }
}

function cancelSeek(): void {
    const window = getMainWindow();
    if (!window.isDestroyed()) window.webContents.send('gamepad-action', 'seek-cancel');
    controlCurrentPlayer('seek-cancel').catch(() => undefined);
}

function stopInputHelper(): void {
    stopping = true;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = null;
    helper?.stdin?.end();
    helper?.kill();
    helper = null;
    input.reset();
}

export function init(): void {
    registerHandler('gamepad-player-hover', (event: IpcMainEvent, point: unknown) => {
        const window = getMainWindow();
        if (window.isDestroyed() || event.sender !== window.webContents
            || event.senderFrame !== window.webContents.mainFrame) return;
        if (!point || typeof point !== 'object') return;
        const { x, y, token } = point as { x?: unknown; y?: unknown; token?: unknown };
        if (typeof x !== 'number' || typeof y !== 'number' || !Number.isInteger(x) || !Number.isInteger(y)) return;
        if (typeof token !== 'string' || !/^\d{1,16}-\d{1,10}$/.test(token)) return;
        const [width, height] = window.getContentSize();
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        nativeHoverToken = token;
        window.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
        window.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    });
    registerHandler('gamepad-player-hover-end', (event: IpcMainEvent, token: unknown) => {
        const window = getMainWindow();
        if (window.isDestroyed() || event.sender !== window.webContents
            || event.senderFrame !== window.webContents.mainFrame || token !== nativeHoverToken) return;
        if (typeof token !== 'string') return;
        nativeHoverToken = null;
        window.webContents.sendInputEvent({ type: 'mouseMove', x: -10, y: -10 });
        window.webContents.sendInputEvent({ type: 'mouseLeave', x: -10, y: -10 });
    });
    registerHandler('gamepad-command', (event: IpcMainEvent, command: unknown) => {
        const window = getMainWindow();
        if (window.isDestroyed() || event.sender !== window.webContents
            || event.senderFrame !== window.webContents.mainFrame) return;
        if (command === 'fullscreen') window.setFullScreen(!window.isFullScreen());
        else if (command === 'quit') app.quit();
    });
    registerAppHook('beforeQuit', stopInputHelper);
    if (process.platform === 'win32') startInputHelper();
}
