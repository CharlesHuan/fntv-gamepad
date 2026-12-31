const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-production-preload-'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
ipcMain.handle('log-message', () => undefined);
ipcMain.on('get-play-button-config', event => event.reply('play-button-config-info', { hideOriginalPlayButton: false }));

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let server;
let window;

app.whenReady().then(async () => {
    const passed = [];
    const html = fs.readFileSync(path.join(__dirname, 'tv-browser.html'));
    server = http.createServer((_request, response) => {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(html);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    window = new BrowserWindow({
        width: 1280, height: 900, show: false,
        webPreferences: {
            preload: path.join(__dirname, '../../dest/preload/index.js'),
            contextIsolation: true, nodeIntegration: false, sandbox: false,
            backgroundThrottling: false, offscreen: true,
        },
    });
    window.on('show', () => { throw new Error('The production preload regression became visible'); });
    const evaluate = script => window.webContents.executeJavaScript(script);
    const focused = () => evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.id');
    const noScreenController = async () => {
        assert.equal(await evaluate('document.querySelectorAll("#fntv-screen-controller").length'), 0);
    };
    const native = async (...actions) => {
        for (const action of actions) window.webContents.send('gamepad-action', action);
        await delay(120);
    };
    const key = async keyCode => {
        window.webContents.sendInputEvent({ type: 'keyDown', keyCode });
        window.webContents.sendInputEvent({ type: 'keyUp', keyCode });
        await delay(120);
    };
    try {
        await window.loadURL(`http://127.0.0.1:${server.address().port}/v/`);
        for (let attempt = 0; attempt < 60; attempt++) {
            if (await evaluate('Boolean(document.querySelector("#fntv-gamepad-hints"))')) break;
            await delay(50);
        }
        assert.equal(await evaluate('Boolean(document.querySelector("#fntv-gamepad-hints"))'), true);
        await noScreenController();
        passed.push('the real production entry mounts no screen-controller UI');

        await native('help', 'back');
        assert.equal(await focused(), 'a');
        await native('right');
        assert.equal(await focused(), 'b', 'A native direction performs exactly one navigation step');
        await native('confirm');
        await delay(180);
        assert.equal(await evaluate('location.pathname'), '/v/movie/b');
        assert.equal(await evaluate('counts.details'), 1, 'The normal IPC listener invokes the original entry once');
        assert.equal(await focused(), 'play');
        await noScreenController();
        passed.push('native gamepad actions retain normal navigation and a single confirmation');

        await evaluate('history.replaceState({}, "", "/v/");mount("home");true');
        await delay(180);
        await native('help', 'back');
        assert.equal(await focused(), 'b');
        await key('Left');
        assert.equal(await focused(), 'a');
        await key('Right');
        assert.equal(await focused(), 'b');
        await key('Enter');
        await delay(180);
        assert.equal(await evaluate('location.pathname'), '/v/movie/b');
        assert.equal(await evaluate('counts.details'), 2, 'Physical Enter invokes the original entry once');
        assert.equal(await focused(), 'play');
        await noScreenController();
        passed.push('physical direction keys and Enter retain the same production navigation');

        assert.equal(window.isVisible(), false);
        assert.equal(window.isFocused(), false);
        console.log('FNTV_PRODUCTION_PRELOAD_RESULT ' + JSON.stringify({
            passed, productionEntry: true, hidden: true, screenControllers: 0,
        }));
        process.exitCode = 0;
    } catch (error) {
        console.error(error.stack);
        process.exitCode = 1;
    } finally {
        window.destroy();
        server.close();
        app.exit(process.exitCode || 0);
    }
}).catch(error => { console.error(error.stack); app.exit(1); });

app.on('window-all-closed', () => {});
app.on('will-quit', () => {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
});
