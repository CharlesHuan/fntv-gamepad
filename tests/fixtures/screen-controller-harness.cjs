const path = require('node:path');

if (process.type === 'renderer') {
    const { contextBridge } = require('electron');
    const { GamepadController } = require('../../dest/preload/gamepad/controller.js');
    const actions = [];
    const original = GamepadController.prototype.handleAction;
    GamepadController.prototype.handleAction = function (action, ...rest) {
        actions.push(action);
        return original.call(this, action, ...rest);
    };
    contextBridge.exposeInMainWorld('screenFixture', {
        actions: () => [...actions],
        reset: () => { actions.length = 0; },
    });
    require('./tv-screen-preload.cjs');
} else {
    const { app, BrowserWindow, ipcMain } = require('electron');
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const os = require('node:os');
    const http = require('node:http');
    const prefix = path.join(os.tmpdir(), 'fntv-screen-controller-');
    const profile = fs.mkdtempSync(prefix);
    app.setPath('userData', profile);
    app.disableHardwareAcceleration();
    ipcMain.handle('log-message', () => undefined);
    ipcMain.on('get-play-button-config', event => {
        event.reply('play-button-config-info', { hideOriginalPlayButton: false });
    });
    const commands = [];
    ipcMain.on('gamepad-command', (_event, command) => commands.push(command));
    const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    const passed = [];
    let window;
    let server;

    async function run() {
        const html = fs.readFileSync(path.join(__dirname, 'tv-browser.html'));
        const media = fs.readFileSync(path.join(__dirname, 'tv-test.mp4'));
        server = http.createServer((request, response) => {
            if (request.url !== '/demo.mp4') {
                response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                response.end(html);
                return;
            }
            const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
            const start = match ? Number(match[1]) : 0;
            const end = match && match[2] ? Math.min(Number(match[2]), media.length - 1) : media.length - 1;
            const headers = {
                'Content-Type': 'video/mp4',
                'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1,
            };
            if (match) headers['Content-Range'] = `bytes ${start}-${end}/${media.length}`;
            response.writeHead(match ? 206 : 200, headers);
            response.end(media.subarray(start, end + 1));
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        window = new BrowserWindow({
            width: 1280,
            height: 900,
            show: false,
            webPreferences: {
                preload: __filename,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: false,
                backgroundThrottling: false,
                offscreen: true,
            },
        });
        window.on('show', () => { throw new Error('Embedded-controller fixture became visible'); });
        const evaluate = script => window.webContents.executeJavaScript(script);
        const isolated = code => window.webContents.executeJavaScriptInIsolatedWorld(999, [{ code }]);
        const panel = 'document.querySelector("#fntv-screen-controller")';
        const actionSelector = action => `[data-screen-action="${action}"]`;
        const focus = () => evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.id');
        const actions = () => evaluate('screenFixture.actions()');
        const resetActions = () => evaluate('screenFixture.reset()');
        const check = async (name, body) => {
            await body();
            passed.push(name);
        };
        const send = async (...inputs) => {
            for (const input of inputs) window.webContents.send('gamepad-action', input);
            await delay(100);
        };
        const mount = async (view, route = '/v/') => {
            await evaluate(`history.replaceState({}, '', ${JSON.stringify(route)}); mount(${JSON.stringify(view)});`);
            await delay(200);
        };
        const pointer = async (selector, type) => {
            const point = await evaluate(`(() => {
                const element = ${panel}.shadowRoot.querySelector(${JSON.stringify(selector)});
                const box = element.getBoundingClientRect();
                return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
            })()`);
            window.webContents.sendInputEvent({ type: 'mouseMove', ...point });
            window.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
            await delay(30);
        };
        const click = async selector => {
            await pointer(selector, 'mouseDown');
            await pointer(selector, 'mouseUp');
            await delay(100);
        };

        await window.loadURL(`http://127.0.0.1:${server.address().port}/v/`);
        for (let attempt = 0; attempt < 100; attempt++) {
            if (await evaluate(`Boolean(${panel}?.shadowRoot)`)) break;
            await delay(30);
        }
        await check('the panel is isolated from the page navigation candidates', async () => {
            const state = await evaluate(`(() => {
                const host = ${panel};
                return {
                    marked: host.dataset.fntvGamepadUi,
                    open: host.matches(':popover-open'),
                    shadowButtons: host.shadowRoot.querySelectorAll('button').length,
                    lightButtons: host.querySelectorAll('button').length,
                    focusable: [...host.shadowRoot.querySelectorAll('button')].some(button => button.tabIndex >= 0),
                };
            })()`);
            assert.equal(state.marked, 'true');
            assert.equal(state.open, true);
            assert.ok(state.shadowButtons >= 12);
            assert.equal(state.lightButtons, 0);
            assert.equal(state.focusable, false);
            if (process.env.FNTV_SCREEN_PANEL_CAPTURE) {
                fs.mkdirSync(path.dirname(process.env.FNTV_SCREEN_PANEL_CAPTURE), { recursive: true });
                fs.writeFileSync(process.env.FNTV_SCREEN_PANEL_CAPTURE, (await window.webContents.capturePage()).toPNG());
            }
        });
        await check('collapse and application fullscreen controls retain the current text input', async () => {
            await evaluate('document.querySelector("#search").focus()');
            await click('[data-screen-toggle]');
            assert.equal(await evaluate(`${panel}.dataset.collapsed`), 'true');
            assert.equal(await evaluate(`getComputedStyle(${panel}.shadowRoot.querySelector('[data-screen-controls]')).display`), 'none');
            assert.equal(await evaluate('document.activeElement.id'), 'search');
            await click('[data-screen-toggle]');
            assert.equal(await evaluate(`${panel}.shadowRoot.querySelector('[data-screen-controls]').hidden`), false);
            assert.equal(await evaluate('document.activeElement.id'), 'search');
            await click('[data-screen-fullscreen]');
            assert.deepEqual(commands, ['fullscreen']);
            assert.equal(await evaluate('document.activeElement.id'), 'search');
        });
        await check('screen directions and A invoke the existing production navigation and original page handler', async () => {
            await mount('home');
            await send('help', 'back');
            assert.equal(await focus(), 'a');
            await resetActions();
            await click(actionSelector('right'));
            assert.equal(await focus(), 'b');
            assert.deepEqual(await actions(), ['right', 'right-release']);
            await click(actionSelector('confirm'));
            assert.equal(await evaluate('counts.details'), 1);
            assert.equal(await focus(), 'play');
            await click(actionSelector('back'));
            await delay(200);
            assert.equal(await focus(), 'b');
        });
        await check('direction holds repeat and release exactly once then stop', async () => {
            await resetActions();
            await pointer(actionSelector('right'), 'mouseDown');
            await delay(650);
            await pointer(actionSelector('right'), 'mouseUp');
            const received = await actions();
            assert.ok(received.filter(action => action === 'right').length >= 3);
            assert.equal(received.filter(action => action === 'right-release').length, 1);
            await delay(220);
            assert.deepEqual(await actions(), received);
        });
        await check('HTML video seeking commits only when the screen direction is released', async () => {
            await mount('player', '/v/player/screen-controller');
            await evaluate(`(async () => {
                const video = document.querySelector('video');
                if (video.readyState < 1) await new Promise(resolve => video.addEventListener('loadedmetadata', resolve, { once: true }));
                video.currentTime = 15;
                video.pause();
            })()`);
            await resetActions();
            await pointer(actionSelector('right'), 'mouseDown');
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime') - 15) < 0.5);
            await pointer(actionSelector('right'), 'mouseUp');
            await delay(150);
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime') - 25) < 0.5);
            assert.equal(await evaluate('document.querySelector("video").paused'), true);
            assert.deepEqual(await actions(), ['right', 'right-release']);
        });
        await check('focus loss cancels an uncommitted seek and clears direction repeat', async () => {
            await resetActions();
            const before = await evaluate('document.querySelector("video").currentTime');
            await pointer(actionSelector('left'), 'mouseDown');
            await evaluate('window.dispatchEvent(new Event("blur"))');
            await delay(500);
            const received = await actions();
            assert.ok(received.includes('seek-cancel'));
            assert.equal(received.filter(action => action === 'left').length, 1);
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime') - before) < 0.5);
            await pointer(actionSelector('left'), 'mouseUp');
        });
        await check('manual popover remains open through container and native-video fullscreen notifications', async () => {
            for (const target of ['document.querySelector("#fixture")', 'document.querySelector("video")']) {
                await isolated(`Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: ${target} }); document.dispatchEvent(new Event('fullscreenchange'));`);
                await delay(50);
                assert.equal(await evaluate(`${panel}.matches(':popover-open')`), true);
                assert.ok(await evaluate(`${panel}.getBoundingClientRect().width > 100`));
            }
            await isolated("delete document.fullscreenElement; document.dispatchEvent(new Event('fullscreenchange'));");
            assert.equal(await evaluate(`${panel}.matches(':popover-open')`), true);
        });
        await check('page disposal removes the panel and cancels active repeat', async () => {
            await resetActions();
            await pointer(actionSelector('right'), 'mouseDown');
            await evaluate('window.dispatchEvent(new Event("pagehide"))');
            const received = await actions();
            assert.ok(received.includes('seek-cancel'));
            await delay(500);
            assert.deepEqual(await actions(), received);
            assert.equal(await evaluate(`Boolean(${panel})`), false);
        });
        assert.equal(window.isVisible(), false);
        assert.equal(window.isFocused(), false);
        console.log('FNTV_SCREEN_RESULT ' + JSON.stringify({ passed, hidden: true }));
    }

    app.whenReady().then(run).then(() => { process.exitCode = 0; }).catch(error => {
        console.error(error.stack);
        process.exitCode = 1;
    }).finally(() => {
        window?.destroy();
        server?.close();
        app.exit(process.exitCode || 0);
    });
    app.on('window-all-closed', () => {});
    app.on('will-quit', () => {
        const resolved = path.resolve(profile);
        if (resolved.startsWith(path.resolve(prefix)) && fs.existsSync(resolved)) {
            try { fs.rmSync(resolved, { recursive: true, force: true }); } catch {}
        }
    });
}
