const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-tv-browser-'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
ipcMain.handle('log-message', () => undefined);
ipcMain.on('get-play-button-config', event => event.reply('play-button-config-info', { hideOriginalPlayButton: false }));
const commands = [];
ipcMain.on('gamepad-command', (_event, command) => commands.push(command));
const hoverPoints = [];
let nativeHoverToken;
ipcMain.on('gamepad-player-hover', (event, point) => {
    if (event.sender !== window?.webContents) return;
    hoverPoints.push(point);
    nativeHoverToken=point.token;
    window.webContents.sendInputEvent({type:'mouseMove',x:0,y:0});
    window.webContents.sendInputEvent({type:'mouseMove',x:point.x,y:point.y});
});
ipcMain.on('gamepad-player-hover-end', (event, token) => {
    if(event.sender!==window?.webContents||token!==nativeHoverToken)return;
    nativeHoverToken=undefined;
    window.webContents.sendInputEvent({type:'mouseMove',x:-10,y:-10});
    window.webContents.sendInputEvent({type:'mouseLeave',x:-10,y:-10});
});
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let server;
let window;
const passed = [];

app.whenReady().then(async () => {
    const html = fs.readFileSync(path.join(__dirname, 'tv-browser.html'));
    const media = fs.readFileSync(path.join(__dirname, 'tv-test.mp4'));
    server = http.createServer((request, response) => {
        if (request.url === '/demo.mp4') {
            const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
            const start = match ? Number(match[1]) : 0;
            const end = match && match[2] ? Math.min(Number(match[2]), media.length - 1) : media.length - 1;
            const headers = { 'Content-Type':'video/mp4', 'Accept-Ranges':'bytes', 'Content-Length':end-start+1 };
            if (match) headers['Content-Range'] = `bytes ${start}-${end}/${media.length}`;
            response.writeHead(match ? 206 : 200, headers);
            response.end(media.subarray(start,end+1));
        } else { response.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' }); response.end(html); }
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    window = new BrowserWindow({ width:1280, height:900, show:false,
        webPreferences:{ preload:path.join(__dirname,'tv-screen-preload.cjs'), contextIsolation:true,
            nodeIntegration:false, sandbox:false, backgroundThrottling:false, offscreen:true } });
    window.on('show', () => { throw new Error('Offscreen regression became visible'); });
    const evaluate = async script => {
        try {
            return await window.webContents.executeJavaScript(script);
        } catch(error) {
            console.error('FNTV_FAILED_SCRIPT '+script.slice(0,600));
            throw error;
        }
    };
    const isolated = code => window.webContents.executeJavaScriptInIsolatedWorld(999,[{code}]);
    const send = async (...actions) => {
        for (const action of actions) window.webContents.send('gamepad-action', action);
        await delay(100);
    };
    const focus = () => evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.id');
    const waitForEpisode = async id => {
        for (let attempt=0; attempt<60; attempt++) {
            if (await focus() === id) return;
            await delay(25);
        }
        assert.equal(await focus(), id, 'The original async episode group must finish its focus handoff');
    };
    const playerLayer = () => evaluate('document.querySelector("#fntv-web-player-controls")?.dataset.layer');
    const returnEpisodeToTabs = async () => {
        await send('up');
        if(await playerLayer()==='original') {
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-gamepad-focus=true]")?.closest("[data-fntv-episode-header=true],[data-fntv-episode-groups=true]"))'),true,'Episode Up reaches its original header controls');
            await send('up');
        }
    };
    const screenKeyboard = () => evaluate('document.querySelector("#fntv-gamepad-dialog")?.getAttribute("aria-label")');
    const waitForKeyboard = async () => {
        for(let attempt=0;attempt<100;attempt++) {
            if(await screenKeyboard()==='屏幕键盘')return;
            await delay(25);
        }
        assert.equal(await screenKeyboard(),'屏幕键盘','One search activation must open the delayed real input keyboard');
    };
    const physicalKey = async keyCode => {
        window.webContents.sendInputEvent({type:'keyDown',keyCode});
        window.webContents.sendInputEvent({type:'keyUp',keyCode});
        await delay(100);
    };
    const assertNoLegacyPlayerDialog = async () => {
        assert.equal(await evaluate('Boolean(document.querySelector("[aria-label=播放控制]"))'), false);
        assert.equal(await evaluate('legacyPlaybackDialogs'), 0, 'The central playback dialog must never be mounted');
    };
    const openOriginalPlayerControl = async name => {
        if (!['progress', 'tabs'].includes(await playerLayer())) {
            await send('down');
            assert.equal(await playerLayer(), 'progress');
        }
        if (await playerLayer() === 'progress') await send('down');
        if (await playerLayer() === 'tabs' && !await evaluate('Boolean(document.querySelector("#original-popover"))')) {
            await send('up');
            await send('down');
        }
        assert.equal(await playerLayer(), 'tabs');
        const tabs = await evaluate(`Array.from(document.querySelectorAll('#fntv-web-player-controls [data-web-player-tab]')).map(element => ({
            name: element.dataset.webPlayerTab,
            focused: element.dataset.focused === 'true' || element.getAttribute('aria-selected') === 'true',
        }))`);
        const selected = tabs.findIndex(tab => tab.focused);
        const destination = tabs.findIndex(tab => tab.name === name);
        assert.ok(selected >= 0, 'A real player tab must have controller focus');
        assert.ok(destination >= 0, `Original player control ${name} is available`);
        for (let step = selected; step !== destination; step += destination > selected ? 1 : -1) {
            await send(destination > selected ? 'right' : 'left');
        }
        assert.equal(await evaluate('document.querySelector("#fntv-web-player-controls [data-web-player-tab][data-focused=true]")?.dataset.webPlayerTab'), name);
        await send('confirm');
        assert.equal(await playerLayer(), 'tabs', 'A on the tab row retains the TV tab state');
        await waitForSettings('Boolean(document.querySelector("#original-popover"))','The selected real tab content is previewed after its original close phase');
        assert.equal(await evaluate('Boolean(document.querySelector("#original-popover [data-fntv-gamepad-focus=true]"))'), false, 'Preview content must leave controller focus on the tab row');
        await send('down');
        await delay(150);
        assert.equal(await playerLayer(), 'original');
        assert.equal(await evaluate('Boolean(document.querySelector("#original-popover[data-player-popper-content=true], #original-popover[data-fntv-player-speed=true]"))'), true);
        await assertNoLegacyPlayerDialog();
    };
    const mount = async (view, route='/v/') => {
        await evaluate(`history.replaceState({},'',${JSON.stringify(route)});mount(${JSON.stringify(view)})`);
        await delay(170);
    };
    const check = async (name, body) => {
        if(process.env.FNTV_TV_SHORTCUT_ONLY==='1'&&!name.startsWith('the playback shortcuts '))return;
        if(process.env.FNTV_TV_NATIVE_ONLY==='1') {
            if(!name.startsWith('the native lifecycle '))return;
        } else if(name.startsWith('the native lifecycle '))return;
        if(process.env.FNTV_TV_COLD_SPEED_ONLY==='1') {
            if(!name.startsWith('the cold speed '))return;
        } else if(name.startsWith('the cold speed '))return;
        if(process.env.FNTV_TV_SKIP_ONLY==='1'&&!name.startsWith('skip time editing '))return;
        if(process.env.FNTV_TV_SPEED_ONLY==='1'&&!name.startsWith('the real speed '))return;
        if(process.env.FNTV_TV_SETTINGS_ONLY==='1'&&!name.startsWith('the TV settings '))return;
        if(process.env.FNTV_TV_STRESS_ONLY==='1'&&!name.startsWith('the rapid player '))return;
        if(process.env.FNTV_TV_STRESS_CASE&&name.startsWith('the rapid player ')&&!name.includes(process.env.FNTV_TV_STRESS_CASE))return;
        await body();
        passed.push(name);
    };
    const waitForSettings = async (expression, message) => {
        for(let attempt=0;attempt<90;attempt++) {
            if(await evaluate(expression))return;
            await delay(25);
        }
        assert.equal(await evaluate(expression),true,message);
    };
    const openTVSettings = async () => {
        if(await playerLayer()==='hidden')await send('down');
        if(await playerLayer()==='progress')await send('down');
        const selected=await evaluate(`Array.from(document.querySelectorAll('[data-web-player-tab]')).findIndex(element=>element.getAttribute('aria-selected')==='true')`);
        const target=await evaluate(`Array.from(document.querySelectorAll('[data-web-player-tab]')).findIndex(element=>element.dataset.webPlayerTab==='设置')`);
        assert.ok(target>=0,'The real settings trigger creates a settings tab');
        for(let index=selected;index!==target;index+=target>selected?1:-1)await send(target>selected?'right':'left');
        await waitForSettings(`Boolean(document.querySelector('#original-popover')) && Boolean(document.querySelector('[data-fntv-settings-owner] [data-fntv-settings-navigation]'))`,'TV settings preview is mounted after source closure');
        if(await playerLayer()==='tabs')await send('down');
        await waitForSettings(`document.querySelector('#fntv-web-player-controls').dataset.layer==='original'`,'Down enters the actual settings content');
    };
    const selectTVSettingsCategory = async category => {
        const previousPage=await evaluate('document.querySelector("#original-popover")?.dataset.fixturePage');
        await evaluate(`document.querySelector('[data-fntv-settings-category=${JSON.stringify(category)}]').click();true`);
        const page=category==='auto'?'skip':category==='web'?previousPage:category;
        await waitForSettings(`document.querySelector('#original-popover')?.dataset.fixturePage===${JSON.stringify(page)} && document.querySelector('[data-fntv-settings-category=${JSON.stringify(category)}]')?.getAttribute('aria-selected')==='true'`,'The original settings page and TV category must agree');
        await delay(100);
    };
    const selectPersistentSettingsCategory = async category => {
        await evaluate(`document.querySelector('[data-fntv-settings-category=${JSON.stringify(category)}]').click();true`);
        const page=category==='web'?'home':category;
        await waitForSettings(`document.querySelector('[data-fntv-settings-native-page=${JSON.stringify(page)}]')?.hidden===false && document.querySelector('[data-fntv-settings-owner]')?.dataset.fntvSettingsPending==='false' && document.querySelector('[data-fntv-settings-category=${JSON.stringify(category)}]')?.getAttribute('aria-selected')==='true'`,'The persistent source commits the selected real settings page');
    };
    const assertSettingsColumns = async category => {
        const layout=await evaluate(`(()=>{
            const rect=element=>{const bounds=element.getBoundingClientRect();return {left:bounds.left,top:bounds.top,right:bounds.right,bottom:bounds.bottom,width:bounds.width,height:bounds.height};};
            const scope=document.querySelector('#original-popover');
            const navigation=document.querySelector('[data-fntv-settings-navigation]');
            const content=document.querySelector(${JSON.stringify(category==='auto'?'[data-fntv-settings-content]':'[data-fntv-settings-source]')});
            const visible=element=>{for(let node=element;node&&node!==scope;node=node.parentElement){const style=getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden')return false;}return element.getBoundingClientRect().height>0;};
            const selector=${JSON.stringify(category==='auto'?'[data-fntv-settings-content] button':category==='advanced'?'[data-fntv-settings-advanced-row]':'[data-fntv-settings-row]')};
            return {scope:rect(scope),navigation:rect(navigation),content:rect(content),rows:Array.from(document.querySelectorAll(selector)).filter(visible).map(rect),settings:scope.dataset.fntvTvSettings};
        })()`);
        assert.ok(layout.navigation.width>0&&layout.content.width>0,JSON.stringify(layout));
        assert.ok(layout.content.left>=layout.navigation.right+1,'Source controls stay in the right TV column '+JSON.stringify(layout));
        assert.ok(layout.content.right<=layout.scope.right+1,'The right column stays inside its player panel '+JSON.stringify(layout));
        assert.ok(layout.rows.length>0,'Each settings category shows its actual controls '+JSON.stringify(layout));
        for(const row of layout.rows) {
            assert.ok(row.left>=layout.navigation.right+1&&row.right<=layout.content.right+1,'A real source row must not overlap category navigation '+JSON.stringify(layout));
            assert.ok(row.width>layout.content.width*0.7,'Source rows fill the TV column '+JSON.stringify(layout));
        }
        for(let index=1;index<layout.rows.length;index++)assert.ok(layout.rows[index].top>=layout.rows[index-1].bottom-1,'Source rows must not overlap vertically '+JSON.stringify(layout));
    };
    const withPlayerFrameProbe = async (name, body) => {
        await evaluate(`(()=>{
            const frames=[],violations=[];let active=true,frame=0,missingFocusAt=null;
            window.stressExpected={};
            const visible=element=>{
                if(!element)return false;
                for(let node=element;node;node=node.parentElement){const style=getComputedStyle(node);if(node.hidden||style.display==='none'||style.visibility==='hidden'||Number(style.opacity)<=0.01)return false;}
                const bounds=element.getBoundingClientRect();return bounds.width>1&&bounds.height>1&&bounds.right>0&&bounds.bottom>0&&bounds.left<innerWidth&&bounds.top<innerHeight;
            };
            const painted=scope=>visible(scope)&&(Array.from(scope.querySelectorAll('button,input,img,svg,h3,p,span,div')).some(element=>visible(element)&&(element.matches('button,input,img,svg')||!element.children.length&&element.textContent.trim()))||scope.dataset.fixtureEmpty==='true'&&!['transparent','rgba(0, 0, 0, 0)'].includes(getComputedStyle(scope).backgroundColor));
            const sample=timestamp=>{
                if(!active)return;
                const controls=document.querySelector('#fntv-web-player-controls');
                const tab=controls?.querySelector('[data-web-player-tab][aria-selected=true]')?.dataset.webPlayerTab;
                const layer=controls?.dataset.layer;
                const focus=document.querySelector('[data-fntv-gamepad-focus=true]');
                const owner=document.querySelector('[data-fntv-settings-owner]');
                const qualityOwner=document.querySelector('[data-fntv-quality-owner]');
                const popup=document.querySelector('#original-popover');
                const popupPainted=painted(popup),ownerPainted=painted(owner),qualityOwnerPainted=painted(qualityOwner);
                const plugin=popup?.dataset.fixturePlugin;
                const page=popup?.dataset.fixturePage;
                const settingsCategory=owner?.querySelector('[data-fntv-settings-category][aria-selected=true]')?.dataset.fntvSettingsCategory;
                const retainedPainted=Array.from(document.querySelectorAll('[data-stress-retained-source]')).some(painted);
                const state={frame:frame++,at:timestamp,tab,layer,plugin,page,popupPainted,ownerPainted,qualityOwnerPainted,retainedPainted,empty:popup?.dataset.fixtureEmpty,settingsCategory,settingsPending:owner?.dataset.fntvSettingsPending,settingsLoading:visible(document.querySelector('[data-fntv-settings-loading]')),qualityCategory:qualityOwner?.querySelector('[data-fntv-quality-category][aria-selected=true]')?.dataset.fntvQualityCategory,qualityPending:qualityOwner?.dataset.fntvQualityPending,quality:popup?.dataset.fntvTvQuality,track:popup?.dataset.fntvTvTrack,settings:popup?.dataset.fntvTvSettings,speed:popup?.dataset.fntvPlayerSpeed,episodes:popup?.dataset.fntvPlayerEpisodes,focus:focus?.id||focus?.dataset.fntvSettingsCategory||focus?.dataset.fntvQualityCategory||focus?.textContent.trim().slice(0,50),expected:{...window.stressExpected}};
                const fail=reason=>{if(violations.length<80)violations.push({reason,...state});};
                if(popupPainted){
                    if(state.empty==='true')fail('an empty original portal shell is painted before its source controls are available');
                    const expectedPlugin={'选集':'6','清晰度':'5','字幕':'4','音轨':'3','倍速':'7','设置':'3'}[tab];
                    if(layer==='hidden'||layer==='progress')fail('source content remains painted after its player layer closed');
                    if(plugin!==expectedPlugin)fail('painted source popup belongs to the previous tab');
                    const presented=tab==='选集'?state.episodes==='true':tab==='清晰度'?Boolean(state.quality)&&qualityOwnerPainted:tab==='字幕'?state.track==='subtitle':tab==='音轨'?state.track==='audio':tab==='倍速'?state.speed==='true':tab==='设置'?Boolean(state.settings)&&ownerPainted:false;
                    if(plugin===expectedPlugin&&!presented)fail('painted source controls lack their TV presentation');
                    const expectedCategory=window.stressExpected.settings;
                    if(tab==='设置'&&expectedCategory&&!['web','info','decoder'].includes(expectedCategory)&&page!==(expectedCategory==='auto'?'skip':expectedCategory))fail('the previous settings category remains painted during a category change');
                    const expectedQuality=window.stressExpected.quality;
                    if(tab==='清晰度'&&expectedQuality&&page!=='quality-'+expectedQuality)fail('the previous quality page remains painted during a category change');
                }
                if(ownerPainted&&tab!=='设置')fail('settings navigation remains painted over another tab');
                if(state.settingsLoading)fail('settings category navigation paints a synthetic loading row');
                if(ownerPainted&&(layer==='hidden'||layer==='progress'))fail('settings navigation remains painted after Back');
                if(qualityOwnerPainted&&tab!=='清晰度')fail('quality navigation remains painted over another tab');
                if(qualityOwnerPainted&&(layer==='hidden'||layer==='progress'))fail('quality navigation remains painted after Back');
                if(retainedPainted)fail('a retained aria-hidden original source becomes painted again');
                if(layer==='original'&&focus&&!visible(focus))fail('controller focus is attached to a hidden control');
                const focusPopup=focus?.closest('#original-popover');
                if(layer==='tabs'&&focusPopup&&visible(focus))fail('tab preview moves focus into the source content');
                if(layer==='original'&&(popupPainted||ownerPainted||qualityOwnerPainted)&&!focus){if(missingFocusAt===null)missingFocusAt=timestamp;else if(timestamp-missingFocusAt>120)fail('visible source controls lose controller focus for more than 120ms');}else missingFocusAt=null;
                frames.push(state);
            };
            const tick=timestamp=>{if(!active)return;setTimeout(()=>sample(timestamp),0);requestAnimationFrame(tick);};
            requestAnimationFrame(tick);
            window.stopPlayerFrameProbe=()=>{active=false;return {frames,violations,sourceEvents:window.stressFixture?.events??[]};};
            return true;
        })()`);
        let report;
        try {
            await body();
        } finally {
            report=await evaluate('window.stopPlayerFrameProbe()');
            const directory=path.join(__dirname,'../../.private/web15-controller');
            fs.mkdirSync(directory,{recursive:true});
            fs.writeFileSync(path.join(directory,'stress-fixture-'+name+'.json'),JSON.stringify(report,null,2));
            await assertStressMediaUnchanged();
        }
        assert.ok(report.frames.length>20,'The regression observes rendered frames throughout the rapid input sequence');
        assert.equal(report.violations.length,0,'No rendered frame may expose stale or unstyled player controls. First frames '+JSON.stringify(report.violations.slice(0,3))+'. See .private/web15-controller/stress-fixture-'+name+'.json');
    };
    const rapidAction = async (action, milliseconds=40) => {
        window.webContents.send('gamepad-action',action);
        await delay(milliseconds);
    };
    const rapidScreenAction = async (action, expected, milliseconds=40) => {
        await evaluate(`(()=>{
            window.stressExpected=${JSON.stringify(expected)};
            const button=document.querySelector('#fntv-screen-controller')?.shadowRoot?.querySelector('[data-screen-action=${JSON.stringify(action)}]');
            if(!button)throw new Error('The test controller action is unavailable');
            button.dispatchEvent(new PointerEvent('pointerdown',{button:0,buttons:1,pointerId:77,bubbles:true,composed:true}));
            button.dispatchEvent(new PointerEvent('pointerup',{button:0,buttons:0,pointerId:77,bubbles:true,composed:true}));
            return true;
        })()`);
        await delay(milliseconds);
    };
    const previewRapidTab = async (name, interval=40) => {
        const tabs=await evaluate('Array.from(document.querySelectorAll("#fntv-web-player-controls [data-web-player-tab]")).map(element=>({name:element.dataset.webPlayerTab,selected:element.getAttribute("aria-selected")==="true"}))');
        const selected=tabs.findIndex(tab=>tab.selected),destination=tabs.findIndex(tab=>tab.name===name);
        assert.ok(selected>=0&&destination>=0,'Every requested rapid tab remains available');
        await evaluate('window.stressExpected={};true');
        for(let index=selected;index!==destination;index+=destination>selected?1:-1)await rapidAction(destination>selected?'right':'left',interval);
    };
    const assertStressMediaUnchanged = async (qualityResolution = 0) => {
        assert.deepEqual(await evaluate('({episode:counts.playerEpisode,quality:counts.playerQuality,qualityResolution:counts.playerQualityResolution,subtitle:counts.playerSubtitle,speed:counts.playerSpeed,playerAudio:counts.playerAudio,ratio:settingsFixture.selections.ratio,audio:settingsFixture.selections.audio,advanced:settingsFixture.selections.advanced,autoplay:settingsFixture.autoplayClicks,skip:settingsFixture.skipSaves,rate:video.playbackRate,time:video.currentTime,paused:video.paused})'),
            {episode:0,quality:0,qualityResolution,subtitle:0,speed:0,playerAudio:0,ratio:0,audio:0,advanced:0,autoplay:0,skip:0,rate:1,time:0,paused:true},'Navigation retains media state and only invokes the expected source resolution-preview callbacks');
    };
    const skipState = () => evaluate('structuredClone(window.skipFixture)');
    const skipEditor = () => evaluate('Boolean(document.querySelector("[data-fntv-skip-editor=true]"))');
    const skipPicker = () => evaluate('Boolean(document.querySelector("[data-fntv-skip-picker=true]:not([hidden])"))');
    const skipAction = async action => {
        await evaluate(`document.querySelector('[data-fntv-skip-action=${JSON.stringify(action)}]').click()`);
        await delay(100);
    };
    let skipFocusEmulated=false;
    const openSkipEditor = async kind => {
        if(!skipFocusEmulated){
            window.webContents.debugger.attach('1.3');
            await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
            skipFocusEmulated=true;
        }
        await mount('native-player','/v/video/skip-'+kind);
        await openOriginalPlayerControl('设置');
        await evaluate(`document.querySelector('#native-skip-entry').click();true`);
        await delay(100);
        const entry=await evaluate(`document.querySelector('#fntv-settings-${kind}')?.id ?? 'native-${kind}-time'`);
        if(entry.startsWith('fntv-settings-')) {
            await send('right');
            const autoplay=await evaluate('Boolean(document.querySelector("[data-fntv-settings-auto]:not([hidden])"))');
            if(autoplay)await send('down','down');
            if(kind==='ending')await send('down');
        } else await evaluate(`document.getElementById(${JSON.stringify(entry)}).focus();true`);
        await isolated(`Object.defineProperties(document.querySelector('video'),{
            currentTime:{configurable:true,writable:true,value:125},duration:{configurable:true,value:300}
        });true`);
        await delay(180);
        assert.equal(await focus(),entry);
        await send('confirm');
        assert.equal(await skipEditor(),true,'A on the genuine time input opens its TV editor');
    };
    const captureSkip = async name => {
        const directory=path.join(__dirname,'../../.private/web15-controller');
        fs.mkdirSync(directory,{recursive:true});
        fs.writeFileSync(path.join(directory,name+'.png'),(await window.webContents.capturePage()).toPNG());
    };
    const assertSkipGeometry = async picker => {
        const layout=await evaluate(`(() => {
            const root=document.querySelector('[data-fntv-skip-editor=true]');
            const area=root.querySelector(${JSON.stringify(picker?'[data-fntv-skip-picker=true]':'[data-fntv-skip-main]')});
            const rect=element=>{const r=element.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
            return {viewport:{width:innerWidth,height:innerHeight},panel:rect(root),area:rect(area),controls:Array.from(area.querySelectorAll('button')).map(rect),
                title:area.querySelector('h2')?rect(area.querySelector('h2')):null,
                duration:area.querySelector('.fntv-skip-duration')?rect(area.querySelector('.fntv-skip-duration')):null,
                actions:area.querySelector('.fntv-skip-actions')?rect(area.querySelector('.fntv-skip-actions')):null};
        })()`);
        assert.ok(layout.area.width>0&&layout.area.height>0,'The active editor has a visible layout');
        for(const box of [layout.panel,layout.area,...layout.controls]){
            assert.ok(box.left>=-1&&box.top>=-1&&box.right<=layout.viewport.width+1&&box.bottom<=layout.viewport.height+1,JSON.stringify(layout));
        }
        for(let index=0;index<layout.controls.length;index++){
            for(const other of layout.controls.slice(index+1)){
                const box=layout.controls[index];
                assert.ok(Math.min(box.right,other.right)<=Math.max(box.left,other.left)+1
                    ||Math.min(box.bottom,other.bottom)<=Math.max(box.top,other.top)+1,'Editor controls must remain separate');
            }
        }
        if(layout.actions){
            assert.ok(layout.title.bottom<=layout.duration.top+1,'The title and duration keep separate rows');
            assert.ok(layout.duration.bottom<=layout.actions.top+1,'The duration stays above the bottom actions');
        }
    };
    const capture = async name => {
        const directory=process.env.FNTV_TV_SNAPSHOTS;
        if (!directory) return;
        fs.mkdirSync(directory,{recursive:true});
        fs.writeFileSync(path.join(directory,name+'.png'),(await window.webContents.capturePage()).toPNG());
    };
    try {
        await window.loadURL(`http://127.0.0.1:${server.address().port}/v/`);
        for (let attempt=0;attempt<60;attempt++) {
            if (await evaluate('Boolean(document.querySelector("#fntv-gamepad-hints"))')) break;
            await delay(50);
        }
        await check('the cold speed controlled source opens on first entry and keeps its native callbacks', async () => {
            window.destroy();
            nativeHoverToken=undefined;
            window = new BrowserWindow({width:1280,height:900,show:false,webPreferences:{
                partition:'fntv-cold-speed-'+Date.now(),preload:path.join(__dirname,'tv-screen-preload.cjs'),
                contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false,offscreen:true,
            }});
            window.on('show',()=>{throw new Error('Cold speed regression became visible');});
            await window.loadURL(`http://127.0.0.1:${server.address().port}/v/`);
            await waitForSettings('Boolean(document.querySelector("#fntv-gamepad-hints"))','The fresh preload starts before its first player route');
            await mount('native-player-speed-controlled','/v/video/cold-controlled-speed');
            await waitForSettings('video.readyState===4','The first cold playback media is ready');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
            await send('down','down');
            const tabs=await evaluate('Array.from(document.querySelectorAll("[data-web-player-tab]")).map(element=>({name:element.dataset.webPlayerTab,selected:element.getAttribute("aria-selected")==="true"}))');
            const speedIndex=tabs.findIndex(tab=>tab.name==='倍速');
            assert.ok(speedIndex>0,'The real speed source is reachable through the original function tabs');
            for(let index=tabs.findIndex(tab=>tab.selected);index<speedIndex-1;index++)await send('right');
            assert.equal(await evaluate('speedFixture.events.length'),0,'No speed preview or visibility event warms up the cold source');
            const hoverCount=hoverPoints.length;
            await evaluate('window.coldSpeedStartedAt=performance.now();true');
            window.webContents.send('gamepad-action','right');
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true][data-fntv-player-ready=true]"))','The first controlled speed entry mounts the seven original options');
            const latency=await evaluate('performance.now()-coldSpeedStartedAt');
            assert.ok(latency<500,'A controlled source opens without the legacy hover deadline, measured '+latency+'ms');
            assert.equal(hoverPoints.length,hoverCount,'The cold source uses the native controlled event without any native hover bridge');
            assert.equal(await evaluate('document.querySelectorAll("#original-popover > li[role=menuitem]").length'),7);
            assert.equal(await evaluate('speedFixture.events.filter(event=>event.kind==="visibility"&&event.visible).length'),1,'The first entry requests visibility exactly once');
            await evaluate('window.coldSpeedSource=document.querySelector("#original-popover");true');
            await delay(1100);
            assert.equal(await evaluate('document.querySelector("#original-popover")===coldSpeedSource'),true,'The first source survives beyond the previous hover cleanup window');
            await send('down');
            assert.equal(await playerLayer(),'original');
            assert.equal(await focus(),'native-speed-0-5');
            assert.equal(await evaluate('document.querySelector("#native-speed-1").getAttribute("aria-selected")'),'true','The initial focus and real current rate remain separate');
            await send('back');
            await waitForSettings('!document.querySelector("#original-popover")','Back dismisses the controlled source through its original visibility owner');
            assert.equal(await playerLayer(),'hidden','Ordinary B closes the entire playback control panel');
            await send('down','down');
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true]"))','Returning to the tabs reopens the controlled source after Back');
            assert.equal(await evaluate('document.querySelector("#original-popover")===coldSpeedSource'),true,'Reopening preserves the original source list');
            await send('down');
            assert.equal(await focus(),'native-speed-0-5','Reentry preserves TV focus separately from the checked current rate');
            await send('down','down','down');
            assert.equal(await focus(),'native-speed-1-25');
            await send('confirm');
            assert.equal(await evaluate('counts.playerSpeed'),1,'Selection invokes the actual source callback once');
            assert.equal(await evaluate('video.playbackRate'),1.25);
            assert.equal(await playerLayer(),'original','TV rate confirmation keeps the selected source list expanded');
            assert.equal(await evaluate('document.querySelector("#original-popover")===coldSpeedSource'),true,'Rate confirmation keeps the same original source list');
            assert.equal(await evaluate('document.querySelector("#native-speed-1-25").getAttribute("aria-selected")'),'true','The original callback updates the checked rate');
            await evaluate('document.querySelector("[data-web-player-tab=设置]").click();true');
            await waitForSettings('document.querySelector("#original-popover")?.getAttribute("data-player-popper-content")==="true"','Changing the function tab closes speed and opens its real replacement');
            await evaluate('document.querySelector("[data-web-player-tab=倍速]").click();true');
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true]"))','Returning to speed uses the same controlled component');
            await mount('home','/v/');
            await delay(180);
            assert.equal(await evaluate('Boolean(document.querySelector("ul.semi-dropdown-menu"))'),false,'Leaving the playback route removes the speed source');
            assert.equal(await playerLayer(),'hidden');
            assert.equal(hoverPoints.length,hoverCount,'Every controlled reopen avoids fallback pointer movement');
            console.log('FNTV_COLD_SPEED '+JSON.stringify({firstReadyMs:latency,hoverRequests:hoverPoints.length-hoverCount}));
        });
        await check('the native lifecycle retains all six source panels through cold entry quick switching and Back', async () => {
            await mount('native-player-controlled','/v/video/native-lifecycle');
            await waitForSettings('video.readyState===4','Native lifecycle media is ready');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;window.nativeSourceIdentities={};true');
            const hoverCount=hoverPoints.length;
            const preview=async tab=>{
                if(await playerLayer()==='hidden')await send('down','down');
                await evaluate(`document.querySelector('[data-web-player-tab=${JSON.stringify(tab)}]').click();true`);
                await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-ready=true]:not([data-fntv-player-outgoing])"))','The selected native source becomes ready');
                await evaluate(`(()=>{const panel=document.querySelector('#original-popover');const key=panel.dataset.fixturePlugin;if(nativeSourceIdentities[key]&&nativeSourceIdentities[key]!==panel)throw Error('A persistent native source was replaced');nativeSourceIdentities[key]=panel;})()`);
            };
            const enter=async tab=>{
                await preview(tab);
                if(await playerLayer()==='tabs')await send('down');
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="original" && Boolean(document.querySelector("[data-fntv-gamepad-focus=true]"))','Down enters a real native control');
            };
            for(const tab of ['选集','清晰度','字幕','音轨','倍速','设置']) {
                await enter(tab);
                if(tab==='倍速') {
                    assert.equal(await focus(),'native-speed-0-5','Speed focus starts at 0.5 independently of the checked current rate');
                    assert.equal(await evaluate('document.querySelector("#native-speed-1").getAttribute("aria-selected")'),'true');
                    await send('down','confirm');
                    assert.equal(await evaluate('counts.playerSpeed'),1);
                    assert.equal(await evaluate('video.playbackRate'),0.75);
                    assert.equal(await playerLayer(),'original','A confirmed rate keeps its native list open');
                    assert.equal(await evaluate('document.querySelector("#native-speed-0-75").getAttribute("aria-selected")'),'true');
                } else if(tab==='清晰度') {
                    await send('right');
                    assert.equal(await focus(),'stress-quality-auto');
                    await send('up');
                    assert.equal(await playerLayer(),'tabs','The first quality option Up returns directly to tabs');
                    await send('down');
                    await evaluate('document.querySelector("#stress-quality-original").click();true');
                    assert.equal(await evaluate('counts.playerQuality'),1,'Quality confirmation delegates to the original callback once');
                    assert.equal(await playerLayer(),'original','The confirmed TV quality menu stays expanded');
                } else if(tab==='字幕') {
                    await evaluate('document.querySelector("#stress-subtitle-row > .flex").click();true');
                    assert.equal(await evaluate('counts.playerSubtitle'),1);
                    assert.equal(await playerLayer(),'original','The confirmed subtitle list stays expanded');
                } else if(tab==='音轨') {
                    await evaluate('document.querySelector("[data-fntv-settings-native-page=audio] #real-audio-1").click();true');
                    assert.equal(await evaluate('settingsFixture.selections.audio'),1);
                    assert.equal(await playerLayer(),'original','The confirmed audio list stays expanded');
                } else if(tab==='设置') {
                    await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','Reentering a settings root retained on its audio subpage settles');
                    await send('right','down','down');
                    assert.equal(await focus(),'fntv-settings-opening');
                    await send('up');
                    assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsAuto'),'false','The first skip field Up returns to the preceding autoplay list');
                }
                await send('back');
                assert.equal(await playerLayer(),'hidden','Ordinary B closes the entire native '+tab+' panel');
                assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),false);
            }
            for(let cycle=0;cycle<3;cycle++) {
                for(const tab of ['音轨','倍速','设置','清晰度','字幕','选集'])await preview(tab);
            }
            assert.equal(await evaluate('Object.keys(nativeSourceIdentities).length'),5,'Audio and settings share one stable original source');
            assert.equal(hoverPoints.length,hoverCount,'Verified native panels use no legacy pointer hover');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-settings-loading]"))'),false);
            assert.deepEqual(await evaluate('({quality:counts.playerQuality,subtitle:counts.playerSubtitle,audio:settingsFixture.selections.audio,speed:counts.playerSpeed})'),{quality:1,subtitle:1,audio:1,speed:1},'Rapid previews never repeat the explicitly confirmed source callbacks');
            await send('back');
            assert.equal(await playerLayer(),'hidden');
            await mount('home','/v/');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-player-native-source],[data-fntv-settings-owner],[data-fntv-quality-owner],[data-fntv-track-owner]"))'),false,'Route exit removes the retained player session');
        });
        await check('the native lifecycle preserves pointer-opened menus when the first controller input follows a route change', async () => {
            await mount('home','/v/');
            window.webContents.sendInputEvent({type:'mouseMove',x:200,y:120});
            window.webContents.sendInputEvent({type:'mouseMove',x:240,y:150});
            await delay(100);
            await mount('native-player-controlled','/v/video/native-pointer-route');
            await waitForSettings('video.readyState===4','The pointer-selected playback route is ready');
            await evaluate('video.pause();true');
            window.webContents.sendInputEvent({type:'mouseMove',x:700,y:100});
            window.webContents.sendInputEvent({type:'mouseMove',x:720,y:120});
            await delay(120);
            await evaluate('document.querySelector("[data-web-player-tab=倍速]").click();true');
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true][data-fntv-player-ready=true]"))','Pointer activation opens the native speed source before controller input');
            assert.notEqual(await evaluate('document.documentElement.dataset.fntvGamepad'),'active');
            await evaluate('window.pointerOpenedSource=document.querySelector("#original-popover");true');
            await send('down');
            assert.equal(await playerLayer(),'original','The first native input keeps the pointer-opened source expanded');
            assert.equal(await evaluate('document.querySelector("#original-popover")===pointerOpenedSource'),true,'Late route bookkeeping cannot replace or close the existing source');
            assert.equal(await focus(),'native-speed-0-75','The first Down still performs its ordinary next-rate navigation');
            await send('back');
            assert.equal(await playerLayer(),'hidden');
            await mount('home','/v/');
        });
        await check('the native lifecycle exposes the episode header and follows the real fifteen-column source indices', async () => {
            await mount('native-player-controlled','/v/video/native-episode-grid');
            await waitForSettings('video.readyState===4','The native episode source is ready');
            await evaluate('video.pause();true');
            await send('down','down');
            await evaluate('document.querySelector("[data-web-player-tab=选集]").click();true');
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-player-episodes=true][data-fntv-player-ready=true]"))','The original episode source is prepared');
            if(await playerLayer()==='tabs')await send('down');
            await waitForEpisode('controlled-ep-8');
            assert.equal(await focus(),'controlled-ep-8');
            await send('up');
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvEpisodeViewChoice'),'cards','Card Up reaches the selected original view header');
            assert.equal(await playerLayer(),'original');
            await send('up');
            assert.equal(await playerLayer(),'tabs','Header Up returns to the episode function tab');
            await send('down','down');
            assert.equal(await focus(),'controlled-ep-8','Header Down restores the prior episode');
            await send('up','right','confirm');
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fntvEpisodeView==="numbers" && document.querySelectorAll("[data-fntv-episode-number=true]").length===30','The real view callback exposes the original numeric source');
            await send('down');
            assert.equal(await focus(),'controlled-ep-8');
            await send('down');
            assert.equal(await focus(),'controlled-ep-23','A numeric Down uses the original fifteen-column stride');
            await send('up');
            assert.equal(await focus(),'controlled-ep-8');
            await send('up');
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvEpisodeViewChoice'),'numbers','First-row Up returns to the numeric view header');
            const rows=await evaluate('Array.from(document.querySelectorAll("#controlled-episode-canvas > div")).map(row=>({count:row.children.length,top:row.getBoundingClientRect().top}))');
            assert.deepEqual(rows.map(row=>row.count),[15,15]);
            assert.ok(rows[1].top>rows[0].top);
            await send('back');
            assert.equal(await playerLayer(),'hidden');
            await mount('home','/v/');
        });
        await check('the native lifecycle remembers autoplay focus across pointer entry to a skip field without changing its checked value', async () => {
            await mount('native-player-controlled','/v/video/native-skip-focus-memory');
            await waitForSettings('video.readyState===4','The mixed-input settings source is ready');
            await evaluate('video.pause();true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The genuine skip field and autoplay choices are mounted');
            await send('right');
            for(const remembered of ['true','false']) {
                if(remembered==='false')await send('down');
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsAuto'),remembered);
                const point=await evaluate('(()=>{const bounds=document.querySelector("#fntv-settings-opening").getBoundingClientRect();return{x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2)};})()');
                window.webContents.sendInputEvent({type:'mouseMove',...point});
                window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
                window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
                await waitForSettings('Boolean(document.querySelector("[data-fntv-skip-editor=true]"))','The trusted pointer opens the real skip editor');
                await send('back');
                assert.equal(await focus(),'fntv-settings-opening','Dialog Back returns to the pointer-selected skip field');
                await send('up');
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsAuto'),remembered,'Skip Up restores the last focused autoplay choice');
                assert.equal(await evaluate('settingsFixture.autoplay'),true,'Moving autoplay focus never changes the checked source value');
                assert.equal(await evaluate('document.querySelector("[data-fntv-settings-auto=true]").getAttribute("aria-checked")'),'true');
            }
            assert.equal(await evaluate('settingsFixture.autoplayClicks+settingsFixture.skipSaves'),0,'The mixed-input focus round trip invokes no source writes');
            await send('back');
            assert.equal(await playerLayer(),'hidden');
            await mount('home','/v/');
        });
        await check('the native lifecycle refreshes the original quality label without replacing its selected source', async () => {
            await mount('native-player-controlled','/v/video/native-quality-label');
            await waitForSettings('video.readyState===4','The native quality label source is ready');
            await evaluate('video.pause();document.querySelector("#quality-trigger span").textContent="原画";true');
            await send('down','down');
            await evaluate('document.querySelector("[data-web-player-tab=清晰度]").click();true');
            await waitForSettings('document.querySelector("[data-web-player-tab=清晰度]")?.textContent==="原画" && Boolean(document.querySelector("#original-popover[data-fntv-player-native-kind=\\"5\\"][data-fntv-player-ready=true]"))','The TV tab displays the original quality label');
            await evaluate('window.originalQualityLabelPanel=document.querySelector("#original-popover");document.querySelector("#quality-trigger span").textContent="720P";true');
            await waitForSettings('document.querySelector("[data-web-player-tab=清晰度]")?.textContent==="720P"','A source resolution update refreshes the visible label');
            assert.equal(await evaluate('document.querySelector("[data-web-player-tab][aria-selected=true]")?.dataset.webPlayerTab'),'清晰度','Only the display label changes');
            assert.equal(await evaluate('document.querySelector("#original-popover")===originalQualityLabelPanel'),true,'The active source keeps its original identity');
            assert.equal(await evaluate('counts.playerQuality'),0,'A label refresh never selects a quality option');
            await send('back');
            assert.equal(await playerLayer(),'hidden');
            await mount('home','/v/');
        });
        await check('continuity cancellation keeps an idle page in its existing input mode', async () => {
            await send('seek-cancel');
            assert.equal(await evaluate('document.documentElement.dataset.fntvGamepad'),undefined);
        });
        await check('home starts on content and each movie is one stop', async () => {
            await send('help','back');
            assert.equal(await focus(),'a');
            await send('right'); assert.equal(await focus(),'b');
            await send('right'); assert.equal(await focus(),'c');
            await send('right'); assert.equal(await focus(),'c');
            assert.equal(await evaluate('counts.hover'),0);
            await capture('home');
        });
        await check('vertical rows restore their remembered poster', async () => {
            await send('down'); assert.equal(await focus(),'f');
            await send('left'); assert.equal(await focus(),'e');
            await send('up'); assert.equal(await focus(),'c');
            await send('down'); assert.equal(await focus(),'e');
            await evaluate('document.querySelector("#a > a").textContent="影片 a · 已看 08:32"');
            await send('up'); assert.equal(await focus(),'c');
            await send('down'); assert.equal(await focus(),'e');
        });
        await check('side navigation returns to the remembered content', async () => {
            await send('left','left'); assert.equal(await focus(),'nav-home');
            await send('right'); assert.equal(await focus(),'d');
            await send('up'); assert.equal(await focus(),'c');
        });
        await check('A opens details once and defaults to primary play', async () => {
            await send('confirm'); await delay(170);
            await send('seek-cancel');
            assert.equal(await focus(),'play');
            assert.equal(await evaluate('counts.details'),1);
            assert.equal(await evaluate('counts.hover'),0);
            await send('right'); assert.equal(await focus(),'favorite');
            await send('right'); assert.equal(await focus(),'watched');
            await send('right'); assert.equal(await focus(),'watched');
            await capture('detail');
        });
        await check('numbered episode button and anchor form one target', async () => {
            await send('down'); assert.ok((await focus()).startsWith('ep-'));
            await send('right'); assert.equal(await focus(),'ep-4');
            await send('confirm'); assert.equal(await evaluate('counts.episode'),1);
        });
        await check('route Back restores the same media card after remount', async () => {
            await send('back'); await delay(200);
            assert.equal(await focus(),'c');
        });
        await check('card context Back toggles the actual opener without opening details', async () => {
            await send('menu');
            await evaluate('Array.from(document.querySelectorAll("#fntv-gamepad-dialog button")).find(el=>el.textContent==="更多操作").click()');
            await delay(150);
            assert.equal(await evaluate('Boolean(document.querySelector("#card-menu"))'),true);
            await send('back'); await delay(150);
            assert.equal(await evaluate('Boolean(document.querySelector("#card-menu"))'),false);
            assert.equal(await evaluate('counts.details'),1);
            assert.equal(await focus(),'c');
        });
        await check('secondary filters live in the menu and B collapses the panel', async () => {
            await send('menu');
            const title = await evaluate('document.querySelector("#fntv-gamepad-dialog")?.textContent');
            assert.ok(title.includes('筛选') && title.includes('播放'));
            await evaluate('Array.from(document.querySelectorAll("#fntv-gamepad-dialog button")).find(el=>el.textContent==="筛选").click()');
            await delay(170);
            assert.equal(await evaluate('counts.filter'),1);
            await send('back');
            assert.equal(await evaluate('Boolean(document.querySelector(".origin-\\[top_center\\]"))'),false);
            assert.equal(await focus(),'c');
        });
        await check('search result cards retain a single semantic focus', async () => {
            await mount('search'); await send('right');
            assert.equal(await focus(),'result');
            await send('left','down','right'); assert.equal(await focus(),'result');
            await send('search');
            assert.equal(await evaluate('document.querySelector("#fntv-gamepad-dialog")?.getAttribute("aria-label")'),'屏幕键盘');
            await send('back');
        });
        await check('login inputs and screen keyboard retain their ordinary controls', async () => {
            await mount('login','/v/login'); await send('help','back');
            assert.equal(await focus(),'username');
            await send('confirm');
            assert.equal(await evaluate('document.querySelector("#fntv-gamepad-dialog")?.getAttribute("aria-label")'),'屏幕键盘');
            await send('back'); assert.equal(await focus(),'username');
        });
        await check('one A on the real header search opens its delayed keyboard and preserves the source clickaway boundary', async () => {
            await mount('header-search');
            assert.ok(['a','b','c'].includes(await focus()),'Search preserves the remembered first content row');
            await send('up');
            assert.equal(await focus(),'header-search-trigger');
            await send('confirm');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),1);
            assert.equal(await evaluate('document.querySelector("#header-search-input").closest("[data-header-search-overlay]")'),null);
            await send('confirm');
            await evaluate('Array.from(document.querySelectorAll("#fntv-gamepad-dialog button")).find(button=>button.textContent==="英文").click();true');
            await evaluate('document.querySelector("[data-keyboard-key=n]").click();document.querySelector("[data-keyboard-key=i]").click();true');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-pinyin-character=你]"))'),true);
            await evaluate('document.querySelector("[data-pinyin-character=你]").click();true');
            assert.equal(await evaluate('Boolean(document.querySelector("#header-search-input")?.isConnected)'),true,
                'Alphabet and Chinese candidate clicks must stay inside the original header clickaway boundary');
            await evaluate('Array.from(document.querySelectorAll("#fntv-gamepad-dialog button")).find(button=>button.textContent==="完成").click();true');
            await delay(150);
            assert.equal(await screenKeyboard(),undefined);
            assert.equal(await evaluate('document.querySelector("#header-search-input")?.value'),'q你');
            assert.deepEqual(await evaluate('counts.headerSearchValues'),['q你']);
            assert.deepEqual(await evaluate('counts.headerSearchChanges'),['q你']);
            assert.equal(await evaluate('counts.headerSearchClosed'),0);
            assert.equal(await evaluate('Boolean(document.querySelector("[data-header-search-overlay]"))'),true);
            await send('down');
            assert.equal(await focus(),'header-search-result');
            await send('up');
            assert.equal(await focus(),'header-search-input');
        });
        await check('one Y waits for the real header input and B returns to that input', async () => {
            await mount('header-search');
            await send('search');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),1);
            await send('back');
            assert.equal(await focus(),'header-search-input');
            assert.equal(await screenKeyboard(),undefined);
            await send('confirm');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),1,'A reuses the existing real input');
            await send('back');
        });
        await check('A reaches an already focused header input outside the conditional results popup', async () => {
            await mount('header-search-open');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-header-search-overlay]"))'),false);
            await send('confirm');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),0);
            await send('back');
            assert.equal(await focus(),'header-search-input');
        });
        await check('a fresh physical keyboard reaches header search and preserves ordinary text editing', async () => {
            await mount('header-search');
            await evaluate('delete document.documentElement.dataset.fntvGamepad;true');
            await physicalKey('Up');
            assert.equal(await focus(),'header-search-trigger');
            await physicalKey('Enter');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),1);
            await physicalKey('Escape');
            assert.equal(await focus(),'header-search-input');
            window.webContents.sendInputEvent({type:'keyDown',keyCode:'C'});
            window.webContents.sendInputEvent({type:'char',keyCode:'c'});
            window.webContents.sendInputEvent({type:'keyUp',keyCode:'C'});
            await delay(100);
            assert.equal(await evaluate('document.querySelector("#header-search-input").value'),'c');
            await physicalKey('Enter');
            assert.equal(await evaluate('counts.headerSearchSubmitted'),1);
            assert.equal(await screenKeyboard(),undefined,'Physical Enter in the text input retains its original behavior');
        });
        await check('delayed search keyboard opening yields to direction, Back, route and application blur', async () => {
            for(const cancellation of ['down','back','route','blur']) {
                await mount('header-search');
                await send('search');
                if(cancellation==='route')await mount('header-search-open','/v/library/search-cancelled');
                else if(cancellation==='blur')await isolated('window.dispatchEvent(new Event("blur"))');
                else await send(cancellation);
                await delay(400);
                assert.notEqual(await screenKeyboard(),'屏幕键盘',`A cancelled ${cancellation} request cannot steal focus later`);
                if(cancellation==='back')assert.equal(await evaluate('Boolean(document.querySelector("#header-search-input"))'),false,
                    'Back closes the source search after its delayed input arrives');
            }
        });
        await check('physical Tab then Enter activates the actual header search button', async () => {
            await mount('header-search');
            await evaluate('delete document.documentElement.dataset.fntvGamepad;true');
            for(let attempt=0;attempt<30;attempt++) {
                if(await evaluate('document.activeElement?.id')==='header-search-trigger')break;
                await physicalKey('Tab');
            }
            assert.equal(await evaluate('document.activeElement?.id'),'header-search-trigger');
            await physicalKey('Enter');
            await waitForKeyboard();
            assert.equal(await evaluate('counts.headerSearch'),1);
            await physicalKey('Escape');
            assert.equal(await focus(),'header-search-input');
        });
        await check('an expired search opening cannot capture a later input or retry its original trigger', async () => {
            await mount('header-search');
            await evaluate('window.fixtureSearchDelay=1800;true');
            await send('search');
            await delay(2000);
            assert.equal(await evaluate('Boolean(document.querySelector("#header-search-input"))'),true);
            assert.notEqual(await screenKeyboard(),'屏幕键盘');
            assert.equal(await evaluate('counts.headerSearch'),1);
        });
        await check('season tabs form a reachable row between play and episodes', async () => {
            await mount('season','/v/tv/season/test'); await send('help','back');
            assert.equal(await focus(),'play');
            await send('down'); assert.equal(await focus(),'season-select');
            await send('right','confirm'); assert.equal(await evaluate('counts.range'),1);
            await send('right','down'); assert.ok((await focus()).startsWith('ep-'));
            await send('up'); assert.equal(await focus(),'season-2');
        });
        await check('real version buttons remain selectable business targets', async () => {
            await mount('streams','/v/movie/streams'); await send('help','back');
            await send('down'); assert.equal(await focus(),'version-1');
            await send('confirm'); assert.equal(await evaluate('counts.version'),1);
            await send('right'); assert.equal(await focus(),'version-2');
        });
        await check('subtitle hover opens on A and its whole row selects the original inner action', async () => {
            await send('down','left'); assert.equal(await focus(),'subtitle-trigger');
            assert.equal(await evaluate('Boolean(document.querySelector("#subtitle-panel"))'),false);
            await send('confirm'); await delay(150);
            assert.equal(await focus(),'subtitle-option');
            await send('confirm'); assert.equal(await evaluate('counts.subtitle'),1);
            await send('back'); await delay(200);
            assert.equal(await evaluate('Boolean(document.querySelector("#subtitle-panel"))'),false);
            assert.equal(await focus(),'subtitle-trigger');
        });
        await check('synopsis and actor each retain one business entry', async () => {
            await mount('people','/v/movie/people'); await send('help','back');
            assert.equal(await focus(),'play');
            await send('down'); assert.equal(await focus(),'synopsis');
            await send('confirm'); assert.equal(await evaluate('counts.synopsis'),1);
            await send('down'); assert.equal(await focus(),'actor');
            await send('confirm'); assert.equal(await evaluate('counts.actor'),1);
        });
        await check('empty libraries prefer the actual retry action before navigation', async () => {
            await mount('empty','/v/library/empty'); await send('help','back');
            assert.equal(await focus(),'retry');
        });
        await check('recognized empty loading pages skip raw placeholders and retain a real retry action', async () => {
            await mount('home','/v/library/loading');
            await evaluate(`document.querySelector('#fixture').innerHTML = '<main><div id="loading-placeholder" class="cursor-pointer" tabindex="0" style="width:200px;height:60px"></div><div tabindex="0" style="width:200px;height:60px"></div></main>';true`);
            await send('down','right','confirm');
            assert.equal(await focus(), undefined);
            await evaluate(`window.emptyRetries=0;document.querySelector('main').innerHTML='<div class="trim-ui__empty--root"><button id="loading-retry" onclick="window.emptyRetries++">重试</button></div>';true`);
            await send('down');
            assert.equal(await focus(), 'loading-retry');
            await send('confirm');
            assert.equal(await evaluate('window.emptyRetries'), 1);
        });
        await check('delayed route restoration yields to the user after a deliberate move', async () => {
            await mount('home','/v/library/delayed'); await send('help','back','right','confirm');
            await delay(150);
            await evaluate('window.originalMount=mount;window.mount=function(view){originalMount(view);if(view==="home"){window.lateCard=document.querySelector("#b");lateCard.remove()}};void 0');
            await send('back'); await delay(150);
            await send('right'); assert.equal(await focus(),'c');
            await evaluate('document.querySelector(".media-row").insertBefore(lateCard,document.querySelector("#c"));window.mount=originalMount;void 0');
            await delay(160); assert.equal(await focus(),'c');
        });
        await check('HTML video Down opens the bottom controls through the compiled controller', async () => {
            await mount('player','/v/player/a');
            await evaluate('(async()=>{const video=document.querySelector("video");if(video.readyState<1)await new Promise(resolve=>video.addEventListener("loadedmetadata",resolve,{once:true}));video.currentTime=15;video.pause()})()');
            await send('up');
            assert.ok([undefined, 'hidden'].includes(await playerLayer()));
            await send('confirm');
            assert.equal(await evaluate('document.querySelector("video").paused'),false);
            assert.ok([undefined, 'hidden'].includes(await playerLayer()));
            await send('toggle-pause');
            assert.equal(await evaluate('document.querySelector("video").paused'),true);
            await send('down');
            assert.equal(await playerLayer(), 'progress');
            assert.equal(await evaluate('document.querySelector("video").paused'),true);
            const layout = await evaluate(`(() => {
                const controls = document.querySelector('#fntv-web-player-controls');
                const progress = controls.querySelector('[data-web-player-progress]').getBoundingClientRect();
                const title = controls.querySelector('.fntv-web-player-title');
                return { title: title.textContent.trim(), progressY: progress.top, progressHeight: progress.height, height: innerHeight };
            })()`);
            assert.ok(layout.title.length > 0, 'The real video title is visible');
            assert.ok(layout.progressY > layout.height * 0.6, 'The progress bar is at the bottom of the player');
            assert.ok(layout.progressHeight >= 7, 'The broad progress bar retains its readable height');
            await assertNoLegacyPlayerDialog();
        });
        await check('HTML seek previews commit on release and A toggles playback directly', async () => {
            const baseline=await evaluate('document.querySelector("video").currentTime');
            await send('right');
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime')-baseline)<1);
            await send('right-release');
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime')-baseline-10)<1);
            assert.equal(await evaluate('document.querySelector("video").paused'),true);
            await send('confirm');
            assert.equal(await evaluate('document.querySelector("video").paused'),false);
            await send('toggle-pause');
            assert.equal(await evaluate('document.querySelector("video").paused'),true);
            await assertNoLegacyPlayerDialog();
        });
        await check('HTML Back and continuity cancellation discard pending seeks', async () => {
            const baseline=await evaluate('document.querySelector("video").currentTime');
            await send('left','back');
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime')-baseline)<1);
            assert.equal(await playerLayer(), 'hidden');
            await send('down');
            await send('right','seek-cancel','right-release');
            assert.ok(Math.abs(await evaluate('document.querySelector("video").currentTime')-baseline)<1);
            assert.equal(await evaluate('document.querySelector("video").paused'),true);
            await send('back');
            assert.equal(await playerLayer(), 'hidden');
            await assertNoLegacyPlayerDialog();
        });
        await check('the playback shortcuts retain episode, volume and pause actions across hidden and open source menus', async () => {
            await mount('native-player','/v/video/shortcut-regression');
            await waitForSettings('video.readyState>=2','The shortcut fixture has its real media element');
            await evaluate(`video.pause();video.currentTime=video.duration/2;video.volume=0.5;video.muted=true;
                window.shortcutQueue={index:8,count:64,actions:[]};
                window.shortcutHandler=event=>{
                    const direction=event.detail;
                    if(direction!=='previous'&&direction!=='next')return;
                    const target=shortcutQueue.index+(direction==='previous'?-1:1);
                    if(target<1||target>shortcutQueue.count)return;
                    event.preventDefault();shortcutQueue.index=target;shortcutQueue.actions.push({direction,target});
                };
                document.addEventListener('fntv-player-episode-shortcut',shortcutHandler);true`);
            try {
                const originalTime=await evaluate('video.currentTime');
                assert.equal(await playerLayer(),'hidden');
                await send('previous','next');
                assert.deepEqual(await evaluate('shortcutQueue.actions'),[
                    {direction:'previous',target:7},{direction:'next',target:8},
                ]);
                assert.ok(Math.abs(await evaluate('video.currentTime')-originalTime)<0.1,'Shoulders never become ten-second seeks');
                await evaluate('shortcutQueue.index=1;true');
                await send('previous');
                await evaluate('shortcutQueue.index=64;true');
                await send('next');
                assert.equal(await evaluate('shortcutQueue.actions.length'),2,'Queue boundaries keep the current episode');
                assert.ok(Math.abs(await evaluate('video.currentTime')-originalTime)<0.1);
                await evaluate('shortcutQueue.index=8;true');
                await send('volume-up');
                assert.ok(Math.abs(await evaluate('video.volume')-0.55)<0.001);
                assert.equal(await evaluate('video.muted'),false);
                assert.equal(await playerLayer(),'hidden','Volume does not open the controls');
                await send('volume-down');
                for(const tab of ['选集','清晰度','字幕','音轨','倍速','设置']) {
                    await openOriginalPlayerControl(tab);
                    await evaluate('window.shortcutFocused=document.querySelector("[data-fntv-gamepad-focus=true]");true');
                    await send('volume-up','toggle-pause');
                    assert.ok(Math.abs(await evaluate('video.volume')-0.55)<0.001);
                    assert.equal(await evaluate('video.paused'),false);
                    assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")===shortcutFocused'),true,'Playback shortcuts retain menu focus');
                    await send('volume-down','toggle-pause');
                    assert.equal(await evaluate('video.paused'),true);
                    await send('next');
                    assert.equal(await playerLayer(),'hidden','An episode action closes the old source controls');
                }
                assert.equal(await evaluate('shortcutQueue.index'),14);
                assert.deepEqual(await evaluate('shortcutQueue.actions.slice(2).map(item=>item.target)'),[9,10,11,12,13,14]);
                const seekBaseline=await evaluate('video.currentTime');
                await send('right');
                assert.equal(await playerLayer(),'hidden','Left-stick seeking keeps the full controls hidden');
                assert.equal(await evaluate('getComputedStyle(document.querySelector(".fntv-web-player-scene")).display'),'none');
                assert.match(await evaluate('document.querySelector(".fntv-web-player-bubble").textContent'),/^\d{2}:\d{2} \/ \d{2}:\d{2}$/,'Seek preview displays current and total time');
                await send('seek-cancel','right-release');
                assert.ok(Math.abs(await evaluate('video.currentTime')-seekBaseline)<0.1,'Cancelling the preview leaves playback position intact');
                await mount('native-player-grouped','/v/video/shortcut-pending-group');
                await waitForSettings('video.readyState>=2','The grouped shortcut fixture has loaded');
                await evaluate('video.pause();video.volume=0.5;true');
                await openOriginalPlayerControl('选集');
                assert.equal(await focus(),'native-ep-30');
                await send('right','volume-up','toggle-pause','next');
                assert.ok(Math.abs(await evaluate('video.volume')-0.55)<0.001,'Right-stick volume remains available during an unresolved episode group');
                assert.equal(await evaluate('video.paused'),false,'Pause shortcuts remain available during an unresolved episode group');
                assert.equal(await evaluate('shortcutQueue.index'),15,'An edge-triggered shoulder action is not lost during a pending group');
                assert.equal(await playerLayer(),'hidden');
                await evaluate('video.pause();true');
                const pendingGroupTime=await evaluate('video.currentTime');
                await evaluate('document.removeEventListener("fntv-player-episode-shortcut",shortcutHandler);true');
                await send('next');
                assert.equal(await evaluate('shortcutQueue.index'),15,'An unavailable native bridge cannot invent a queue');
                assert.ok(Math.abs(await evaluate('video.currentTime')-pendingGroupTime)<0.1);
            } finally {
                await evaluate('document.removeEventListener("fntv-player-episode-shortcut",shortcutHandler);clearPlayerFixture();true');
            }
        });
        await check('player episodes keep one horizontal virtualized row and every original episode remains selectable', async () => {
            await mount('native-player','/v/video/episode-test');
            await openOriginalPlayerControl('选集');
            assert.equal(await focus(),'native-ep-8', 'The current episode receives initial focus');
            assert.equal(await evaluate('document.querySelector("#native-ep-8").classList.contains("cursor-default")'), true);
            const initialScroll = await evaluate('document.querySelector("#native-episode-scroller").scrollTop');
            assert.ok(await evaluate('document.querySelectorAll("#native-episode-canvas [id^=native-ep-]").length < 24'), 'The fixture genuinely virtualizes the long season');
            await send('confirm');
            assert.deepEqual(await evaluate('counts.playerEpisodeIds'), [], 'The original current-episode handler retains its no-op');
            for (let episode=8; episode>1; episode--) await send('left');
            const traversed = [];
            for (let episode=1; episode<=24; episode++) {
                const expected = `native-ep-${episode}`;
                await waitForEpisode(expected);
                const rect = await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]").getBoundingClientRect().toJSON()');
                traversed.push({ episode, top: rect.top });
                await send('confirm');
                if ([1, 12, 24].includes(episode)) {
                    await send('down');
                    assert.equal(await focus(), expected, 'Down never starts another row');
                    await returnEpisodeToTabs();
                    assert.equal(await playerLayer(), 'tabs');
                    assert.equal(await evaluate('document.querySelector("#fntv-web-player-controls [data-focused=true]")?.dataset.webPlayerTab'), '选集');
                    await send('down');
                    assert.equal(await playerLayer(), 'original');
                    assert.equal(await focus(), expected, 'Reentering keeps the same episode');
                }
                if (episode<24) await send('right');
            }
            assert.ok(Math.max(...traversed.map(item => item.top))-Math.min(...traversed.map(item => item.top))<2,
                'All virtualized episodes occupy the same physical row');
            assert.equal(await evaluate('counts.playerEpisode'),24);
            assert.deepEqual(await evaluate('counts.playerEpisodeIds'), Array.from({length:24}, (_, index) => `native-ep-${index+1}`));
            assert.ok(await evaluate('document.querySelector("#native-episode-scroller").scrollTop')>initialScroll,
                'Selecting later episodes advances the original virtualizer scroll axis');
            await send('right');
            assert.equal(await focus(),'native-ep-24', 'The horizontal row has a bounded last episode');
            await send('left');
            await send('left');
            assert.equal(await focus(),'native-ep-22');
            await returnEpisodeToTabs();
            assert.equal(await playerLayer(), 'tabs');
            await send('down');
            assert.equal(await focus(),'native-ep-22', 'Focus memory preserves an unplayed episode independently of the current one');
            assert.equal(await evaluate('document.querySelector("#native-ep-24").classList.contains("cursor-default")'), true);
            await send('back'); await delay(150);
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),false);
            assert.equal(await playerLayer(), 'hidden');
            await send('down','down');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),true);
            await send('up');
            assert.equal(await playerLayer(), 'progress');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),false);
            await send('down');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),true);
            await send('back');
            assert.equal(await playerLayer(), 'hidden');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),false);
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('web episode card size and complete labels scale with the playback viewport', async () => {
            const originalSize=window.getContentSize();
            try {
                for (const [width,height] of [[1280,720],[1920,1080],[2560,1440]]) {
                    window.setContentSize(width,height);
                    await delay(150);
                    assert.deepEqual(await evaluate('[innerWidth,innerHeight]'),[width,height]);
                    await mount('native-player-grouped','/v/video/episode-card-sizing');
                    await openOriginalPlayerControl('选集');
                    assert.equal(await focus(),'native-ep-30');
                    const metrics=await evaluate(`(() => {
                        const card=document.querySelector('#native-ep-30');
                        card.style.transition='all 0.2s';
                        const poster=card.firstElementChild;
                        const details=card.lastElementChild;
                        const title=details.querySelector('h3');
                        const duration=details.querySelector('p');
                        const textRects=element=>{
                            const range=document.createRange();
                            range.selectNodeContents(element);
                            return Array.from(range.getClientRects(),rect=>rect.toJSON());
                        };
                        const cards=Array.from(document.querySelectorAll('[data-fntv-player-episode=true]'));
                        return {
                            card:card.getBoundingClientRect().toJSON(),
                            poster:poster.getBoundingClientRect().toJSON(),
                            details:details.getBoundingClientRect().toJSON(),
                            title:title.getBoundingClientRect().toJSON(),
                            duration:duration.getBoundingClientRect().toJSON(),
                            titleText:textRects(title), durationText:textRects(duration),
                            background:getComputedStyle(card).backgroundColor,
                            imageComplete:poster.querySelector('img').complete && poster.querySelector('img').naturalWidth>0,
                            rows:cards.map(element=>({episode:Number(element.dataset.episode),rect:element.getBoundingClientRect().toJSON()})),
                            originalRowHeight:card.parentElement.style.height,
                            sourceTransition:card.style.transition,
                            computedTransitionDuration:getComputedStyle(card).transitionDuration,
                        };
                    })()`);
                    const scale=height/1080;
                    const near=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<2,
                        `${label} at ${width}x${height}: expected ${expected}, got ${actual}`);
                    near(metrics.card.width,304*scale,'Card width');
                    near(metrics.card.height,282*scale,'Card height');
                    near(metrics.poster.width,304*scale,'Poster width');
                    near(metrics.poster.height,175*scale,'Poster height');
                    assert.equal(metrics.originalRowHeight,'108px','The source virtualizer retains its real row size');
                    assert.ok(metrics.sourceTransition.includes('0.2s'),'The original card supplies its native all-properties transition');
                    assert.equal(metrics.computedTransitionDuration,'0s','The horizontal episode presentation suppresses the native card transition at every playback viewport');
                    assert.equal(metrics.imageComplete,true);
                    assert.equal(metrics.background,'rgba(0, 0, 0, 0)','The TV episode card retains its transparent metadata area');
                    const sorted=metrics.rows.sort((left,right)=>left.episode-right.episode);
                    assert.ok(sorted.length>1);
                    for(let index=1;index<sorted.length;index++) {
                        near(sorted[index].rect.left-sorted[index-1].rect.left,344*scale,'Original adjacent row pitch');
                        near(sorted[index].rect.top,sorted[0].rect.top,'Single episode row');
                    }
                    for(const [name,rects] of [['title',metrics.titleText],['duration',metrics.durationText]]) {
                        assert.ok(rects.length>0,`${name} has real readable text`);
                        for(const rect of rects) {
                            assert.ok(rect.width>0 && rect.height>0);
                            assert.ok(rect.top>=metrics[name].top-1 && rect.bottom<=metrics[name].bottom+1,
                                `${name} glyphs stay inside their own overflow-hidden line at ${width}x${height}`);
                            assert.ok(rect.top>=metrics.details.top-1 && rect.bottom<=metrics.details.bottom+1,
                                `${name} stays inside the original overflow-hidden metadata area at ${width}x${height}`);
                            assert.ok(rect.left>=metrics.card.left-1 && rect.right<=metrics.card.right+1
                                && rect.top>=metrics.card.top-1 && rect.bottom<=metrics.card.bottom+1,
                                `${name} stays inside the white focus card at ${width}x${height}`);
                        }
                    }
                    assert.ok(metrics.title.bottom<=metrics.duration.top+1,'Episode number and duration keep separate lines');
                    if(height===1440) {
                        await evaluate('window.resizedEpisodePanel=document.querySelector("#original-popover");true');
                        window.setContentSize(1280,720);
                        await delay(150);
                        const resized=await evaluate(`(() => {
                            const card=document.querySelector('#native-ep-30');
                            return {
                                samePanel:document.querySelector('#original-popover')===window.resizedEpisodePanel,
                                card:card.getBoundingClientRect().toJSON(),
                                poster:card.firstElementChild.getBoundingClientRect().toJSON(),
                            };
                        })()`);
                        assert.equal(resized.samePanel,true,'Resizing keeps the same original episode popover mounted');
                        near(resized.card.width,304*2/3,'Live-resized card width');
                        near(resized.card.height,282*2/3,'Live-resized card height');
                        near(resized.poster.width,304*2/3,'Live-resized poster width');
                        near(resized.poster.height,175*2/3,'Live-resized poster height');
                        assert.equal(await focus(),'native-ep-30','Resizing preserves the chosen actual episode');
                        window.setContentSize(width,height);
                        await delay(150);
                        assert.equal(await focus(),'native-ep-30','Restoring the viewport preserves the chosen actual episode');
                    }
                    await send('confirm');
                    assert.deepEqual(await evaluate('counts.playerEpisodeIds'),[],'Current episode retains its original no-op');
                    await send('left','confirm');
                    assert.deepEqual(await evaluate('counts.playerEpisodeIds'),['native-ep-29']);
                    await returnEpisodeToTabs();
                    assert.equal(await playerLayer(),'tabs');
                    await send('down');
                    assert.equal(await focus(),'native-ep-29');
                    await send('down');
                    assert.equal(await focus(),'native-ep-29');
                    await assertNoLegacyPlayerDialog();
                    await evaluate('clearPlayerFixture();true');
                }
            } finally {
                await evaluate('clearPlayerFixture();true');
                window.setContentSize(...originalSize);
                await delay(100);
            }
        });
        await check('horizontal episode selection crosses every asynchronous original group boundary', async () => {
            await mount('native-player-grouped','/v/video/grouped-episodes');
            await openOriginalPlayerControl('选集');
            assert.equal(await focus(),'native-ep-30');
            await evaluate('window.groupedBoundaryCard=document.querySelector("#native-ep-30");true');
            await send('right'); await waitForEpisode('native-ep-31');
            assert.equal(await evaluate('document.querySelector("#native-range-1").classList.contains("!text-[var(--semi-color-primary)]")'),true);
            await send('confirm');
            assert.deepEqual(await evaluate('counts.playerEpisodeIds'), ['native-ep-31']);
            await send('left'); await waitForEpisode('native-ep-30');
            assert.equal(await evaluate('document.querySelector("#native-range-0").classList.contains("!text-[var(--semi-color-primary)]")'),true);
            await send('confirm');
            await send('right'); await waitForEpisode('native-ep-31');
            await send('confirm');
            for (let episode=32; episode<=60; episode++) {
                await send('right');
                await waitForEpisode(`native-ep-${episode}`);
            }
            assert.equal(await evaluate('window.groupedBoundaryCard===document.querySelector("#native-ep-60")'),true,
                'The original virtual row is reused with another actual episode');
            await send('confirm');
            await send('right'); await waitForEpisode('native-ep-61');
            assert.equal(await evaluate('document.querySelector("#native-range-2").classList.contains("!text-[var(--semi-color-primary)]")'),true);
            await send('confirm');
            for (let episode=62; episode<=64; episode++) {
                await send('right');
                await waitForEpisode(`native-ep-${episode}`);
            }
            await send('confirm');
            assert.deepEqual(await evaluate('counts.playerEpisodeIds'), [
                'native-ep-31', 'native-ep-30', 'native-ep-31', 'native-ep-60', 'native-ep-61', 'native-ep-64',
            ]);
            await send('right');
            assert.equal(await focus(),'native-ep-64', 'The final group retains its real last episode');
            await send('down');
            assert.equal(await focus(),'native-ep-64');
            await returnEpisodeToTabs();
            assert.equal(await playerLayer(),'tabs');
            await send('down');
            assert.equal(await focus(),'native-ep-64');
            await send('left');
            assert.equal(await focus(),'native-ep-63');
            await returnEpisodeToTabs();
            assert.equal(await playerLayer(),'tabs');
            await send('down');
            assert.equal(await focus(),'native-ep-63', 'Group focus memory is independent of the playing episode');
            assert.equal(await evaluate('document.querySelector("#native-ep-64").classList.contains("cursor-default")'),true);
            await send('left','left');
            assert.equal(await focus(),'native-ep-61');
            await send('left'); await waitForEpisode('native-ep-60');
            assert.equal(await evaluate('document.querySelector("#native-range-1").classList.contains("!text-[var(--semi-color-primary)]")'),true);
            assert.deepEqual(await evaluate('counts.playerRangeClicks'), [1, 0, 1, 2, 1], 'Only genuine neighboring range handlers change groups');
            const rows = await evaluate('Array.from(document.querySelectorAll("#native-episode-canvas [data-fntv-player-episode=true]")).map(element=>element.getBoundingClientRect().top)');
            assert.ok(Math.max(...rows)-Math.min(...rows)<2, 'Later original groups preserve the same horizontal row');
            await send('down');
            assert.equal(await focus(),'native-ep-60');
            await returnEpisodeToTabs();
            assert.equal(await playerLayer(),'tabs');
            await send('down');
            assert.equal(await focus(),'native-ep-60');
            await send('back'); await delay(150);
            assert.equal(await playerLayer(),'hidden');
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('the HTML bottom controls follow the DOM fullscreen container and B hides them first', async () => {
            await mount('player','/v/player/host');
            await isolated('Object.defineProperty(document,"fullscreenElement",{configurable:true,value:document.querySelector("#fixture")});document.dispatchEvent(new Event("fullscreenchange"))');
            await send('down');
            assert.equal(await playerLayer(), 'progress');
            assert.equal(await evaluate('document.querySelector("#fntv-web-player-controls")?.parentElement.id'),'fixture');
            await send('back');
            assert.equal(await playerLayer(), 'hidden');
            assert.equal(await isolated('document.fullscreenElement?.id'), 'fixture');
            await assertNoLegacyPlayerDialog();
            await isolated('delete document.fullscreenElement;document.dispatchEvent(new Event("fullscreenchange"))');
        });
        await check('original icon-only subtitles select their real inner row handler', async () => {
            await mount('native-player','/v/video/subtitle-test');
            await evaluate(`document.querySelector('#original-player xg-right-grid').style.opacity='0';
                const trigger=document.querySelector('#native-subtitle-trigger');const icon=trigger.querySelector('svg');
                icon.setAttribute('aria-hidden','true');trigger.replaceChildren(icon);true`);
            await openOriginalPlayerControl('字幕');
            assert.equal(await focus(),'native-subtitle-row');
            await send('confirm');
            assert.equal(await evaluate('counts.playerSubtitle'),1);
            await send('back'); await delay(120);
            assert.equal(await playerLayer(), 'hidden');
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('reserved empty player plugins do not become function tabs', async () => {
            await mount('native-player','/v/video/empty-plugins');
            await evaluate(`for(const id of ['quality-trigger','playlist-trigger','native-speed-trigger']){
                const control=document.getElementById(id);control.replaceChildren();control.classList.add('cursor-pointer');control.tabIndex=0;
            }
            document.querySelector('xg-right-grid').insertAdjacentHTML('beforeend','<div class="plugin-placeholder" data-index="7"><div class="flex h-full items-center justify-center cursor-pointer" tabindex="0" style="width:100px;height:45px"></div></div>');true`);
            await send('down');
            const tabs=await evaluate('Array.from(document.querySelectorAll("#fntv-web-player-controls [data-web-player-tab]")).map(element=>element.dataset.webPlayerTab)');
            assert.deepEqual(tabs, ['字幕','音轨','设置']);
            await evaluate('clearPlayerFixture();true');
        });
        await check('disabled player buttons and disabled ancestors do not become function tabs', async () => {
            await mount('native-player','/v/video/disabled-plugins');
            await evaluate('document.querySelector("#settings-trigger button").disabled=true;document.querySelector("#native-subtitle-trigger").parentElement.setAttribute("aria-disabled","true");true');
            await send('down');
            const tabs=await evaluate('Array.from(document.querySelectorAll("#fntv-web-player-controls [data-web-player-tab]")).map(element=>element.dataset.webPlayerTab)');
            assert.deepEqual(tabs, ['选集','清晰度','倍速']);
            await evaluate('clearPlayerFixture();true');
        });
        await check('original subtitle contents skip empty rows between real choices', async () => {
            await mount('native-player','/v/video/empty-popup-rows');
            await openOriginalPlayerControl('字幕');
            assert.equal(await focus(), 'native-subtitle-row');
            await evaluate(`window.subtitleOff=0;const popup=document.querySelector('#original-popover');
                popup.insertAdjacentHTML('beforeend','<div id="empty-popup-row" class="cursor-pointer" tabindex="0" style="height:50px;margin-top:15px;background:linear-gradient(#333,#555)"></div><div id="subtitle-off" class="cursor-pointer" style="height:50px;margin-top:15px">关闭字幕</div>');
                document.querySelector('#subtitle-off').onclick=()=>window.subtitleOff++;true`);
            await send('down');
            assert.equal(await focus(), 'subtitle-off');
            await send('confirm');
            assert.equal(await evaluate('window.subtitleOff'), 1);
            await send('up');
            assert.equal(await focus(), 'native-subtitle-row');
            await send('confirm');
            assert.equal(await evaluate('counts.playerSubtitle'), 1);
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player six-tab previews never paint an old or unstyled popup and immediate Back reopen keeps the final request', async () => {
            await mount('native-player-stress','/v/video/stress-all-tabs');
            await waitForSettings('video.readyState===4','Stress media is loaded before navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
            await withPlayerFrameProbe('all-tabs',async()=>{
                await rapidAction('down',25);await rapidAction('down',25);
                const names=await evaluate('Array.from(document.querySelectorAll("#fntv-web-player-controls [data-web-player-tab]")).map(element=>element.dataset.webPlayerTab)');
                assert.deepEqual(names,['选集','清晰度','字幕','音轨','倍速','设置']);
                const presented={选集:'document.querySelector("#original-popover")?.dataset.fntvPlayerEpisodes==="true"',清晰度:'Boolean(document.querySelector("#original-popover[data-fntv-tv-quality]"))',字幕:'Boolean(document.querySelector("#original-popover[data-fntv-tv-track=subtitle]"))',音轨:'Boolean(document.querySelector("#original-popover[data-fntv-tv-track=audio]"))',倍速:'Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true]"))',设置:'Boolean(document.querySelector("[data-fntv-settings-owner]")) && document.querySelector("#original-popover")?.dataset.fixturePlugin==="3"'};
                for(const name of names){await previewRapidTab(name,40);await waitForSettings(presented[name],'Every actual source tab receives its TV presentation before stress');await delay(40);}
                for(const [interval,mountDelay]of [[25,80],[55,25],[80,55]]){
                    await evaluate(`stressFixture.mountDelay=${mountDelay};stressFixture.pageDelay=${mountDelay};stressFixture.closeDelay=140;true`);
                    await previewRapidTab('选集',interval);
                    await previewRapidTab('设置',interval);
                }
                await waitForSettings(presented.设置,'The final settings tab settles after rapid traversal');
                await rapidAction('down',40);
                assert.equal(await playerLayer(),'original');
                await evaluate('window.stressPreviousPopup=document.querySelector("#original-popover");true');
                await rapidAction('back',25);await rapidAction('down',25);await rapidAction('down',25);
                await waitForSettings('Boolean(document.querySelector("[data-fntv-settings-owner]")) && Boolean(document.querySelector("#original-popover")) && document.querySelector("#original-popover")!==window.stressPreviousPopup','B followed immediately by reopen mounts a fresh final settings popup');
                assert.equal(await playerLayer(),'tabs');
                await rapidAction('down',25);await rapidAction('back',25);
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden" && !document.querySelector("#original-popover,[data-fntv-settings-owner],[data-fntv-quality-owner]")','Back clears every source and owned settings overlay');
                await delay(650);
                assert.equal(await evaluate('Boolean(document.querySelector("#original-popover,[data-fntv-settings-owner],[data-fntv-quality-owner]"))'),false,'Deferred source requests cannot resurrect a closed panel');
            });
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player trusted pointer over TV tabs and screen controller preserves live settings and speed sources', async () => {
            await mount('native-player-stress','/v/video/stress-trusted-pointer-panels');
            await waitForSettings('video.readyState===4','Trusted pointer navigation starts with loaded video');
            await evaluate(`video.pause();video.currentTime=0;video.playbackRate=1;
                stressFixture.persistentPopovers=false;
                stressFixture.globalOutsideHoverDelay=50;
                stressFixture.retainClosedAria=true;
                window.pointerTestTrustedTargets=[];
                window.pointerTestObserver=event=>{
                    if(!event.isTrusted||!(event.target instanceof Element))return;
                    if(event.target.closest('#fntv-screen-controller'))pointerTestTrustedTargets.push('screen');
                    if(event.target.closest('[data-web-player-tab]'))pointerTestTrustedTargets.push('tabs');
                };
                window.addEventListener('mouseover',pointerTestObserver,true);true`);
            const screenExpanded=async expanded=>{
                await evaluate(`(()=>{
                    const host=document.querySelector('#fntv-screen-controller');
                    const toggle=host?.shadowRoot?.querySelector('[data-screen-toggle]');
                    if(!toggle)throw new Error('The real embedded controller is missing');
                    if((toggle.getAttribute('aria-expanded')==='true')!==${expanded})toggle.click();
                    return true;
                })()`);
                await delay(30);
            };
            const trustedPointer=async (selector, screen, click)=>{
                const point=await evaluate(`(()=>{
                    const root=${screen ? "document.querySelector('#fntv-screen-controller')?.shadowRoot" : 'document'};
                    const target=root?.querySelector(${JSON.stringify(selector)});
                    if(!target)throw new Error('The pointer target is missing');
                    const bounds=target.getBoundingClientRect();
                    return {x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2),width:bounds.width,height:bounds.height};
                })()`);
                assert.ok(point.width>1&&point.height>1,'Trusted input targets a visible real control');
                window.webContents.sendInputEvent({type:'mouseMove',x:point.x,y:point.y});
                if(click) {
                    window.webContents.sendInputEvent({type:'mouseDown',button:'left',x:point.x,y:point.y,clickCount:1});
                    window.webContents.sendInputEvent({type:'mouseUp',button:'left',x:point.x,y:point.y,clickCount:1});
                }
                await delay(160);
            };
            try {
                for(let cycle=0;cycle<2;cycle++) {
                    for(const tab of ['倍速','设置']) {
                        if(await playerLayer()==='hidden')await send('down');
                        if(await playerLayer()==='progress')await send('down');
                        assert.equal(await playerLayer(),'tabs','Each trusted-pointer entry starts on the actual TV tab row');
                        if(cycle===0)await previewRapidTab(tab,30);
                        else {
                            await screenExpanded(false);
                            await trustedPointer(`[data-web-player-tab="${tab}"]`,false,true);
                        }
                        const ready=tab==='倍速'
                            ? 'Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true] > li"))'
                            : 'document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("#original-popover")?.dataset.fixturePage==="skip"';
                        await waitForSettings(ready,'The live '+tab+' source is ready before the native pointer leaves its source trigger');
                        await evaluate('window.pointerTestPopup=document.querySelector("#original-popover");true');
                        await screenExpanded(false);
                        await trustedPointer('[data-web-player-tab][aria-selected=true]',false,false);
                        assert.equal(await evaluate('document.querySelector("#original-popover")===pointerTestPopup'),true,'The original preview survives trusted movement over its TV tab after the 50ms source-close window');
                        await screenExpanded(true);
                        const screenAction=tab==='设置'&&await playerLayer()==='original'?'right':'down';
                        await trustedPointer(`[data-screen-action=${screenAction}]`,true,true);
                        assert.equal(await playerLayer(),'original','The real screen-controller Down enters '+tab);
                        assert.equal(await evaluate('document.querySelector("#original-popover")===pointerTestPopup'),true,'Down keeps the same live source after 160ms instead of losing it to a stale hover-close timer');
                        assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-gamepad-focus=true]"))'),true,'The visible live source retains controller focus');
                        if(tab==='倍速') {
                            assert.equal(await evaluate('document.querySelectorAll("#original-popover > li[role=menuitem]").length'),7,'Every original speed option remains mounted');
                            assert.equal(await evaluate('document.querySelector("[data-fntv-player-speed=true]")===pointerTestPopup'),true,'Hidden retained speed menus cannot become the active presentation');
                            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover [data-fntv-gamepad-focus=true]"))'),true,'Speed focus belongs to the live source');
                        } else await assertSettingsColumns('auto');
                        await send('back');
                        if(await playerLayer()==='tabs')await send('back');
                        await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','Back closes the source after trusted pointer navigation');
                        await delay(180);
                    }
                }
                assert.ok(await evaluate('pointerTestTrustedTargets.includes("screen")'),'The regression sends genuine browser pointer events over the embedded controller');
                assert.ok(await evaluate('pointerTestTrustedTargets.includes("tabs")'),'The regression sends genuine browser pointer events over the replacement tab row');
                assert.ok(await evaluate('document.querySelectorAll("ul[data-stress-retained-source][aria-hidden=true]").length>=2'),'Both retired speed source menus remain mounted for stale-menu exclusion coverage');
                await assertStressMediaUnchanged();
            } finally {
                await evaluate('window.removeEventListener("mouseover",pointerTestObserver,true);clearPlayerFixture();true');
            }
        });
        await check('the rapid player expanded menus retain source and focus during trusted pointer movement over video', async () => {
            for(const tab of ['设置','清晰度','倍速']) {
                await mount('native-player-stress','/v/video/persistent-popover-'+tab);
                await waitForSettings('video.readyState===4','The real video is loaded before the persistent popup opens');
                await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;stressFixture.persistentPopovers=true;stressFixture.selectedQuality="原画";true');
                await send('down','down');
                await previewRapidTab(tab,120);
                const ready=tab==='设置'
                    ? 'document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"'
                    : tab==='清晰度'
                        ? 'document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false"'
                        : 'Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true] > li"))';
                await waitForSettings(ready,'The selected genuine source is ready');
                await send('down');
                assert.equal(await playerLayer(),'original');
                await delay(600);
                await evaluate(`window.persistentPopoverSource=document.querySelector('#original-popover');
                    window.persistentPopoverFocus=document.querySelector('[data-fntv-gamepad-focus=true]');
                    window.persistentPointerMoves=0;
                    window.persistentPointerObserver=event=>{if(event.isTrusted)persistentPointerMoves++;};
                    document.addEventListener('mousemove',persistentPointerObserver,true);true`);
                assert.equal(await evaluate('Boolean(persistentPopoverSource&&persistentPopoverFocus)'),true);
                for(const x of [30,42,54]) {
                    window.webContents.sendInputEvent({type:'mouseMove',x,y:40});
                    await delay(30);
                }
                await evaluate('document.body.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));true');
                await delay(200);
                assert.equal(await playerLayer(),'original','Pointer motion over video leaves the expanded menu open');
                assert.equal(await evaluate('document.documentElement.dataset.fntvGamepad'),'active','Pointer motion leaves the menu input owner active');
                assert.equal(await evaluate('document.querySelector("#original-popover")===persistentPopoverSource'),true,'Outside hover does not recreate or close the original source');
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")===persistentPopoverFocus'),true,'The existing selected control retains focus');
                assert.ok(await evaluate('persistentPointerMoves')>=2,'The regression sends trusted browser pointer motion');
                await evaluate('document.removeEventListener("mousemove",persistentPointerObserver,true);true');
                const point=await evaluate(`(()=>{const button=document.querySelector('#fntv-screen-controller').shadowRoot.querySelector('[data-screen-action=down]');const bounds=button.getBoundingClientRect();return{x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2)};})()`);
                window.webContents.sendInputEvent({type:'mouseMove',...point});
                window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
                window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
                await delay(180);
                assert.equal(await playerLayer(),'original','The embedded controller continues navigating the visible menu');
                assert.equal(await evaluate('document.querySelector("#original-popover")===persistentPopoverSource'),true,'Screen-controller navigation retains the same source');
                if(tab==='清晰度') {
                    await send('up');
                    await waitForSettings('document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false" && document.querySelector("#original-popover")?.dataset.fixturePage==="quality-routine"','Returning to Routine finishes its original source transition');
                    await send('right');
                    assert.equal(await focus(),'stress-quality-original');
                    await send('confirm');
                    await waitForSettings('!document.querySelector("#original-popover,[data-fntv-quality-owner]")','The original quality business close is still effective');
                    assert.equal(await evaluate('counts.playerQuality'),1,'The original confirmation handler runs once');
                    assert.equal(await playerLayer(),'tabs');
                }
                await send('back');
                if(await playerLayer()==='tabs')await send('back');
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden" && !document.querySelector("#original-popover,[data-fntv-settings-owner],[data-fntv-quality-owner]")','Back dismisses persistent popups through their original close path');
                await evaluate('clearPlayerFixture();true');
            }
        });
        await check('the rapid player persistent settings switch mounted pages without reopening their native source', async () => {
            await mount('native-player-stress','/v/video/persistent-settings-switch');
            await waitForSettings('video.readyState===4','Persistent settings starts with a loaded source video');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-native-page=auto]")?.hidden===false && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The native five-page adapter is ready');
            const before=await evaluate(`(()=>{
                window.persistentSettingsSource=document.querySelector('#original-popover');
                window.persistentSettingsPages=Array.from(document.querySelectorAll('[data-fntv-settings-native-page]'),element=>({key:element.dataset.fntvSettingsNativePage,element,content:element.firstElementChild}));
                return stressFixture.events.filter(event=>['request','mount','unmount'].includes(event.kind)).map(event=>({kind:event.kind,index:event.index}));
            })()`);
            await withPlayerFrameProbe('persistent-settings',async()=>{
                for(const interval of [0,4,8,16]) {
                    for(const category of ['ratio','info','decoder','advanced','web'])await rapidScreenAction('down',{settings:category},interval);
                    for(const category of ['advanced','decoder','info','ratio','auto'])await rapidScreenAction('up',{settings:category},interval);
                }
                await delay(300);
                assert.equal(await evaluate('document.querySelector("#original-popover")===persistentSettingsSource'),true,'Category switches keep the same native PlayerPopper');
                assert.equal(await evaluate('persistentSettingsPages.length===5 && persistentSettingsPages.every(page=>page.element.isConnected && page.element===document.querySelector(`[data-fntv-settings-native-page="${page.key}"]`) && page.content===page.element.firstElementChild)'),true,'All five genuine page roots and their content retain their identities');
                assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[data-fntv-settings-native-page]")).filter(element=>!element.hidden&&element.style.display==="contents").map(element=>element.dataset.fntvSettingsNativePage)'),['auto'],'Only the latest page is shown');
                assert.deepEqual(await evaluate('stressFixture.events.filter(event=>["request","mount","unmount"].includes(event.kind)).map(event=>({kind:event.kind,index:event.index}))'),before,'TV category navigation never reopens or remounts the native source');
                await assertSettingsColumns('auto');
                await evaluate('window.stressExpected={settings:"web"};true');
                await selectPersistentSettingsCategory('web');
                const ratioEntries=await evaluate('settingsFixture.entries.ratio');
                const trustedClick=async selector=>{
                    const point=await evaluate(`(()=>{
                        const element=document.querySelector(${JSON.stringify(selector)});
                        element.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
                        const bounds=element.getBoundingClientRect();
                        return {x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2),width:bounds.width,height:bounds.height};
                    })()`);
                    assert.ok(point.width>1&&point.height>1,'The native pointer targets a visible settings control');
                    window.webContents.sendInputEvent({type:'mouseMove',x:point.x,y:point.y});
                    window.webContents.sendInputEvent({type:'mouseDown',button:'left',x:point.x,y:point.y,clickCount:1});
                    window.webContents.sendInputEvent({type:'mouseUp',button:'left',x:point.x,y:point.y,clickCount:1});
                    await delay(50);
                };
                await trustedClick('#real-ratio-entry');
                await waitForSettings('document.querySelector("[data-fntv-settings-native-page=ratio]")?.hidden===false && document.querySelector("[data-fntv-settings-category=web]")?.getAttribute("aria-selected")==="true" && Boolean(document.querySelector("[data-fntv-gamepad-focus=true]")?.closest("[data-fntv-settings-native-page=ratio]"))','The genuine More settings entry opens its native ratio page and transfers focus to a visible ratio option');
                assert.equal(await evaluate('settingsFixture.entries.ratio'),ratioEntries+1,'The original Home ratio navigation callback runs once');
                await trustedClick('[data-fntv-settings-category=web]');
                await waitForSettings('document.querySelector("[data-fntv-settings-native-page=home]")?.hidden===false && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("[data-fntv-settings-category=web]")?.getAttribute("aria-selected")==="true"','Clicking More with the native pointer returns from ratio to the retained Home page');
                assert.equal(await evaluate('document.querySelector("#original-popover")===persistentSettingsSource'),true,'Selecting More again returns the same native root to Home');
                assert.equal(await evaluate('persistentSettingsPages.every(page=>page.element.isConnected && page.content===page.element.firstElementChild)'),true,'Returning from a native subpage retains every persistent page');
                assert.deepEqual(await evaluate('stressFixture.events.filter(event=>["request","mount","unmount"].includes(event.kind)).map(event=>({kind:event.kind,index:event.index}))'),before,'More returns from its original ratio page without reopening the source');
                assert.equal(await evaluate('settingsFixture.selections.ratio'),0,'Native page navigation does not confirm or write a ratio value');
            });
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','Back hides the complete persistent settings group');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player persistent settings retain genuine ratio advanced autoplay and skip handlers', async () => {
            await mount('native-player-stress','/v/video/persistent-settings-handlers');
            await waitForSettings('video.readyState===4','The source video is loaded before persistent option confirmation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
            await openTVSettings();
            await selectPersistentSettingsCategory('ratio');
            await evaluate('document.querySelector("#real-ratio-2").click();true');
            assert.deepEqual(await evaluate('({value:settingsFixture.ratio,writes:settingsFixture.selections.ratio})'),{value:'16:9',writes:1},'The real ratio option runs once');
            await selectPersistentSettingsCategory('advanced');
            await evaluate('document.querySelector("#real-advanced-0").click();true');
            assert.deepEqual(await evaluate('({value:settingsFixture.advanced[0],writes:settingsFixture.selections.advanced})'),{value:true,writes:1},'The original advanced switch runs once');
            await selectPersistentSettingsCategory('auto');
            await evaluate('document.querySelector("[data-fntv-settings-auto=false]").click();true');
            await waitForSettings('settingsFixture.autoplay===false && settingsFixture.autoplayClicks===1','The TV choice invokes the real switch on the retained native Home page');
            if(!skipFocusEmulated) {
                window.webContents.debugger.attach('1.3');
                await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
                skipFocusEmulated=true;
            }
            await evaluate('document.querySelector("[data-fntv-settings-time=\\"0\\"]").click();true');
            await waitForSettings('Boolean(document.querySelector("[data-fntv-skip-editor=true]"))','The retained real time input opens its editor');
            await skipAction('custom');
            await send('down','right','down','confirm');
            await skipAction('confirm');
            await waitForSettings('!document.querySelector("[data-fntv-skip-editor=true]")','The original focusout save acknowledges the edited skip duration');
            assert.deepEqual(await evaluate('({opening:skipFixture.skip_opening,ending:skipFixture.skip_ending,writes:settingsFixture.skipSaves})'),{opening:91,ending:60,writes:1},'The persistent original skip field saves exactly once');
            assert.equal(await evaluate('document.querySelector("[data-fntv-settings-native-page=home] #real-autoplay").checked'),false,'The retained Home switch shares the committed autoplay value');
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player persistent audio is scoped to its page and the separate audio tab', async () => {
            await mount('native-player-stress','/v/video/persistent-settings-audio');
            await waitForSettings('video.readyState===4','Audio classification starts with loaded video');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
            await openTVSettings();
            await selectPersistentSettingsCategory('web');
            await evaluate('document.querySelector("[data-fntv-settings-native-page=home] #real-audio-entry").click();true');
            await waitForSettings('document.querySelector("[data-fntv-settings-native-page=audio]")?.hidden===false','More settings retains its original audio entry');
            await evaluate('document.querySelector("#real-audio-1").click();true');
            assert.deepEqual(await evaluate('({value:settingsFixture.audio,writes:settingsFixture.selections.audio})'),{value:1,writes:1},'The real settings audio choice is retained');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover[data-fntv-tv-track=audio]"))'),false,'Settings audio stays in its settings presentation');
            await send('back');
            await waitForSettings('!document.querySelector("#original-popover")','The settings source finishes its original close');
            await send('down','down');
            await previewRapidTab('音轨',25);
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-tv-track=audio]")) && document.querySelector("[data-fntv-settings-native-page=audio]")?.hidden===false','The separate audio tab reads the active native audio page');
            await send('down');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-gamepad-focus=true]")?.closest("[data-fntv-settings-native-page=audio]"))'),true,'Audio tab focus cannot enter the retained hidden Home or skip pages');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-settings-owner]"))'),false,'The audio tab exposes its own track presentation');
            await send('back');
            if(await playerLayer()==='tabs')await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player persistent settings fall back when an active native capability disappears', async () => {
            for(const category of ['advanced','auto']) {
                await mount('native-player-stress','/v/video/persistent-settings-capability-'+category);
                await waitForSettings('video.readyState===4','The video is loaded before its active settings capability changes');
                await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
                await openTVSettings();
                await selectPersistentSettingsCategory(category);
                await evaluate(`(()=>{
                    const adapter=document.querySelector('[data-fntv-settings-native-adapter="1"]');
                    const home=adapter.querySelector('[data-fntv-settings-native-page=home]');
                    adapter.querySelector('[data-fntv-settings-native-page=${category}]').remove();
                    if(${JSON.stringify(category)}==='audio')home.querySelector('#real-audio-entry').remove();
                    if(${JSON.stringify(category)}==='advanced') {
                        const header=home.querySelector('.border-b');
                        header.classList.remove('cursor-pointer');
                        header.firstElementChild.onclick=null;
                    }
                    if(${JSON.stringify(category)}==='auto') {
                        home.querySelector('#real-autoplay').closest('.group').remove();
                        home.querySelector('#real-skip-entry').remove();
                    }
                    for(const page of adapter.querySelectorAll('[data-fntv-settings-native-page]')) {
                        const active=page===home;
                        page.hidden=!active;page.style.display=active?'contents':'none';
                    }
                    document.querySelector('#original-popover').dataset.fixturePage='home';
                    adapter.dispatchEvent(new Event('fntv-settings-state',{bubbles:true}));
                    return true;
                })()`);
                const fallback=category==='auto'?'ratio':'web';
                const nativePage=category==='auto'?'ratio':'home';
                await waitForSettings(`document.querySelector('[data-fntv-settings-owner]')?.dataset.fntvSettingsPending==='false' && document.querySelector('[data-fntv-settings-category=${fallback}]')?.getAttribute('aria-selected')==='true' && document.querySelector('[data-fntv-settings-native-page=${nativePage}]')?.hidden===false`,'A lost '+category+' capability commits its real fallback without retaining a loading page');
                assert.equal(await evaluate(`Boolean(document.querySelector('[data-fntv-settings-native-page=${category}]'))`),false,'The removed native capability is not recreated by the presentation');
                await assertSettingsColumns(fallback);
                await assertStressMediaUnchanged();
                await send('back');
                await evaluate('clearPlayerFixture();true');
            }
        });
        await check('the rapid player persistent settings discard late state events after Back and video replacement', async () => {
            const route='/v/video/persistent-settings-late-state';
            await mount('native-player-stress',route);
            await waitForSettings('video.readyState===4','The first media instance is ready');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The first native settings adapter commits');
            await evaluate('window.previousSettingsAdapter=document.querySelector("[data-fntv-settings-native-adapter=\\"1\\"]");window.previousSettingsState=settingsFixture;window.previousSettingsVideo=video;true');
            await send('back');
            await evaluate('previousSettingsAdapter.dispatchEvent(new CustomEvent("fntv-settings-navigate",{detail:"advanced"}));previousSettingsAdapter.dispatchEvent(new Event("fntv-settings-state",{bubbles:true}));true');
            await delay(180);
            assert.equal(await playerLayer(),'hidden','A late native layout event cannot reopen settings after Back');
            await mount('native-player-stress',route);
            await waitForSettings('video.readyState===4','The replacement video becomes ready on the same route');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.persistentSettings=true;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-native-page=auto]")?.hidden===false && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The new media instance initializes its own adapter');
            await evaluate('previousSettingsAdapter.dispatchEvent(new CustomEvent("fntv-settings-navigate",{detail:"ratio"}));previousSettingsAdapter.dispatchEvent(new Event("fntv-settings-state",{bubbles:true}));true');
            await delay(120);
            assert.equal(await evaluate('video!==previousSettingsVideo && document.querySelector("[data-fntv-settings-native-adapter=\\"1\\"]")!==previousSettingsAdapter'),true,'The replacement video owns a fresh native adapter');
            assert.deepEqual(await evaluate('({page:document.querySelector("#original-popover").dataset.fixturePage,category:document.querySelector("[data-fntv-settings-category][aria-selected=true]")?.dataset.fntvSettingsCategory,opening:skipFixture.skip_opening,ending:skipFixture.skip_ending,oldWrites:previousSettingsState.skipSaves,newWrites:settingsFixture.skipSaves})'),{page:'skip',category:'auto',opening:30,ending:60,oldWrites:0,newWrites:0},'Late old-media events cannot restore an old page or write either media instance');
            await assertStressMediaUnchanged();
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player settings missing source entries fall back to live native options', async () => {
            for(const category of ['advanced']) {
                await mount('native-player-stress','/v/video/stress-settings-missing-'+category);
                await waitForSettings('video.readyState===4','The original video loads before Home capabilities change');
                await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
                await openTVSettings();
                await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The existing native options are initially ready');
                assert.equal(await evaluate(`document.querySelector('[data-fntv-settings-category=${category}]')?.hidden`),false,'The requested category was available before reopening its native Home');
                await evaluate(`stressFixture.omitSettingsHomeEntries=[${JSON.stringify(category)}];document.querySelector('[data-fntv-settings-category=${category}]').click();true`);
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="home"','The reopened original source supplies its current Home capabilities');
                await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("[data-fntv-settings-category=web]")?.getAttribute("aria-selected")==="true"','An unavailable native destination exposes the real fallback options instead of retaining a pending page');
                await assertSettingsColumns('web');
                assert.equal(await evaluate('Boolean(document.querySelector("#real-ratio-entry"))'),true,'Other genuine native controls remain available in the fallback source');
                await assertStressMediaUnchanged();
                await send('back');
                await evaluate('clearPlayerFixture();true');
            }
        });
        await check('the rapid player settings category reconciles a native page commit before its mutation observer runs', async () => {
            await mount('native-player-stress','/v/video/stress-settings-same-turn-commit');
            await waitForSettings('video.readyState===4','The source video loads before same-turn settings reconciliation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.reuseSettingsOuter=true;stressFixture.settingsSynchronousPageCommit=true;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The initial genuine settings category is ready');
            await send('down','down','down','down','down');
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="home" && document.querySelector("[data-fntv-settings-category=web]")?.getAttribute("aria-selected")==="true" && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','More settings exposes the committed native Home page before the source changes it');
            const commit=await evaluate(`(()=>{
                const scope=document.querySelector('#original-popover');
                const outer=scope.querySelector('.real-settings-source');
                document.querySelector('#real-ratio-entry').click();
                const page=scope.dataset.fixturePage;
                const category=document.querySelector('[data-fntv-settings-category=auto]');
                category.click();
                return {page,retainedScope:scope===document.querySelector('#original-popover'),retainedOuter:outer===scope.querySelector('.real-settings-source')};
            })()`);
            assert.deepEqual(commit,{page:'ratio',retainedScope:true,retainedOuter:true},'The real native row and owned category callbacks run in order before observer delivery on the same source');
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="skip" && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("[data-fntv-settings-category=auto]")?.getAttribute("aria-selected")==="true"','The latest owned category recovers from a real source page committed ahead of its cached page');
            await assertSettingsColumns('auto');
            await send('right');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-settings-content] [data-fntv-gamepad-focus=true]"))'),true,'The reconciled final category has selectable actual options');
            await assertStressMediaUnchanged();
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player settings reopen reacquires remounted native trigger nodes', async () => {
            await mount('native-player-stress','/v/video/stress-settings-remounted-trigger');
            await waitForSettings('video.readyState===4','The original video loads before trigger reconciliation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.reuseSettingsOuter=true;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The initial settings options are ready');
            await evaluate('window.settingsTriggerBefore=document.querySelector("#settings-trigger");stressFixture.remountNativeTriggersOnClose=true;true');
            await rapidScreenAction('down',{settings:'ratio'},25);
            await waitForSettings('stressFixture.events.some(event=>event.kind==="native-triggers-remounted")','The original source reconciles its trigger nodes while the old popup closes');
            assert.equal(await evaluate('settingsTriggerBefore.isConnected'),false,'The opening request must survive replacement of its originally captured native trigger');
            assert.equal(await evaluate('Boolean(document.querySelector("#settings-trigger"))'),true,'The new native settings trigger is mounted in the same video player');
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("#original-popover")?.dataset.fixturePage==="ratio"','The final category acquires the live original trigger and reaches its real options');
            await assertSettingsColumns('ratio');
            await send('right');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover [data-fntv-gamepad-focus=true]"))'),true,'The reopened native category is selectable after trigger reconciliation');
            await assertStressMediaUnchanged();
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player settings preserve the original outer source during asynchronous page changes', async () => {
            await mount('native-player-stress','/v/video/stress-settings-retained-outer');
            await waitForSettings('video.readyState===4','The original video loads before source-page reconciliation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.reuseSettingsOuter=true;stressFixture.pageDelay=180;stressFixture.mountDelay=70;stressFixture.closeDelay=90;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The first real settings page is committed');
            await withPlayerFrameProbe('settings-retained-outer',async()=>{
                for(const interval of [25,95,180]) {
                    for(const category of ['ratio','info','decoder','advanced','web'])await rapidScreenAction('down',{settings:category},interval);
                    for(const category of ['advanced','decoder','info','ratio','auto'])await rapidScreenAction('up',{settings:category},interval);
                }
                await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false" && document.querySelector("#original-popover")?.dataset.fixturePage==="skip"','The latest request reaches the committed native page after mixed event/render timings');
                assert.ok(await evaluate('stressFixture.events.some(event=>event.kind==="settings-page"&&event.page==="skip"&&event.retainedOuter)'),'The fixture reuses the genuine source and scroll owner while changing its inner page');
                await send('right');
                assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-settings-content] [data-fntv-gamepad-focus=true]"))'),true,'The final page exposes selectable real options');
                await send('up');
                assert.equal(await playerLayer(),'tabs','The committed first content option Up returns to its playback tab');
            });
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player settings categories stay responsive while delayed original pages are replaced', async () => {
            await mount('native-player-stress','/v/video/stress-settings-pages');
            await waitForSettings('video.readyState===4','Stress media is loaded before settings navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
            await openTVSettings();
            await withPlayerFrameProbe('settings-pages',async()=>{
                for(const interval of [25,55,80]){
                    for(const [direction,categories]of [['down',['ratio','info','decoder','advanced','web']],['up',['advanced','decoder','info','ratio','auto']]]){
                        for(const category of categories){
                            await rapidScreenAction(direction,{settings:category},interval);
                        }
                    }
                }
                await waitForSettings('document.querySelector("[data-fntv-settings-category=auto]")?.getAttribute("aria-selected")==="true" && document.querySelector("#original-popover")?.dataset.fixturePage==="skip" && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The last category request wins while the original pages open and close asynchronously');
                await assertSettingsColumns('auto');
                await rapidAction('back',25);await rapidAction('down',25);await rapidAction('down',25);
                await waitForSettings('Boolean(document.querySelector("[data-fntv-settings-category=auto]")) && document.querySelector("#original-popover")?.dataset.fixturePage==="skip"','A settings category can reopen immediately after Back');
                await rapidAction('down',25);await rapidAction('back',25);
                await waitForSettings('!document.querySelector("#original-popover,[data-fntv-settings-owner],[data-fntv-quality-owner]")','Closing settings cancels pending category transitions');
                await delay(500);
            });
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player quality TV column directions return to tabs and preserve selected source options', async () => {
            await mount('native-player-stress','/v/video/quality-tv-column-directions');
            await waitForSettings('video.readyState===4','Quality directions start with loaded source video');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.selectedQuality="360p";stressFixture.selectedQualityBitrate="589Kbps - 原画";true');
            await send('down','down');
            await previewRapidTab('清晰度',25);
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="quality-routine" && document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false"','The genuine routine quality source is ready');
            await send('down');
            const focusedCategory=()=>evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvQualityCategory');
            assert.equal(await focusedCategory(),'routine','Down enters the selected routine category');
            await evaluate(`window.qualityDirectionKeyTrace=[];
                for(const type of ['keydown','keyup'])window.addEventListener(type,event=>qualityDirectionKeyTrace.push({type,key:event.key,trusted:event.isTrusted,focused:document.hasFocus(),active:document.activeElement?.id,layer:document.querySelector('#fntv-web-player-controls')?.dataset.layer}),{capture:true,once:true});true`);
            await evaluate('window.qualityDirectionPopup=document.querySelector("#original-popover");window.qualityDirectionOwner=document.querySelector("[data-fntv-quality-owner]");true');
            const up=await evaluate(`(()=>{const button=document.querySelector('#fntv-screen-controller').shadowRoot.querySelector('[data-screen-action=up]');const bounds=button.getBoundingClientRect();return {x:Math.round(bounds.left+bounds.width/2),y:Math.round(bounds.top+bounds.height/2)};})()`);
            window.webContents.sendInputEvent({type:'mouseMove',x:up.x,y:up.y});
            window.webContents.sendInputEvent({type:'mouseDown',button:'left',x:up.x,y:up.y,clickCount:1});
            window.webContents.sendInputEvent({type:'mouseUp',button:'left',x:up.x,y:up.y,clickCount:1});
            await delay(100);
            assert.equal(await playerLayer(),'tabs','A genuine screen-controller Up leaves the first quality category for its playback tab');
            assert.equal(await evaluate('document.querySelector("[data-web-player-tab][data-focused=true]")?.dataset.webPlayerTab'),'清晰度','The clarity tab receives the returned focus');
            await physicalKey('Down');
            fs.writeFileSync(path.join(__dirname,'../../.private/web15-controller/quality-direction-key-trace.json'),JSON.stringify(await evaluate('({focused:document.hasFocus(),active:document.activeElement?.id,layer:document.querySelector("#fntv-web-player-controls")?.dataset.layer,keys:qualityDirectionKeyTrace})'),null,2));
            assert.equal(await playerLayer(),'original','Keyboard Down reenters the real quality source');
            assert.equal(await evaluate('document.querySelector("#original-popover")===qualityDirectionPopup && document.querySelector("[data-fntv-quality-owner]")===qualityDirectionOwner'),true,'Up and reentry keep the same source and quality owner');
            await physicalKey('Left');
            assert.equal(await focusedCategory(),'routine','Left on the routine category stays in the navigation column');
            await physicalKey('Right');
            assert.equal(await focus(),'stress-quality-low','Right enters the genuine selected 360p option instead of the first routine row');
            assert.equal(await evaluate('document.querySelector("#stress-quality-low").dataset.fntvQualitySelected'),'true','The source marks its real selected quality');
            await physicalKey('Right');
            assert.equal(await focus(),'stress-quality-low','Right within a routine row stays in its single option column');
            await physicalKey('Left');
            assert.equal(await focusedCategory(),'routine','Left from routine content returns to its category');
            await physicalKey('Right');
            await physicalKey('Up');
            assert.equal(await focus(),'stress-quality-original','Up within routine content reaches its preceding actual option');
            await physicalKey('Up');
            assert.equal(await focus(),'stress-quality-auto','Routine navigation follows the rendered TV order with Automatic first');
            await physicalKey('Up');
            assert.equal(await playerLayer(),'tabs','Up from the first routine source row follows TV behavior to the clarity tab');
            await physicalKey('Down');
            await physicalKey('Left');
            await physicalKey('Down');
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="quality-advanced" && document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false"','Down from routine navigation opens the actual advanced category');
            assert.equal(await focusedCategory(),'advanced','Vertical category movement remains in the quality navigation column');
            await physicalKey('Down');
            await physicalKey('Left');
            assert.equal(await focusedCategory(),'advanced','Down and Left on the last advanced category stay in that category');
            await physicalKey('Right');
            assert.equal(await focus(),'stress-quality-resolution-low','Right from advanced navigation enters its selected resolution before the bitrate column');
            await physicalKey('Right');
            assert.equal(await focus(),'stress-quality-bitrate','Right from resolution enters the actual selected bitrate');
            assert.equal(await evaluate('document.querySelector("#stress-quality-bitrate").dataset.fntvQualitySelected'),'true','The second source column also retains its real selected value');
            await physicalKey('Right');
            assert.equal(await focus(),'stress-quality-bitrate','Right at the bitrate boundary stays in its column');
            await physicalKey('Left');
            assert.equal(await focus(),'stress-quality-resolution-low','Left from bitrate restores the selected resolution');
            await physicalKey('Left');
            assert.equal(await focusedCategory(),'advanced','Left from resolution returns to the advanced category');
            await physicalKey('Right');
            await physicalKey('Right');
            await physicalKey('Up');
            assert.equal(await playerLayer(),'tabs','Up from the first bitrate item returns to the playback tab');
            await physicalKey('Down');
            await physicalKey('Left');
            await physicalKey('Up');
            assert.equal(await focus(),'stress-quality-resolution','Up within resolution reaches its preceding source row');
            await physicalKey('Up');
            assert.equal(await playerLayer(),'tabs','Up from the first resolution item returns to the playback tab');
            await assertStressMediaUnchanged(1);
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden" && !document.querySelector("#original-popover,[data-fntv-quality-owner]")','Back from the returned tab completely hides quality and its native popup');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player quality pending first category keeps an upward escape and safe reentry', async () => {
            await mount('native-player-stress','/v/video/quality-tv-pending-up');
            await waitForSettings('video.readyState===4','Pending quality navigation starts with loaded video');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.pageDelay=350;stressFixture.closeDelay=300;stressFixture.mountDelay=120;true');
            await send('down','down');
            await previewRapidTab('清晰度',25);
            await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="quality-routine" && document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false"','The initial routine source commits');
            await send('down');
            await rapidScreenAction('down',{quality:'advanced'},25);
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvQualityCategory'),'advanced','Down remains on advanced navigation during its delayed native page change');
            await rapidScreenAction('up',{quality:'routine'},25);
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvQualityCategory'),'routine','Up returns to routine navigation while its native replacement is pending');
            assert.equal(await evaluate('document.querySelector("[data-fntv-quality-owner]").dataset.fntvQualityPending'),'true','The source replacement is genuinely still pending');
            await delay(100);
            await physicalKey('Up');
            assert.equal(await playerLayer(),'tabs','Up from the first category can escape during a pending native replacement');
            await physicalKey('Down');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="original" && document.querySelector("[data-fntv-quality-owner]")?.dataset.fntvQualityPending==="false" && document.querySelector("#original-popover")?.dataset.fixturePage==="quality-routine"','Down safely reenters the final real source after pending quality navigation');
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvQualityCategory'),'routine','The latest routine category receives focus after reentry');
            await assertStressMediaUnchanged();
            await send('back');
            assert.equal(await playerLayer(),'hidden','One Back follows the TV control-group dismissal behavior');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden" && !document.querySelector("#original-popover,[data-fntv-quality-owner]")','Back completely dismisses the final pending quality source');
            await delay(400);
            assert.equal(await playerLayer(),'hidden','A late original category cannot reopen quality after Back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player quality routine and advanced navigation never exposes the previous quality page or changes an option', async () => {
            await mount('native-player-stress','/v/video/stress-quality-pages');
            await waitForSettings('video.readyState===4','Stress media is loaded before quality navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
            await rapidAction('down',25);await rapidAction('down',25);await previewRapidTab('清晰度',40);
            await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=routine]"))','The actual routine quality source page opens');
            await rapidAction('down',40);
            await withPlayerFrameProbe('quality-pages',async()=>{
                for(const interval of [25,55,80]){
                    for(const category of ['advanced','routine','advanced','routine']){
                        assert.equal(await evaluate(`Boolean(document.querySelector('[data-fntv-quality-category=${JSON.stringify(category)}]'))`),true,'Quality '+category+' navigation must remain mounted during rapid category input');
                        await evaluate(`window.stressExpected={quality:${JSON.stringify(category)}};document.querySelector('[data-fntv-quality-category=${JSON.stringify(category)}]').click();true`);
                        await delay(interval);
                    }
                }
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="quality-routine" && Boolean(document.querySelector("[data-fntv-quality-category=routine][aria-selected=true]"))','The final routine request wins over delayed advanced source updates');
                await rapidAction('back',25);await rapidAction('down',25);
                if(await playerLayer()==='progress')await rapidAction('down',25);
                await previewRapidTab('清晰度',40);
                await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=routine]"))','Quality reopens immediately after Back');
                await rapidAction('down',25);await rapidAction('back',25);
                if(await playerLayer()==='tabs')await rapidAction('back',25);
                await waitForSettings('!document.querySelector("#original-popover,[data-fntv-settings-owner],[data-fntv-quality-owner]")','Closing quality leaves no original portal or unrelated owned overlay');
                await delay(650);
            });
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player quality selection delegates once and removes its owner when the source closes', async () => {
            for(const page of ['routine','advanced']) {
                await mount('native-player-stress','/v/video/quality-source-selection-'+page);
                await evaluate('stressFixture.selectedQuality="原画";true');
                await rapidAction('down',25);await rapidAction('down',25);await previewRapidTab('清晰度',40);
                await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=routine]"))','The real routine quality controls are available');
                await send('down');
                if(page==='routine') {
                    await send('right');
                    assert.equal(await focus(),'stress-quality-original','Right from the quality navigation reaches the actual original-quality source row');
                    await send('confirm');
                } else {
                    await evaluate('document.querySelector("[data-fntv-quality-category=advanced]").click();true');
                    await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePage==="quality-advanced" && Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=advanced]"))','The actual advanced quality source page is ready');
                    await evaluate('window.qualityOwnerBeforeResolution=document.querySelector("[data-fntv-quality-owner]");document.querySelector("#stress-quality-resolution-low").click();true');
                    await delay(100);
                    assert.equal(await evaluate('counts.playerQualityResolution'),1,'Resolution navigation invokes its actual source callback once');
                    assert.equal(await evaluate('counts.playerQuality'),0,'Choosing a resolution does not commit a quality bitrate');
                    assert.equal(await evaluate('document.querySelector("[data-fntv-quality-owner]")===window.qualityOwnerBeforeResolution'),true,'Resolution navigation keeps the same TV quality navigation mounted');
                    assert.equal(await playerLayer(),'original','Resolution navigation stays inside quality settings');
                    await evaluate('document.querySelector("#stress-quality-bitrate").click();true');
                }
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="tabs" && !document.querySelector("#original-popover,[data-fntv-quality-owner]")','A source quality commit closes its popup and TV owner and returns to the player tabs');
                await delay(120);
                assert.equal(await evaluate('counts.playerQuality'),1,'The actual quality business handler runs exactly once');
                assert.equal(await evaluate('Boolean(document.querySelector("#original-popover,[data-fntv-quality-owner]"))'),false,'Source-initiated close does not leave or reopen an owned quality overlay');
                await evaluate('clearPlayerFixture();true');
            }
        });
        await check('the rapid player speed layout waits for the native wrapper show phase', async () => {
            await mount('native-player-stress','/v/video/stress-speed-wrapper-show');
            await waitForSettings('video.readyState===4','The source video loads before the delayed speed wrapper opens');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.speedWrapperShowDelay=80;stressFixture.wrapPortals=true;true');
            await rapidAction('down',25);
            await rapidAction('down',25);
            await previewRapidTab('倍速',25);
            await waitForSettings('stressFixture.events.some(event=>event.kind==="speed-before-show")','The actual source wrapper completes its delayed pre-show phase');
            const preShow=await evaluate('stressFixture.events.filter(event=>event.kind==="speed-before-show")');
            assert.ok(preShow.length>0,'The regression observes a real speed wrapper before its show class is added');
            for(const phase of preShow) {
                assert.equal(phase.speedLayoutMarked,false,'The rate list has no TV layout marker before Semi confirms its wrapper is shown');
                assert.equal(phase.wrapperLayoutMarked,false,'The pending Semi wrapper keeps its original layout');
                assert.equal(phase.rowOrderChanged,false,'Pending original rate rows keep their native layout until wrapper readiness');
            }
            await waitForSettings('Boolean(document.querySelector(".semi-dropdown-wrapper-show #original-popover[data-fntv-player-speed=true][data-fntv-player-ready=true]"))','Only the source show phase releases the real speed list for TV presentation');
            assert.equal(await evaluate('document.querySelectorAll("#original-popover > li[role=menuitem]").length'),7,'All seven original speed choices remain available after the wrapper becomes shown');
            await rapidAction('down',160);
            assert.equal(await playerLayer(),'original','Down enters the delayed native speed menu');
            assert.equal(await focus(),'native-speed-0-5','The live speed options receive controller focus after their native show phase');
            await assertStressMediaUnchanged();
            await send('confirm');
            assert.equal(await evaluate('counts.playerSpeed'),1,'The selected rate delegates exactly once to its original source handler');
            assert.equal(await evaluate('video.playbackRate'),0.5,'The selected original rate controls the real video');
            await waitForSettings('!document.querySelector("#original-popover") && document.querySelector("#fntv-web-player-controls").dataset.layer==="tabs"','The original speed selection closes its shown source wrapper');
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the rapid player empty portal shells stay hidden and retained aria-hidden sources do not block reopening', async () => {
            await mount('native-player-stress','/v/video/stress-empty-portals');
            await waitForSettings('video.readyState===4','Stress media is loaded before empty portal navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.emptyShellDelay=80;stressFixture.emptySpeedDelay=80;stressFixture.wrapPortals=true;stressFixture.retainClosedAria=true;true');
            await withPlayerFrameProbe('empty-portals',async()=>{
                await rapidAction('down',25);await rapidAction('down',25);await previewRapidTab('清晰度',40);
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixtureEmpty==="false" && Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=routine]"))','The empty quality loading shell becomes a presented quality page');
                assert.equal(await evaluate('stressFixture.events.some(event=>event.kind==="empty"&&event.index==="5")'),true,'The fixture actually mounts an empty loading shell');
                await evaluate('stressFixture.emptySpeedDelay=300;true');
                await previewRapidTab('倍速',25);
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixturePlugin==="7" && document.querySelector("#original-popover")?.dataset.fixtureEmpty==="true"','The slow original speed portal mounts before its rate options arrive');
                await previewRapidTab('字幕',25);
                await waitForSettings('Boolean(document.querySelector("#original-popover[data-fntv-tv-track=subtitle]"))','Leaving an empty speed list can immediately open a different source tab');
                assert.ok(await evaluate('Array.from(document.querySelectorAll("[data-stress-retained-source][aria-hidden=true]")).some(element=>element.dataset.fixturePlugin==="7"&&element.dataset.fixtureEmpty==="true")'),'The unfinished speed portal is closed while its source options are still absent');
                await delay(320);
                assert.equal(await evaluate('document.querySelector("#fntv-web-player-controls [data-web-player-tab][aria-selected=true]").dataset.webPlayerTab'),'字幕','Late speed options do not steal the selected source tab');
                await evaluate('stressFixture.emptySpeedDelay=80;true');
                await previewRapidTab('倍速',25);
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixtureEmpty==="false" && Boolean(document.querySelector("#original-popover[data-fntv-player-speed=true]"))','The initially empty speed list becomes the actual TV rate list');
                assert.equal(await evaluate('stressFixture.events.some(event=>event.kind==="empty"&&event.index==="7")'),true,'The fixture actually mounts an empty source speed list');
                await rapidAction('down',25);await rapidAction('back',25);
                if(await playerLayer()==='tabs')await rapidAction('back',25);
                await waitForSettings('!document.querySelector("#original-popover")','The closed source can remain mounted with aria-hidden');
                if(await playerLayer()!=='hidden')await rapidAction('back',25);
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','The speed menu and its tab row are closed before reopening');
                assert.ok(await evaluate('document.querySelectorAll("[data-stress-retained-source][aria-hidden=true]").length')>0,'The fixture retains the original closed portal instead of removing it');
                await rapidAction('down',25);await rapidAction('down',25);await previewRapidTab('清晰度',25);
                await waitForSettings('document.querySelector("#original-popover")?.dataset.fixtureEmpty==="false" && Boolean(document.querySelector("#original-popover[data-fntv-tv-quality=routine]"))','Retained aria-hidden sources cannot hold the next opening request in a closing queue');
                await rapidAction('down',25);await rapidAction('back',25);
                if(await playerLayer()==='tabs')await rapidAction('back',25);
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden" && !document.querySelector("#original-popover,[data-fntv-quality-owner],[data-fntv-settings-owner]")','Closing the reopened page leaves only the intentionally retained hidden source');
                await delay(400);
            });
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings visual takeover hides original controls immediately and mouse input uses only the TV controls', async () => {
            await mount('native-player','/v/video/settings-visual-takeover');
            await evaluate(`document.querySelector('#original-player').insertAdjacentHTML('beforeend',
                '<xg-controls id="source-bottom" class="xgplayer-controls" style="display:block;height:30px"><xg-progress id="source-progress" style="display:block;height:10px"></xg-progress></xg-controls><xg-mini-progress id="source-mini-progress" style="display:block;height:4px"></xg-mini-progress><xg-start id="source-start" class="xgplayer-start" style="display:block;width:80px;height:80px"></xg-start><xg-loading id="source-loading" style="display:block;width:80px;height:20px">正在缓冲</xg-loading><xg-error id="source-error" style="display:block;width:80px;height:20px">加载失败</xg-error>');
                window.sourceVideoClicks=0;document.querySelector('video').onclick=()=>sourceVideoClicks++;true`);
            await delay(100);
            assert.equal(await playerLayer(),'hidden');
            assert.equal(await evaluate('document.documentElement.dataset.fntvWebPlayerActive'),'true','The source UI is taken over as soon as the player video is present');
            const assertOriginalControlsHidden=async()=>{
                const controls=await evaluate(`Array.from(document.querySelectorAll('#original-player .xg-top-bar,#original-player xg-right-grid,#source-bottom,#source-progress,#source-mini-progress,#source-start')).map(element=>({id:element.id||element.tagName,visibility:getComputedStyle(element).visibility,opacity:getComputedStyle(element).opacity,pointer:getComputedStyle(element).pointerEvents}))`);
                assert.ok(controls.length>=6);
                for(const control of controls) {
                    assert.equal(control.visibility,'hidden',control.id+' remains visually hidden');
                    assert.equal(control.opacity,'0',control.id+' is transparent');
                    assert.equal(control.pointer,'none',control.id+' does not intercept mouse input');
                }
            };
            await assertOriginalControlsHidden();
            for(const id of ['source-loading','source-error']) {
                assert.equal(await evaluate(`getComputedStyle(document.getElementById(${JSON.stringify(id)})).visibility`),'visible','Source loading/error feedback remains available');
            }
            window.webContents.sendInputEvent({type:'mouseMove',x:700,y:100});
            await delay(20);
            window.webContents.sendInputEvent({type:'mouseMove',x:720,y:120});
            await delay(150);
            assert.equal(await playerLayer(),'progress','Real pointer movement opens the TV progress controls');
            await assertOriginalControlsHidden();
            await waitForSettings('document.querySelector("video").readyState>=2','The fixture video is loaded before a pointer seek');
            await evaluate('document.querySelector("video").pause();document.querySelector("video").currentTime=0;true');
            const seek=await evaluate(`(()=>{const element=document.querySelector('[data-web-player-progress]');const bounds=element.getBoundingClientRect();return {x:Math.round(bounds.left+bounds.width*0.6),y:Math.round(bounds.top+bounds.height/2),left:bounds.left,width:bounds.width,duration:video.duration,paused:video.paused};})()`);
            window.webContents.sendInputEvent({type:'mouseDown',button:'left',x:seek.x,y:seek.y,clickCount:1});
            window.webContents.sendInputEvent({type:'mouseUp',button:'left',x:seek.x,y:seek.y,clickCount:1});
            await delay(150);
            const actual=await evaluate('({time:video.currentTime,paused:video.paused,sourceClicks:sourceVideoClicks})');
            assert.ok(Math.abs(actual.time-(seek.x-seek.left)/seek.width*seek.duration)<0.1,'Clicking the TV progress bar seeks the real media element');
            assert.equal(actual.paused,seek.paused,'Progress clicks preserve the playback pause state');
            assert.equal(actual.sourceClicks,0,'Progress clicks do not bubble into the original video pause handler');
            window.webContents.sendInputEvent({type:'mouseDown',button:'left',x:720,y:200,clickCount:1});
            window.webContents.sendInputEvent({type:'mouseUp',button:'left',x:720,y:200,clickCount:1});
            await delay(100);
            assert.equal(await evaluate('sourceVideoClicks'),1,'Clicking the video still invokes the original source handler exactly once');
            await assertOriginalControlsHidden();
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings real subpages share the TV columns and B removes the entire control panel', async () => {
            await mount('native-player-settings','/v/video/settings-real-source');
            await waitForSettings('document.querySelector("video").readyState===4','The fixture video has fully loaded before settings navigation');
            await evaluate('document.querySelector("video").pause();true');
            const videoBefore=await evaluate('({paused:video.paused,ready:video.readyState,time:video.currentTime})');
            for(const category of ['auto','ratio','advanced']) {
                await openTVSettings();
                await selectTVSettingsCategory(category);
                await assertSettingsColumns(category);
                if(category==='ratio') {
                    const count=await evaluate('settingsFixture.selections.ratio');
                    await evaluate('document.querySelector("#real-ratio-2").click();true');
                    await waitForSettings(`settingsFixture.selections.ratio===${count+1}`,'The genuine ratio row callback is retained');
                    assert.equal(await evaluate('settingsFixture.ratio'),'16:9');
                } else if(category==='advanced') {
                    const count=await evaluate('settingsFixture.selections.advanced');
                    await evaluate('document.querySelector("#real-advanced-0").click();true');
                    await waitForSettings(`settingsFixture.selections.advanced===${count+1}`,'The genuine advanced switch callback is retained');
                    assert.equal(await evaluate('settingsFixture.advanced[0]'),true);
                } else if(category==='web') {
                    const count=await evaluate('settingsFixture.skipSaves');
                    await evaluate('document.querySelector("#real-skip-reset").click();true');
                    await waitForSettings(`settingsFixture.skipSaves===${count+1}`,'More settings keeps the genuine source reset control');
                }
                await send('back');
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','B from every settings category hides the complete TV control panel');
                await delay(300);
                assert.equal(await evaluate(`(()=>{const popup=document.querySelector('#original-popover');return Boolean(popup&&getComputedStyle(popup).display!=='none'&&getComputedStyle(popup).visibility!=='hidden'&&popup.getBoundingClientRect().height>0);})()`),false,'B closes the real source popup');
                assert.equal(await evaluate('getComputedStyle(document.querySelector(".fntv-web-player-panel")).display'),'none','B leaves no empty black bottom panel');
                const videoAfter=await evaluate('({paused:video.paused,ready:video.readyState,time:video.currentTime})');
                assert.deepEqual(videoAfter,videoBefore,'Settings and Back preserve the loaded video state');
            }
            const entries=await evaluate('settingsFixture.entries');
            for(const category of ['skip','ratio','advanced'])assert.ok(entries[category]>0,'The real source '+category+' handler ran');
            await openTVSettings();
            assert.equal(await playerLayer(),'original','Settings is reachable after all categories have closed');
            await send('back');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings first content Up and first category Up return to playback tabs', async () => {
            await mount('native-player-settings','/v/video/settings-direction-return');
            await waitForSettings('video.readyState===4','The fixture video is ready before directional navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;true');
            await openTVSettings();
            const focusedCategory=()=>evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsCategory');
            for(const category of ['auto','ratio','info','decoder','advanced','web']) {
                if(await focusedCategory()===undefined)await send('left');
                const categories=['auto','ratio','info','decoder','advanced','web'];
                for(let step=0;step<categories.length&&await focusedCategory()!==category;step++) {
                    const current=categories.indexOf(await focusedCategory());
                    await send(categories.indexOf(category)>current?'down':'up');
                }
                await waitForSettings(`document.querySelector('[data-fntv-settings-owner]')?.dataset.fntvSettingsPending==='false' && document.querySelector('[data-fntv-settings-category=${category}]')?.getAttribute('aria-selected')==='true'`,'The category entered with controller directions has its real options');
                assert.equal(await focusedCategory(),category,'Category selection retains category focus before entering its options');
                await send('right');
                if(category==='decoder') {
                    assert.equal(await focusedCategory(),'decoder','A read-only decoder summary keeps focus in its category');
                    assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-settings-readonly]"))'),true);
                } else assert.equal(await focusedCategory(),undefined,'Right enters an available option in '+category);
                assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-gamepad-focus=true]"))'),true,'The real option receives controller focus');
                for(let step=0;step<12&&await playerLayer()==='original';step++)await send('up');
                assert.equal(await playerLayer(),'tabs','Up above the first real option returns to the playback tabs in '+category);
                assert.equal(await evaluate('document.querySelector("[data-web-player-tab][data-focused=true]")?.dataset.webPlayerTab'),'设置','The settings tab retains the returned focus');
                await send('down');
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="original" && Boolean(document.querySelector("[data-fntv-gamepad-focus=true]"))','Down restores the last settings control after returning to its playback tab');
            }
            await assertStressMediaUnchanged();
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','Back dismisses settings after directional return and reentry');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings pending categories retain navigation focus without a loading row', async () => {
            await mount('native-player-stress','/v/video/settings-pending-navigation');
            await waitForSettings('video.readyState===4','The delayed source fixture is ready before settings navigation');
            await evaluate('video.pause();video.currentTime=0;video.playbackRate=1;stressFixture.pageDelay=180;true');
            await openTVSettings();
            await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The initial category has its genuine controls');
            await withPlayerFrameProbe('settings-pending-navigation',async()=>{
                await rapidScreenAction('down',{settings:'ratio'},25);
                await waitForSettings('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="true"','A category change waits for its delayed original source page');
                assert.equal(await evaluate('document.querySelector("[data-fntv-settings-owner]").getAttribute("aria-busy")'),'true','The pending category advertises its source transition');
                await rapidScreenAction('right',{settings:'ratio'},25);
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsCategory'),'ratio','Right during a pending transition keeps focus on its selected category');
                for(let cycle=0;cycle<3;cycle++) {
                    for(const category of ['info','decoder','advanced','web'])await rapidScreenAction('down',{settings:category},35);
                    for(const category of ['advanced','decoder','info','ratio','auto'])await rapidScreenAction('up',{settings:category},35);
                    if(cycle<2)await rapidScreenAction('down',{settings:'ratio'},35);
                }
                await waitForSettings('document.querySelector("[data-fntv-settings-category=auto]")?.getAttribute("aria-selected")==="true" && document.querySelector("#original-popover")?.dataset.fixturePage==="skip" && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','The latest category settles after rapid pending navigation');
                assert.equal(await evaluate('document.querySelector("[data-fntv-settings-owner]").getAttribute("aria-busy")'),'false','The settled category clears its source transition');
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsCategory'),'auto','The final category keeps focus after source mounting');
                await send('right','up');
                assert.equal(await playerLayer(),'tabs','The settled first option Up returns to its playback tab');
                await send('down','left');
                await rapidScreenAction('down',{settings:'ratio'},15);
                await rapidScreenAction('up',{settings:'auto'},15);
                assert.equal(await evaluate('document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending'),'true','The top category is still waiting for its delayed source');
                await rapidScreenAction('up',{settings:'auto'},15);
                assert.equal(await playerLayer(),'tabs','Up can leave the first category during its pending source replacement');
                await rapidScreenAction('down',{settings:'auto'},15);
                await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="original" && document.querySelector("[data-fntv-settings-owner]")?.dataset.fntvSettingsPending==="false"','Immediate reentry during a pending source replacement reaches its final original controls');
                assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.dataset.fntvSettingsCategory'),'auto','Pending reentry preserves its category focus');
            });
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','Back remains available after pending navigation');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings skip dialog B dismisses only the editor and preserves its settings category', async () => {
            await mount('native-player-settings','/v/video/settings-real-skip-back');
            await openTVSettings();
            await selectTVSettingsCategory('auto');
            const before=await evaluate('({opening:skipFixture.skip_opening,ending:skipFixture.skip_ending,saves:settingsFixture.skipSaves})');
            await send('right','down','down');
            assert.equal(await evaluate('document.querySelector("[data-fntv-gamepad-focus=true]")?.getAttribute("data-fntv-settings-time")'),'0','The controller reaches the real opening row through the TV right column');
            await send('confirm');
            await waitForSettings('Boolean(document.querySelector("[data-fntv-skip-editor=true]"))','The real time input opens its TV editor');
            await send('back');
            assert.equal(await skipEditor(),false,'B dismisses the independent time dialog');
            assert.equal(await playerLayer(),'original','Dialog Back keeps the settings panel open');
            assert.equal(await evaluate('document.querySelector("#original-popover").dataset.fixturePage'),'skip');
            assert.equal(await evaluate('document.querySelector("[data-fntv-settings-category=auto]").getAttribute("aria-selected")'),'true');
            assert.deepEqual(await evaluate('({opening:skipFixture.skip_opening,ending:skipFixture.skip_ending,saves:settingsFixture.skipSaves})'),before,'Dialog Back does not invoke a source save');
            await assertSettingsColumns('auto');
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','A second B hides settings');
            await evaluate('clearPlayerFixture();true');
        });
        await check('the TV settings final rapid tab request wins after the original asynchronous popup closes', async () => {
            await mount('native-player-settings','/v/video/settings-real-fast-tabs');
            await send('down','down');
            let tabs=await evaluate('Array.from(document.querySelectorAll("[data-web-player-tab]")).map(element=>({name:element.dataset.webPlayerTab,selected:element.getAttribute("aria-selected")==="true"}))');
            for(let index=tabs.findIndex(tab=>tab.selected);index>0;index--)await send('left');
            const initialPlugin={'选集':'6','清晰度':'5','字幕':'4','音轨':'3','倍速':'7','设置':'3'}[tabs[0].name];
            await waitForSettings(`document.querySelector('#original-popover')?.dataset.fixturePlugin===${JSON.stringify(initialPlugin)}`,'The initial original tab preview has opened');
            tabs=await evaluate('Array.from(document.querySelectorAll("[data-web-player-tab]")).map(element=>({name:element.dataset.webPlayerTab,selected:element.getAttribute("aria-selected")==="true"}))');
            const current=tabs.findIndex(tab=>tab.selected);
            const destination=tabs.findIndex(tab=>tab.name==='设置');
            assert.ok(destination>current,'The route traverses several source popups before settings');
            for(let index=current;index<destination;index++) {
                window.webContents.send('gamepad-action','right');
                await delay(15);
            }
            await waitForSettings('document.querySelector("[data-web-player-tab][aria-selected=true]")?.dataset.webPlayerTab==="设置" && Boolean(document.querySelector("#original-popover")) && Boolean(document.querySelector("[data-fntv-settings-owner] [data-fntv-settings-navigation]"))','The last selected settings tab opens after the old delayed source popup is removed');
            assert.equal(await playerLayer(),'tabs','Rapid preview leaves navigation on the tab row');
            await send('down');
            assert.equal(await playerLayer(),'original','Down enters the final settings request');
            await assertSettingsColumns('auto');
            await send('back');
            await waitForSettings('document.querySelector("#fntv-web-player-controls").dataset.layer==="hidden"','The final asynchronous panel closes completely');
            await delay(850);
            assert.equal(await playerLayer(),'hidden','A stale intermediate tab request cannot reopen a panel after Back');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'),false);
            await evaluate('clearPlayerFixture();true');
        });
        await check('the original settings entry keeps its real audio controls available', async () => {
            await mount('native-player','/v/video/settings-test');
            await openOriginalPlayerControl('设置');
            assert.equal(await focus(),'native-audio-entry');
            await send('confirm'); await delay(120);
            assert.equal(await focus(),'native-audio-choice');
            await send('confirm');
            assert.equal(await evaluate('counts.playerAudio'),1);
            await send('back'); await delay(120);
            assert.equal(await playerLayer(), 'hidden');
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('a nested original player modal takes focus above the popover and B returns to settings', async () => {
            await mount('native-player','/v/video/advanced-test');
            await openOriginalPlayerControl('设置');
            await send('down'); assert.equal(await focus(),'native-item-header');
            await send('confirm');
            assert.equal(await evaluate('counts.playerAdvanced'),1);
            await delay(150);
            assert.equal(await focus(), 'native-modal-close');
            assert.equal(await playerLayer(), 'original');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'), true);
            const stacking = await evaluate(`({
                modal: Number.parseInt(getComputedStyle(document.querySelector('#native-advanced-modal')).zIndex, 10),
                popover: Number.parseInt(getComputedStyle(document.querySelector('#original-popover')).zIndex, 10),
            })`);
            assert.ok(stacking.modal > stacking.popover, 'The nested modal must render above the boosted original popover');
            await send('back'); await delay(120);
            assert.equal(await evaluate('Boolean(document.querySelector("#native-advanced-modal"))'), false);
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover"))'), true);
            assert.equal(await focus(), 'native-item-header');
            await send('back'); await delay(120);
            assert.equal(await playerLayer(), 'hidden');
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('the real speed hover trigger opens its original menu and selects the actual video rate', async () => {
            await mount('native-player','/v/video/speed');
            await openOriginalPlayerControl('倍速');
            assert.ok(hoverPoints.length>0,'The real speed trigger requests native browser hover');
            assert.equal(await evaluate('document.querySelector("#original-popover").dataset.fntvPlayerSpeed'),'true');
            const speedLayout=await evaluate(`(()=>{const rows=Array.from(document.querySelectorAll('#original-popover > li'));
                return {originalOrder:rows.map(e=>e.textContent.trim()),visualOrder:rows.map(e=>({label:e.textContent.trim(),top:e.getBoundingClientRect().top})).sort((a,b)=>a.top-b.top).map(e=>e.label),
                    width:rows[0].getBoundingClientRect().width,unit:Math.min(innerWidth/1920,innerHeight/1080)};})()`);
            assert.equal(speedLayout.originalOrder[0],'2x','React-owned source children retain their original order');
            assert.deepEqual(speedLayout.visualOrder,['0.5x','0.75x','1.0x','1.25x','1.5x','1.75x','2x']);
            assert.ok(Math.abs(speedLayout.width-1150*speedLayout.unit)<1,'Speed rows use the TV reference width');
            assert.equal(await focus(),'native-speed-0-5');
            assert.equal(await evaluate('document.querySelector("#native-speed-1").getAttribute("aria-selected")'),'true','Current rate and focused rate remain separate');
            await send('down'); assert.equal(await focus(),'native-speed-0-75');
            await send('confirm');
            assert.equal(await evaluate('counts.playerSpeed'),1);
            assert.equal(await evaluate('document.querySelector("video").playbackRate'),0.75);
            await delay(600);
            assert.equal(await playerLayer(),'tabs');
            await openOriginalPlayerControl('倍速');
            await send('back');await delay(150);
            assert.equal(await playerLayer(),'hidden','B closes the complete controls through the original hover dropdown owner');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-fntv-player-speed]"))'),false);
            assert.ok(await evaluate('counts.playerSpeedOutside>0'));
            assert.equal(await evaluate('document.querySelector("video").playbackRate'),0.75,'B leaves the selected source rate intact');
            await send('down','down','right');
            assert.equal(await evaluate('document.querySelector("[data-web-player-tab][aria-selected=true]").dataset.webPlayerTab'),'设置');
            await openOriginalPlayerControl('设置');
            assert.equal(await evaluate('Boolean(document.querySelector("#original-popover #native-audio-entry"))'),true,'Original settings remains reachable after returning from speed');
            await mount('native-player','/v/video/speed-next-file');
            await send('down');
            assert.equal(await playerLayer(),'progress','A new video does not inherit native hover over the previous speed control');
        });
        await check('original current-quality text delegates to the actual quality popover', async () => {
            await mount('native-player','/v/video/quality-test');
            await openOriginalPlayerControl('清晰度');
            assert.equal(await focus(),'native-quality-choice');
            await send('confirm');
            assert.equal(await evaluate('counts.playerQuality'),1);
            await send('back'); await delay(120);
            assert.equal(await playerLayer(), 'hidden','Manual Back hides the full quality control group');
            await assertNoLegacyPlayerDialog();
            await evaluate('clearPlayerFixture();true');
        });
        await check('skip time editing remains reachable through the original settings submenu with a controller', async () => {
            await mount('native-player','/v/video/skip-settings');
            await openOriginalPlayerControl('设置');
            await send('down','down');
            assert.equal(await focus(),'native-skip-entry');
            await send('confirm');
            assert.equal(await evaluate('document.querySelectorAll(".trim-ui__player--skip-time-input input[type=time]").length'),2);
            assert.equal(await evaluate('document.querySelectorAll("#native-skip-panel [role=slider]").length'),2);
            await send('back');
            await delay(150);
            assert.equal(await playerLayer(),'hidden','B closes the TV-owned settings panel after its original skip submenu is adapted');
        });
        await check('skip time editing keeps the real scope and cancels current-time drafts without saving', async () => {
            await openSkipEditor('opening');
            assert.equal(await evaluate('document.querySelector("#native-skip-scope").textContent'),'应用于 原始剧集 · 第 2 季');
            assert.equal(await evaluate('document.querySelector("#native-opening-time").min'),'00:00');
            assert.equal(await evaluate('document.querySelector("#native-ending-time").max'),'10:00');
            await skipAction('current');
            assert.equal((await skipState()).saves.length,0);
            assert.equal((await skipState()).skip_opening,30);
            await send('back');
            assert.equal(await skipEditor(),false);
            assert.equal((await skipState()).skip_opening,30);
            assert.equal((await skipState()).saves.length,0);
        });
        await check('skip time editing stages minute and second directions until A and confirms through original focusout', async () => {
            await openSkipEditor('opening');
            await skipAction('custom');
            assert.equal(await skipPicker(),true);
            await send('down','right','down');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=minute]").getAttribute("aria-valuenow")'),'1');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'31');
            await send('back');
            assert.equal(await skipPicker(),false);
            assert.equal((await skipState()).saves.length,0);
            await skipAction('custom');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=minute]").getAttribute("aria-valuenow")'),'0');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'30');
            await send('down','right','down','confirm');
            assert.equal(await skipPicker(),false);
            assert.equal((await skipState()).saves.length,0);
            await skipAction('confirm');
            assert.equal(await skipEditor(),false);
            const state=await skipState();
            assert.equal(state.skip_opening,91);
            assert.equal(state.skip_ending,60);
            assert.deepEqual(state.saves,[{scope:state.scope,skip_opening:91,skip_ending:60,source:'opening-blur'}]);
        });
        await check('skip time editing uses remaining time for endings and reset affects only the chosen field', async () => {
            await openSkipEditor('ending');
            await skipAction('current');
            assert.equal((await skipState()).saves.length,0);
            await skipAction('confirm');
            let state=await skipState();
            assert.equal(state.skip_opening,30);
            assert.equal(state.skip_ending,175);
            assert.equal(state.saves.at(-1).source,'ending-blur');
            await openSkipEditor('opening');
            await skipAction('reset');
            state=await skipState();
            assert.equal(state.skip_opening,0);
            assert.equal(state.skip_ending,60);
            assert.equal(state.saves.at(-1).source,'opening-blur');
            await send('back');
            assert.equal((await skipState()).saves.length,1);
        });
        await check('skip time editing keeps the dialog open when the original save reports an error', async () => {
            await openSkipEditor('opening');
            await skipAction('current');
            await evaluate('window.skipFixture.nextSaveError=true;true');
            await skipAction('confirm');
            assert.equal(await skipEditor(),true);
            assert.equal(await evaluate('document.querySelector(".fntv-skip-warning").textContent'),'保存失败');
            await skipAction('confirm');
            assert.equal(await skipEditor(),false,'An unchanged retry waits for its new original save acknowledgement');
            assert.equal((await skipState()).saves.length,2,'A failed request is retried through the real source handler');
        });
        await check('skip time editing remembers an unconfirmed save after B closes and reopens the same source field', async () => {
            await openSkipEditor('opening');
            await skipAction('current');
            await evaluate('window.skipFixture.nextSaveError=true;window.failedSkipHost=document.querySelector("#native-opening-time").closest("[data-player-popper-content]");true');
            await skipAction('confirm');
            assert.equal(await skipEditor(),true);
            assert.equal((await skipState()).saves.length,1);
            await send('back');
            assert.equal(await skipEditor(),false);
            await send('confirm');
            assert.equal(await skipEditor(),true);
            assert.equal(await evaluate('document.querySelector("#native-opening-time").closest("[data-player-popper-content]")===window.failedSkipHost'),true);
            await skipAction('confirm');
            assert.equal(await skipEditor(),false,'Reopening retries the optimistic value and waits for the genuine new acknowledgement');
            assert.equal((await skipState()).saves.length,2,'The unchanged retry invokes another original save');
            await send('confirm');
            assert.equal(await skipEditor(),true);
            await skipAction('reset');
            assert.equal((await skipState()).saves.length,3);
            await skipAction('confirm');
            assert.equal(await skipEditor(),false,'A real successful save clears the unconfirmed marker');
        });
        await check('skip time editing survives input replacement and returns focus to the same original field', async () => {
            await openSkipEditor('ending');
            await skipAction('current');
            await evaluate('replaceSkipInputFixture("ending");true');
            await delay(150);
            assert.equal(await skipEditor(),true);
            await skipAction('confirm');
            assert.equal(await skipEditor(),false);
            assert.equal((await skipState()).skip_opening,30);
            assert.equal((await skipState()).skip_ending,175);
            assert.equal((await skipState()).saves.at(-1).source,'ending-blur');
            assert.ok(['native-ending-time','fntv-settings-ending'].includes(await focus()));
        });
        await check('skip time editing follows TV whole-second current and remaining time', async () => {
            for(const [kind,expected] of [['opening',125],['ending',175]]){
                await openSkipEditor(kind);
                await isolated('document.querySelector("video").currentTime=125.2;true');
                await skipAction('current');
                await skipAction('confirm');
                const state=await skipState();
                assert.equal(state['skip_'+kind],expected);
                assert.equal(state.saves.at(-1).source,kind+'-blur');
            }
        });
        await check('skip time editing restores active controller focus inside a picker after window blur', async () => {
            await openSkipEditor('opening');
            await skipAction('custom');
            await isolated('window.dispatchEvent(new Event("blur"));true');
            await send('right','down');
            assert.equal(await evaluate('document.documentElement.dataset.fntvGamepad'),'active');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column][data-fntv-gamepad-focus=true]")?.dataset.fntvSkipColumn'),'second');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'31');
            await send('confirm');
            assert.equal(await skipPicker(),false);
            assert.equal((await skipState()).saves.length,0);
            await send('back');
            assert.equal(await skipEditor(),false);
            assert.equal((await skipState()).saves.length,0);
        });
        await check('skip time editing cycles TV minute and second choices and confirms minute then second', async () => {
            await openSkipEditor('opening');
            await skipAction('custom');
            await send('up');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=minute]").getAttribute("aria-valuenow")'),'9');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'30');
            await send('confirm');
            assert.equal(await skipPicker(),true,'Minute confirmation enters seconds');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column][data-fntv-gamepad-focus=true]")?.dataset.fntvSkipColumn'),'second');
            await send('left','down','right');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=minute]").getAttribute("aria-valuenow")'),'0');
            for(let i=0;i<31;i++)await send('up');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'59');
            await send('down');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-column=second]").getAttribute("aria-valuenow")'),'0');
            await send('back','back');
            assert.equal((await skipState()).saves.length,0);
        });
        await check('skip time editing returns to current time and Custom Down selects Confirm', async () => {
            await openSkipEditor('opening');
            assert.equal(await evaluate('document.querySelector("[data-fntv-skip-editor] [data-fntv-gamepad-focus=true]")?.dataset.fntvSkipAction'),'current','The main dialog starts on the available current-time shortcut');
            await send('down');
            assert.equal(await evaluate('document.activeElement.dataset.fntvSkipAction'),'custom');
            await send('down');
            assert.equal(await evaluate('document.activeElement.dataset.fntvSkipAction'),'confirm');
            await send('up','confirm');
            assert.equal(await skipPicker(),true);
            await send('confirm');
            assert.equal(await skipPicker(),true);
            await send('confirm');
            assert.equal(await skipPicker(),false);
            assert.equal(await evaluate('document.activeElement.dataset.fntvSkipAction'),'current');
            await send('back');
        });
        await check('skip time editing preserves original reset sliders and playback-position shortcuts', async () => {
            await openSkipEditor('opening');
            await send('back');
            await evaluate('document.querySelector("#native-skip-reset").click();true');
            let state=await skipState();
            assert.equal(state.skip_opening,0);
            assert.equal(state.skip_ending,0);
            assert.equal(state.saves.at(-1).source,'reset-all');
            assert.equal(await evaluate('document.querySelector("#native-skip-reset").disabled'),true);
            await evaluate('document.querySelector("#native-opening-current").click();document.querySelector("#native-ending-current").click();true');
            state=await skipState();
            assert.equal(state.skip_opening,125);
            assert.equal(state.skip_ending,175);
            await evaluate(`document.querySelector('#native-opening-slider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
                document.querySelector('#native-ending-slider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));true`);
            state=await skipState();
            assert.equal(state.skip_opening,126);
            assert.equal(state.skip_ending,176,'The ending slider retains its original RTL direction');
            assert.equal(state.saves.at(-1).source,'ending-slider');
        });
        await check('skip time editing stays fully visible at 720p 1080p and compact window sizes', async () => {
            await openSkipEditor('opening');
            for(const [width,height] of [[1280,720],[1920,1080],[960,640]]){
                window.setContentSize(width,height);
                await delay(150);
                await assertSkipGeometry(false);
                if(height===720)await captureSkip('skip-dialog');
            }
            await skipAction('custom');
            for(const [width,height] of [[1280,720],[1920,1080],[960,640]]){
                window.setContentSize(width,height);
                await delay(150);
                await assertSkipGeometry(true);
                if(height===720)await captureSkip('skip-picker');
            }
            await send('back','back');
            window.setContentSize(1280,900);
        });
        await check('skip time editing abandons stale drafts after route source and source-DOM changes', async () => {
            for(const change of ['route','source','dom','scope']){
                await openSkipEditor('opening');
                await skipAction('current');
                await evaluate(change==='route'
                    ? 'history.pushState({},"","/v/video/skip-other");true'
                    : change==='source'
                        ? 'document.querySelector("video").src="/demo.mp4?changed-source";true'
                        : change==='scope'
                            ? 'document.querySelector("#native-skip-scope").textContent="应用于 其他剧 · 第 3 季";true'
                            : 'document.querySelector("#native-opening-time").remove();true');
                await delay(250);
                await send('confirm');
                assert.equal(await skipEditor(),false,change+' changes must dismiss stale editors');
                assert.equal((await skipState()).skip_opening,30,change+' changes must preserve the original opening value');
                assert.equal((await skipState()).saves.length,0,change+' changes must discard the stale confirmation');
            }
        });
        await check('home category cards remain in the content row sequence', async () => {
            await mount('home');
            await evaluate(`const row=document.createElement('div');row.className='media-row';
                row.innerHTML='<a id="category-all" data-fntv-home-target="true" data-fntv-home-category="all" href="/v/list/all">全部</a><a id="category-movie" data-fntv-home-target="true" data-fntv-home-category="movie" href="/v/list/movie">电影</a>';
                document.querySelector('main').append(row);true`);
            await delay(150);
            await send('down'); assert.ok(['d','e','f'].includes(await focus()));
            const rememberedRecent=await focus();
            await send('down'); assert.ok(['category-all','category-movie'].includes(await focus()));
            await send('right'); assert.equal(await focus(),'category-movie');
            await send('up'); assert.equal(await focus(),rememberedRecent);
        });
        await check('home B goes to the first row before double-B exit', async () => {
            await mount('home'); await send('down','back');
            assert.ok(['a','b','c'].includes(await focus()));
            await send('back'); assert.deepEqual(commands,[]);
            await send('back'); assert.deepEqual(commands,['quit']);
        });
        await assertNoLegacyPlayerDialog();
        assert.equal(window.isVisible(),false);
        assert.equal(window.isFocused(),false);
        console.log('FNTV_TV_RESULT '+JSON.stringify({ passed, hidden: true, legacyPlaybackDialogs: await evaluate('legacyPlaybackDialogs') }));
        process.exitCode=0;
    } catch(error) {
        console.error(error.stack);
        console.error('FNTV_TV_STATE '+JSON.stringify(await evaluate('({route:location.pathname,focus:document.querySelector("[data-fntv-gamepad-focus=true]")?.outerHTML,dialog:document.querySelector("#fntv-gamepad-dialog")?.textContent,playerLayer:document.querySelector("#fntv-web-player-controls")?.dataset.layer,playerTab:document.querySelector("[data-web-player-tab][aria-selected=true]")?.dataset.webPlayerTab,playerSources:Array.from(document.querySelectorAll("[data-player-popper-content],ul.semi-dropdown-menu")).map(node=>({id:node.id,data:{...node.dataset},heading:node.querySelector("h3,div.border-b")?.textContent.trim(),display:getComputedStyle(node).display,width:node.getBoundingClientRect().width})),skip:window.skipFixture,skipInput:document.querySelector("#native-opening-time")?.value,stressEvents:window.stressFixture?.events,status:document.querySelector(".fntv-gamepad-status")?.textContent,legacyPlaybackDialogs})')));
        process.exitCode=1;
    } finally {
        window.destroy();
        server.close();
        app.exit(process.exitCode || 0);
    }
}).catch(error=>{console.error(error.stack);app.exit(1);});
app.on('window-all-closed',()=>{});
app.on('will-quit',()=>{
    try { fs.rmSync(profile,{recursive:true,force:true}); } catch {}
});
