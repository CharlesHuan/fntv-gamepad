const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporary = process.env.FNTV_CURSOR_TEST_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-cursor-test-'));
app.setPath('userData', temporary);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const passed = [];
let window;
const watchdog = setTimeout(() => {
    process.stderr.write('Cursor fixture exceeded its bounded lifetime\n');
    window?.destroy();
    app.exit(1);
}, 45000);

app.whenReady().then(async () => {
    window = new BrowserWindow({
        show:false, width:1280, height:720,
        webPreferences:{ nodeIntegration:true, contextIsolation:false, sandbox:false, offscreen:true, backgroundThrottling:false },
    });
    window.on('show', () => { throw new Error('The cursor fixture became visible'); });
    window.webContents.on('console-message', event => {
        if (typeof event.message === 'string' && /Error|not defined|require|SecurityError/.test(event.message)) process.stderr.write(event.message.slice(0, 1000) + '\n');
    });
    const evaluate = code => window.webContents.executeJavaScript(code);
    const command = (name, parameters = {}) => window.webContents.debugger.sendCommand(name, parameters);
    const listeners = async () => (await command('Runtime.evaluate', {
        expression:`JSON.stringify([document,window,document.querySelector('video')].map(target=>Object.fromEntries(Object.entries(getEventListeners(target)).map(([name,values])=>[name,values.length]))))`,
        includeCommandLineAPI:true, returnByValue:true,
    })).result.value;
    const hidden = () => evaluate('document.documentElement.dataset.fntvPlayerCursorHidden === "true"');
    const snapshot = () => evaluate(`({
        layer:cursorFixture.controls.element.dataset.layer,
        focus:document.activeElement.id,
        mode:document.documentElement.dataset.fntvGamepad,
        panelHidden:document.querySelector('#source-panel').hidden
    })`);
    const move = async (x, y) => { window.webContents.sendInputEvent({ type:'mouseMove', x, y }); await wait(80); };
    const click = async (x, y) => {
        window.webContents.sendInputEvent({ type:'mouseDown', x, y, button:'left', clickCount:1 });
        window.webContents.sendInputEvent({ type:'mouseUp', x, y, button:'left', clickCount:1 });
        await wait(80);
    };
    const check = async (name, callback) => { await callback(); passed.push(name); };
    try {
        const html = `<!doctype html><style>
            html,body{margin:0;width:100%;height:100%;overflow:hidden}
            .xgplayer{position:absolute;inset:0 300px 0 0}
            video{width:100%;height:100%}
            .pointer{cursor:pointer}
            #ordinary{position:absolute;top:20px;left:20px}
            #source-panel{position:fixed;left:850px;top:60px;z-index:2147483645}
            #source-button{width:200px;height:70px}
            #outside{position:absolute;right:10px;bottom:10px}
        </style><div class="xgplayer"><video></video><button id="ordinary" class="pointer"><span id="ordinary-child">Original control</span></button></div>
        <section id="source-panel" data-fntv-player-panel="true"><button id="source-button" class="pointer"><span id="source-child">Source option</span></button></section>
        <button id="outside" class="pointer">Outside playback</button>`;
        const page = path.join(temporary, 'fixture.html');
        fs.writeFileSync(page, html);
        await window.loadFile(page);
        window.webContents.debugger.attach('1.3');
        await command('Runtime.enable');
        await command('Emulation.setFocusEmulationEnabled', { enabled:true });
        await evaluate(`window.cursorEvents={mousemove:0,pointerdown:0,wheel:0};
            for(const type of Object.keys(cursorEvents))document.addEventListener(type,event=>{if(event.isTrusted)cursorEvents[type]++},true);
            window.cursorFixture={video:document.querySelector('video')};true`);
        const baselineListeners = await listeners();
        const modulePath = path.resolve(__dirname, '../../dest/preload/gamepad/webPlayer.js');
        await evaluate(`(()=>{
            const {WebPlayerControls}=require(${JSON.stringify(modulePath)});
            cursorFixture.controls=new WebPlayerControls({
                getVideo:()=>cursorFixture.video,
                getAvailableTabs:()=>['选集','设置'],
                openOriginal:()=>{const panel=document.querySelector('#source-panel');panel.hidden=false;panel.dataset.fntvPlayerPanel='true';return true},
                closeOriginal:()=>{document.querySelector('#source-panel').hidden=true},
                changeEpisode:()=>false,exit:()=>{}
            });
            cursorFixture.controls.handleAction('down');cursorFixture.controls.handleAction('down');cursorFixture.controls.handleAction('down');
            document.querySelector('#source-button').focus();document.documentElement.dataset.fntvGamepad='active';
        })();true`);
        const originalState = await snapshot();
        await check('idle cursor styling preserves open menus, focus and input mode', async () => {
            assert.equal(originalState.layer, 'original');
            assert.equal(await hidden(), false);
            await wait(3200);
            assert.equal(await hidden(), true);
            assert.deepEqual(await evaluate(`['video','.xgplayer','#ordinary','#ordinary-child','#source-button','#source-child','#fntv-web-player-controls button'].map(selector=>getComputedStyle(document.querySelector(selector)).cursor)`), Array(7).fill('none'));
            assert.equal(await evaluate('getComputedStyle(document.querySelector("#outside")).cursor'), 'pointer');
            assert.deepEqual(await snapshot(), originalState);
        });
        await check('synthetic and native-hover bridge movements preserve the hidden cursor', async () => {
            await evaluate(`document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:100,clientY:100}));
                document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
                document.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:20}));
                document.documentElement.dataset.fntvNativePlayerHover='true';true`);
            await move(100, 100);
            assert.equal(await hidden(), true);
            await evaluate('delete document.documentElement.dataset.fntvNativePlayerHover;true');
            assert.deepEqual(await snapshot(), originalState);
        });
        await check('trusted one-pixel movement restores and restarts the cursor interval', async () => {
            await move(101, 100);
            assert.equal(await hidden(), false);
            assert.equal(await evaluate('getComputedStyle(document.querySelector("#source-button")).cursor'), 'pointer');
            await wait(2100);
            await move(102, 100);
            await wait(1100);
            assert.equal(await hidden(), false, 'The second one-pixel movement resets the three-second deadline');
            await wait(2050);
            assert.equal(await hidden(), true);
            assert.deepEqual(await snapshot(), originalState);
        });
        await check('trusted clicking restores the cursor and menu closing preserves its interval', async () => {
            const before = await evaluate('cursorEvents.pointerdown');
            const point = await evaluate('(()=>{const bounds=document.querySelector("#source-button").getBoundingClientRect();return{x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2)}})()');
            await click(point.x, point.y);
            assert.ok(await evaluate('cursorEvents.pointerdown') > before);
            assert.equal(await hidden(), false);
            assert.deepEqual(await snapshot(), originalState);
            await wait(1300);
            await evaluate('cursorFixture.controls.close();true');
            await wait(1900);
            assert.equal(await hidden(), true, 'Closing a player menu does not restart the pointer deadline');
        });
        await check('trusted wheel activity keeps its original idle deadline across window blur', async () => {
            const before = await evaluate('cursorEvents.wheel');
            window.webContents.sendInputEvent({ type:'mouseWheel', x:100, y:100, deltaX:0, deltaY:20, canScroll:true });
            await wait(100);
            assert.ok(await evaluate('cursorEvents.wheel') > before);
            assert.equal(await hidden(), false);
            await wait(1500);
            await command('Emulation.setFocusEmulationEnabled', { enabled:false });
            await wait(100);
            assert.equal(await evaluate('document.hasFocus()'), false);
            assert.equal(await hidden(), false);
            await wait(1500);
            assert.equal(await hidden(), true, 'Blur neither cancels nor restarts the three-second pointer deadline');
            assert.equal(await evaluate('getComputedStyle(document.querySelector("#outside")).cursor'), 'pointer');
        });
        await check('focus transitions preserve an idle cursor until trusted mouse activity', async () => {
            await command('Emulation.setFocusEmulationEnabled', { enabled:true });
            await wait(100);
            assert.equal(await evaluate('document.hasFocus()'), true);
            assert.equal(await hidden(), true, 'Focus alone does not restore the pointer');
            await command('Emulation.setFocusEmulationEnabled', { enabled:false });
            await wait(100);
            assert.equal(await hidden(), true, 'Blur alone does not restore the pointer');
            const before = await evaluate('cursorEvents.mousemove');
            await move(103, 100);
            assert.ok(await evaluate('cursorEvents.mousemove') > before);
            assert.equal(await hidden(), false, 'Trusted mouse input still restores the pointer while unfocused');
            await wait(3150);
            assert.equal(await hidden(), true);
        });
        await check('playback removal and disposal cancel timers and release listeners', async () => {
            await move(104, 100);
            await evaluate('cursorFixture.video=null;cursorFixture.controls.refresh();true');
            assert.equal(await evaluate('cursorFixture.controls.cursorTimer'), null);
            assert.equal(await hidden(), false);
            await wait(3150);
            assert.equal(await hidden(), false);
            await evaluate('cursorFixture.video=document.querySelector("video");cursorFixture.controls.refresh();cursorFixture.controls.dispose();true');
            assert.equal(await evaluate('cursorFixture.controls.cursorTimer'), null);
            assert.equal(await hidden(), false);
            assert.equal(await listeners(), baselineListeners, 'Disposal restores document, window and video listener counts');
            await move(105, 100);
            await command('Emulation.setFocusEmulationEnabled', { enabled:false });
            await command('Emulation.setFocusEmulationEnabled', { enabled:true });
            await wait(3150);
            assert.equal(await hidden(), false);
            assert.equal(await evaluate('cursorFixture.controls.cursorTimer'), null);
        });
        process.stdout.write('FNTV_CURSOR_RESULT ' + JSON.stringify({ hidden:!window.isVisible(), passed }) + '\n');
    } finally {
        if (!window.isDestroyed()) {
            await evaluate('cursorFixture?.controls?.dispose();true').catch(() => {});
            if (window.webContents.debugger.isAttached()) window.webContents.debugger.detach();
            window.destroy();
        }
    }
}).catch(error => {
    process.stderr.write(error.stack + '\n');
    process.exitCode = 1;
}).finally(() => {
    clearTimeout(watchdog);
    app.exit(process.exitCode || 0);
});
app.on('window-all-closed', () => {});
app.on('quit', () => {
    clearTimeout(watchdog);
    const parent = fs.realpathSync(os.tmpdir());
    const target = fs.realpathSync(temporary);
    if (path.dirname(target) === parent && path.basename(target).startsWith('fntv-cursor-test-') && !fs.lstatSync(temporary).isSymbolicLink()) {
        try { fs.rmSync(target, { recursive:true, force:true }); } catch {}
    }
});
