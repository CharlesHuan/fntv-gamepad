const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');
const assert = require('node:assert/strict');
app.disableHardwareAcceleration();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-skip-save-'));
app.setPath('userData', profile);
const root = path.resolve(__dirname, '../..');
const compile = name => ts.transpileModule(fs.readFileSync(path.join(root, 'src/preload/gamepad', name), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const code = compile('skipTimeEditor.ts');
const style = compile('skipTimeEditorStyles.ts');
const keyboard = fs.readFileSync(path.join(root, 'src/preload/gamepad/keyboard.ts'), 'utf8');
const from = keyboard.indexOf('export function setControlValue');
const to = keyboard.indexOf('export class ControllerKeyboard', from);
const setter = ts.transpileModule(keyboard.slice(from, to), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const adapter = {};
const adapterCode = ts.transpileModule(fs.readFileSync(path.join(root, 'src/modules/tvWebPlayerAdapter.ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
new Function('exports', 'require', adapterCode)(adapter, require);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let win;
app.whenReady().then(async () => {
    win = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: {
        nodeIntegration: false, contextIsolation: true, offscreen: true, backgroundThrottling: false,
    } });
    win.on('show', () => { throw Error('Save regression became visible'); });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body><video style="width:640px;height:360px"></video><div id="host"></div></body>'));
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    const run = code => win.webContents.executeJavaScript(code);
    await run(`(() => {
        const styleExports={};(function(exports){${style}})(styleExports);
        const keyboardExports={};(function(exports){${setter}})(keyboardExports);
        const exports={};const require=name=>name.includes('Styles')?styleExports:keyboardExports;
        (function(exports,require){${code}})(exports,require);
        window.SkipTimeEditor=exports.SkipTimeEditor;window.getSkipTimeTarget=exports.getSkipTimeTarget;
        const video=document.querySelector('video');Object.defineProperty(video,'duration',{value:300});video.currentTime=125;
        window.focusCalls=0;window.closeCount=0;window.requests=[];
        window.setFocus=e=>{document.querySelectorAll('[data-fntv-gamepad-focus]').forEach(n=>n.removeAttribute('data-fntv-gamepad-focus'));e.dataset.fntvGamepadFocus='true';e.focus();focusCalls++};
        window.newHost=()=>{
            document.querySelector('#host').innerHTML='<div data-player-popper-content="true"><div class="flex flex-col gap-1"><p>设置</p><p>同一季</p></div><div class="trim-ui__player--skip-time-input"><input id="opening" type="time" value="00:30"></div><div class="trim-ui__player--skip-time-input"><input id="ending" type="time" value="01:00"></div></div>';
            for(const input of document.querySelectorAll('input'))bind(input);requests=[];closeCount=0;focusCalls=0;
        };
        window.bind=input=>{
            input.addEventListener('blur',()=>requests.push({kind:input.id,value:input.value}));
            input.addEventListener('change',()=>{if(window.replaceInput){window.replaceInput=false;const clone=input.cloneNode();input.replaceWith(clone);bind(clone)}});
        };
        window.open=(kind='opening')=>{
            const panel=document.createElement('div');panel.className='fntv-gamepad-panel';document.body.appendChild(panel);
            window.editor=new SkipTimeEditor(getSkipTimeTarget(document.querySelector('#'+kind)),panel,()=>{closeCount++;panel.remove()},setFocus);
            window.panel=panel;
        };
        window.click=action=>{panel.querySelector('[data-fntv-skip-action='+action+']').click()};
        window.ack=success=>{const e=document.createElement('div');e.setAttribute('role','alert');e.className=success?'semi-toast-success':'semi-toast-error';e.textContent=success?'设置成功':'保存失败';document.body.appendChild(e)};
        newHost();
    })()`);
    await run(`open();click('current');click('confirm');editor.handleAction('back');true`);
    assert.equal(await run('closeCount'), 1);
    await pause(60);
    assert.deepEqual(await run('requests'), [{kind:'opening',value:'02:05'}]);
    assert.equal(await run('requests.length'), 1, 'The cancelled RAF must not issue a second blur');
    await run(`open();window.focusBefore=focusCalls;editor.handleAction('confirm');true`);
    assert.equal(await run('requests.length'), 1, 'Reopening a pending unchanged value must not report success or retry');
    assert.equal(await run('closeCount'), 1);
    await run('ack(true);true');await pause(20);
    assert.equal(await run('closeCount'), 1, 'A late acknowledgement must not close the replacement editor');
    assert.equal(await run('focusCalls===focusBefore'), true, 'A late acknowledgement must not take focus');
    assert.equal(await run('panel.querySelector("[data-fntv-skip-action=confirm]").disabled'), false);
    await run(`editor.handleAction('back');newHost();open();click('current');click('confirm');true`);
    await pause(60);await run('ack(false);true');await pause(20);
    assert.equal(await run('requests.length'), 1);
    assert.equal(await run('panel.isConnected'), true);
    await run(`click('confirm');true`);await pause(60);
    assert.equal(await run('requests.length'), 2, 'An unchanged retry must invoke the real original blur again');
    await run('ack(true);true');await pause(20);
    assert.equal(await run('closeCount'), 1);
    await run(`newHost();open();click('current');click('confirm');true`);await pause(60);
    await run(`editor.handleAction('back');open('ending');window.focusBefore=focusCalls;true`);
    assert.equal(await run('panel.querySelector("[data-fntv-skip-action=confirm]").disabled'), true);
    await run('ack(true);true');await pause(20);
    assert.equal(await run('focusCalls===focusBefore'), true);
    assert.equal(await run('closeCount'), 1);
    await run(`click('current');click('confirm');true`);await pause(60);
    assert.deepEqual(await run('requests.map(e=>e.kind)'), ['opening','ending']);
    await run('ack(true);true');await pause(20);
    await run(`newHost();window.replaceInput=true;open();click('current');click('confirm');editor.handleAction('back');true`);
    await pause(60);assert.equal(await run('requests.length'), 1, 'A replaced controlled input is blurred exactly once');
    await run('ack(false);true');await pause(20);
    await run(`open();click('confirm');true`);await pause(60);
    assert.equal(await run('requests.length'), 2, 'Failure after B must remain retryable when reopened');
    await pause(5100);
    assert.equal(await run('panel.isConnected'), true);
    await run(`click('confirm');true`);await pause(60);
    assert.equal(await run('requests.length'), 3, 'Timeout must permit a real unchanged retry');
    await run('ack(true);true');await pause(20);
    await run(`newHost();open();click('current');click('confirm');editor.dispose();panel.remove();true`);await pause(60);
    assert.equal(await run('requests.length'), 0, 'Disposal before submission must not submit against a stale dialog');
    await run(`(() => {
        const z={useRef:value=>{const index=window.refIndex++;return window.nativeRefs[index]??(window.nativeRefs[index]={current:value})}};
        const i=()=>({t:()=> '设置成功'});
        const zg=()=>({infoItem:{parent_guid:'test-season'},skipEnabled:true,skipConfig:window.nativeConfig,setSkipConfig:update=>{window.nativeConfig=update(window.nativeConfig);renderNative()}});
        const Hr=()=>window.previousConfig;
        const Nn=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
        const Af={maxTotalSeconds:600};
        const $e=callback=>window.nativeEffects.push(callback);
        const Ue={success:()=>window.nativeSuccessCount++};
        const ve={play:{setConfigByItem:config=>new Promise((resolve,reject)=>nativeApiCalls.push({config:{...config},resolve,reject}))}};
        const Xe=(callback,options)=>({run:config=>{
            clearTimeout(window.nativeDebounce);
            window.nativeDebounce=setTimeout(()=>callback(config).then(()=>options.onSuccess()).catch(error=>nativeErrors.push(error.message)),options.debounceWait);
        }});
        let Wg;${adapter.TV_SKIP_SAVE_COMPONENT}
        window.renderNative=()=>{
            window.refIndex=0;window.nativeEffects=[];
            window.nativeControls=Wg({duration:300});nativeControls.feedbackRef.current=window.nativeRoot;
            window.previousConfig=window.nativeConfig;
            for(const effect of nativeEffects)effect();
        };
        window.bind=input=>input.addEventListener('blur',()=>{
            requests.push({kind:input.id,value:input.value});
            const [minute,second]=input.value.split(':').map(Number);
            nativeControls.setSkipTimeByType(input.id==='opening'?'skip_opening':'skip_ending',minute*60+second);
        });
        window.newNativeHost=()=>{
            newHost();window.nativeRefs=[];window.nativeApiCalls=[];window.nativeErrors=[];window.nativeSuccessCount=0;
            window.nativeConfig={skip_opening:30,skip_ending:60,guid:'test-season'};window.previousConfig=window.nativeConfig;
            const host=document.querySelector('[data-player-popper-content]');window.nativeRoot=document.createElement('div');nativeRoot.dataset.fntvSkipNativeAdapter='1';nativeRoot.append(...host.childNodes);host.appendChild(nativeRoot);renderNative();
        };
        newNativeHost();
    })()`);
    await run(`open();click('current');click('confirm');editor.handleAction('back');open();window.focusBefore=focusCalls;ack(true);true`);
    await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 1);
    assert.equal(await run('requests.length'), 1);
    assert.equal(await run('panel.isConnected'), true, 'A toast cannot confirm a verified source request');
    assert.equal(await run('panel.querySelector("[data-fntv-skip-action=confirm]").disabled'), true);
    await run('nativeApiCalls[0].resolve({});true');await pause(20);
    assert.equal(await run('closeCount'), 1);
    assert.equal(await run('focusCalls===focusBefore'), true);
    await run(`editor.handleAction('back');newNativeHost();open();click('current');click('confirm');true`);await pause(80);
    await run('nativeApiCalls[0].reject(new Error("Native failure"));true');await pause(20);
    assert.equal(await run('panel.isConnected'), true);
    await run(`click('confirm');true`);await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 2, 'The actual Wg original API must retry after a failure');
    await run(`nativeRoot.dispatchEvent(new CustomEvent('fntv-skip-save-result',{bubbles:true,detail:{status:'success',opening:125,ending:999}}));true`);
    assert.equal(await run('panel.isConnected'), true, 'Acknowledgement must match both actual configuration fields');
    await run('nativeApiCalls[1].resolve({});true');await pause(20);
    assert.equal(await run('closeCount'), 1);
    assert.equal(await run('nativeErrors.length'), 1, 'Original request errors still propagate to the source handler');
    await run(`newNativeHost();open();click('current');click('confirm');true`);await pause(5200);
    assert.equal(await run('nativeApiCalls.length'), 1);
    await run(`click('confirm');true`);await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 1, 'An unresolved native timeout must reuse its original request');
    assert.equal(await run('panel.isConnected'), true);
    await run('nativeApiCalls[0].resolve({});true');await pause(20);
    assert.equal(await run('closeCount'), 1);
    // The UI wait may have expired while the original source request remains pending.
    await run(`newNativeHost();document.querySelector('#opening').value='02:05';nativeControls.setSkipTimeByType('skip_opening',125);true`);
    await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 1);
    await run(`open('ending');click('current');click('confirm');true`);await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 1, 'A different whole-config request must wait for the unresolved source request');
    assert.equal(await run('panel.isConnected'), true);
    await run('nativeApiCalls[0].resolve({});true');await pause(40);
    assert.equal(await run('nativeApiCalls.length'), 2, 'The queued request starts after the previous request completes');
    assert.deepEqual(await run('nativeApiCalls.map(call=>call.config)'), [
        {skip_opening:125,skip_ending:60,guid:'test-season'},
        {skip_opening:125,skip_ending:175,guid:'test-season'},
    ]);
    assert.equal(await run('panel.isConnected'), true, 'The earlier result must not confirm a different ending value');
    assert.equal(await run('panel.querySelector("[data-fntv-skip-action=confirm]").disabled'), true);
    await run('nativeApiCalls[1].resolve({});true');await pause(20);
    assert.equal(await run('closeCount'), 1, 'Only the latest whole-config result confirms the editor');
    await run(`newNativeHost();nativeControls.setSkipTimeByType('skip_opening',125);true`);await pause(80);
    await run(`nativeControls.setSkipTimeByType('skip_ending',175);true`);await pause(80);
    assert.equal(await run('nativeApiCalls.length'), 1);
    await run('nativeApiCalls[0].reject(new Error("Queued predecessor failed"));true');await pause(40);
    assert.equal(await run('nativeApiCalls.length'), 2, 'A failed predecessor must release the next queued original request');
    assert.deepEqual(await run('nativeApiCalls[1].config'), {skip_opening:125,skip_ending:175,guid:'test-season'});
    await run('nativeApiCalls[1].resolve({});true');await pause(20);
    console.log('PASS original blur exactly once, pre-RAF B, late acknowledgement, reopen, failed/timeout retry, shared-host serialization, controlled-input replacement and disposal');
    console.log('PASS actual Wg API execution, failed same-value retry, native result correlation, toast rejection and unresolved-timeout deduplication');
    console.log('PASS whole-config request ordering, latest two-field acknowledgement and queue continuation after rejection');
}).then(()=>app.quit()).catch(error=>{console.error(error);app.exit(1)});
app.on('quit', () => {
    const target = fs.realpathSync(profile);
    if (path.dirname(target) !== fs.realpathSync(os.tmpdir()) || !path.basename(target).startsWith('fntv-skip-save-')
        || fs.lstatSync(profile).isSymbolicLink()) return;
    try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
});
