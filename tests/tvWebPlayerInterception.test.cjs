const assert = require('node:assert/strict');
const { EventEmitter, getEventListeners } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const filename = 'bf29a647181e25c03987ab8cc8f81a1a-DB2rIeMx.js';
const sharedFilename = '5e689e2b01672bf33996e75d5e372ff6-CS37gZfS.js';
const scrollFilename = 'e92c63c8ab9671f6200ee284dd2121ea-D05-dosK.js';
const player099Filename = 'bf29a647181e25c03987ab8cc8f81a1a-C0GXBLBd.js';
const moduleNames = [filename, sharedFilename, scrollFilename, player099Filename];
const compiledFile = path.join(__dirname, '../dest/main/handlers/plugins/tvWebPlayer.js');

function episodeShortcutSource() {
    const adapter = require('../dest/modules/tvWebPlayerAdapter.js');
    const originalSelection = require('./fixtures/original-episode-select.cjs');
    const document = new EventTarget();
    const root = { isConnected: true };
    const calls = [];
    const state = { guid: 'episode-2', loading: false, visible: true, playlist: [] };
    const refs = [];
    const effects = [];
    let refIndex = 0;
    let effectIndex = 0;
    let pendingEffects = [];
    const player = {
        pause: () => calls.push(['pause']),
        duration: 300,
        currentTime: 50,
        on() {},
        off() {},
    };
    const scope = {
        document,
        r: () => ({ id: state.guid }),
        s: () => (route, options) => calls.push(['navigate', route, options.replace]),
        L: () => ({ player }),
        Ao: () => ({ close: () => calls.push(['close']) }),
        zn: () => ({ setIsInitialLoadingState: value => calls.push(['loading', value]), temporarySkipDisabled: { current: false } }),
        zt: () => ({ showTips: () => calls.push(['missing']) }),
        F: callback => callback,
        Aa: () => calls.push(['reset']),
        Bo: () => ({ hls: { stopLoad: () => calls.push(['stop-load']) } }),
        y: { NotFoundError: 'missing' },
        Wt: { Video: 'video' },
        pi: episodeNumber => episodeNumber === -1,
        z: {
            useMemo: callback => callback(),
            useRef: initial => refs[refIndex++] ?? (refs[refIndex - 1] = { current: initial }),
            useLayoutEffect: (callback, dependencies) => {
                const index = effectIndex++;
                if (!effects[index] || dependencies === undefined) pendingEffects.push({ index, callback });
            },
            useEffect() {},
            useState: initial => [initial, () => {}],
        },
    };
    vm.runInNewContext(`let hp,oh,useFntvEpisodeShortcut,Op;${adapter.TV_EPISODE_QUEUE_COMPONENT};${originalSelection};${adapter.TV_EPISODE_SHORTCUT_HOOK};globalThis.nativeEpisode={queue:hp,shortcut:useFntvEpisodeShortcut};`, scope);
    const begin = () => { refIndex = 0; effectIndex = 0; pendingEffects = []; };
    const commit = () => {
        for (const { index, callback } of pendingEffects) {
            effects[index]?.cleanup?.();
            effects[index] = { cleanup: callback() };
        }
    };
    const render = () => {
        begin();
        const queue = scope.nativeEpisode.queue({ playlist: state.playlist });
        scope.nativeEpisode.shortcut(queue.previousId, queue.nextId, state.loading, state.visible).current = root;
        commit();
        return queue;
    };
    const dispatch = (direction, cancelable = true) => !document.dispatchEvent(new CustomEvent('fntv-player-episode-shortcut', { detail: direction, cancelable }));
    return { adapter, scope, state, root, calls, render, dispatch, document, begin, commit,
        unmount: () => effects.forEach(effect => effect?.cleanup?.()) };
}

test('the source-native episode queue retains its complete ordering and adjacent boundaries', () => {
    const source = episodeShortcutSource();
    source.state.playlist = [{ guid: 'unknown-a', episodeNumber: -1 },
        ...Array.from({ length: 130 }, (_, index) => ({ guid: `episode-${index + 1}`, episodeNumber: index + 1 })),
        { guid: 'unknown-b', episodeNumber: -1 }];
    source.state.guid = 'episode-64';
    let queue = source.render();
    assert.equal(queue.index, 63);
    assert.equal(queue.previousId, 'episode-63');
    assert.equal(queue.nextId, 'episode-65');
    assert.equal(queue.currentMedia.guid, 'episode-64');
    assert.equal(queue.nextMedia.guid, 'episode-65');
    queue.onNext();
    assert.deepEqual(source.calls, [['navigate', '/video/episode-65', true]], 'The existing next callback remains the original source router operation');

    source.state.guid = 'episode-1';
    queue = source.render();
    assert.equal(queue.previousId, undefined);
    assert.equal(queue.nextId, 'episode-2');
    source.state.guid = 'episode-130';
    queue = source.render();
    assert.equal(queue.nextId, 'unknown-a', 'Unknown-number entries retain the original source queue order');
    source.state.guid = 'unknown-b';
    queue = source.render();
    assert.equal(queue.previousId, 'unknown-a');
    assert.equal(queue.nextId, undefined);
    source.state.guid = 'absent';
    queue = source.render();
    assert.equal(queue.previousId, undefined);
    assert.equal(queue.nextId, undefined);
    source.state.playlist = [{ guid: 'absent', episodeNumber: 1 }];
    queue = source.render();
    assert.equal(queue.previousId, undefined);
    assert.equal(queue.nextId, undefined);
    source.unmount();
});

test('episode shortcuts delegate to the genuine selection callback and use the latest rendered queue', () => {
    const source = episodeShortcutSource();
    source.state.playlist = Array.from({ length: 4 }, (_, index) => ({ guid: `episode-${index + 1}`, episodeNumber: index + 1 }));
    source.render();
    assert.equal(getEventListeners(source.document, 'fntv-player-episode-shortcut').length, 1);
    assert.equal(source.dispatch('previous'), true);
    assert.deepEqual(source.calls, [['pause'], ['reset'], ['stop-load'], ['loading', true], ['navigate', '/video/episode-1', true], ['close']]);
    source.calls.length = 0;
    source.state.guid = 'episode-3';
    source.render();
    assert.equal(getEventListeners(source.document, 'fntv-player-episode-shortcut').length, 1);
    assert.equal(source.dispatch('next'), true);
    assert.deepEqual(source.calls, [['pause'], ['reset'], ['stop-load'], ['loading', true], ['navigate', '/video/episode-4', true], ['close']], 'A later render invokes the current original handler and current adjacent GUID');
    source.calls.length = 0;
    source.state.guid = 'episode-1';
    source.render();
    assert.equal(source.dispatch('previous'), false);
    assert.deepEqual(source.calls, []);
    source.state.guid = 'episode-4';
    source.render();
    assert.equal(source.dispatch('next'), false);
    assert.deepEqual(source.calls, []);
    source.unmount();
    assert.equal(getEventListeners(source.document, 'fntv-player-episode-shortcut').length, 0);
    assert.equal(source.dispatch('previous'), false);
    assert.deepEqual(source.calls, []);
});

test('episode shortcut loading, unavailable, disconnected and invalid requests never invoke source business actions', () => {
    const source = episodeShortcutSource();
    source.state.playlist = Array.from({ length: 3 }, (_, index) => ({ guid: `episode-${index + 1}`, episodeNumber: index + 1 }));
    for (const state of [{ loading:true, visible:true }, { loading:false, visible:false }]) {
        Object.assign(source.state, state);
        source.render();
        assert.equal(source.dispatch('previous'), false);
        assert.equal(source.dispatch('next'), false);
    }
    Object.assign(source.state, { loading:false, visible:true });
    source.render();
    source.root.isConnected = false;
    assert.equal(source.dispatch('next'), false);
    source.root.isConnected = true;
    for (const direction of [null, {}, 'left', 'NEXT']) assert.equal(source.dispatch(direction), false);
    assert.equal(source.dispatch('next', false), false);
    const cancelled = new CustomEvent('fntv-player-episode-shortcut', { detail:'next', cancelable:true });
    cancelled.preventDefault();
    source.document.dispatchEvent(cancelled);
    assert.deepEqual(source.calls, []);
    source.unmount();
});

test('the episode shortcut adaptation preserves the original next button and requires every unique verified fragment', () => {
    const adapter = require('../dest/modules/tvWebPlayerAdapter.js');
    assert.equal(adapter.TV_EPISODE_QUEUE_COMPONENT,
        adapter.ORIGINAL_EPISODE_QUEUE_COMPONENT.replace('return{index:a,isLastMedia:o,currentMedia:c,nextIndex:l', 'return{previousId:a>0?i[a-1]?.guid:void 0,index:a,isLastMedia:o,currentMedia:c,nextIndex:l'));
    const button = 'onClick:()=>{Aa(),a?.pause();let{hls:e}=Bo(a);e&&e.stopLoad(),r(!0),y()}';
    assert.ok(adapter.ORIGINAL_EPISODE_SHORTCUT_COMPONENT.includes(button));
    assert.ok(adapter.TV_EPISODE_SHORTCUT_COMPONENT.includes(button));
    assert.ok(adapter.TV_EPISODE_SHORTCUT_COMPONENT.includes('ref:fntvEpisodeShortcutRoot,"data-fntv-player-episode-shortcuts":"1"'));

    const exports = {};
    const knownDigest = '51a668435ecba3abb272a0f6344612fde18fd2c64dc74e4557e7b45abe14984f';
    const compiled = fs.readFileSync(path.join(__dirname, '../dest/modules/tvWebPlayerAdapter.js'), 'utf8');
    vm.runInNewContext(compiled + '\nexports.fragments=[ORIGINAL_SETTINGS_COMPONENT,ORIGINAL_PLAYER_POPPER_COMPONENT,ORIGINAL_SPEED_DROPDOWN_COMPONENT,exports.ORIGINAL_SKIP_SAVE_COMPONENT,ORIGINAL_SKIP_CONFIG_COMPONENT,exports.ORIGINAL_EPISODE_NUMBER_COMPONENT,exports.ORIGINAL_QUALITY_COMPONENT,exports.ORIGINAL_ADVANCED_QUALITY_COMPONENT,exports.ORIGINAL_DIRECT_QUALITY_COMPONENT,ORIGINAL_SUBTITLE_COMPONENT,exports.ORIGINAL_EPISODE_QUEUE_COMPONENT,exports.ORIGINAL_EPISODE_SHORTCUT_COMPONENT];', {
        exports,
        require: name => {
            assert.equal(name, 'crypto');
            return { createHash: () => ({ update() { return this; }, digest: () => knownDigest }) };
        },
    });
    const original = exports.fragments.join(',');
    const patched = exports.patchTvPlayerModule(original);
    assert.ok(patched.includes(adapter.TV_EPISODE_QUEUE_COMPONENT));
    assert.ok(patched.includes(adapter.TV_EPISODE_SHORTCUT_COMPONENT));
    for (const fragment of [adapter.ORIGINAL_EPISODE_QUEUE_COMPONENT, adapter.ORIGINAL_EPISODE_SHORTCUT_COMPONENT]) {
        assert.equal(exports.patchTvPlayerModule(original.replace(fragment, '')), null);
        assert.equal(exports.patchTvPlayerModule(original + ',' + fragment), null);
    }
    assert.equal(adapter.patchTvPlayerModule(original), null, 'An unknown digest preserves the original script even when component text matches');
});

test('0.9.9 binds both shoulders to the native selection hook across a long season', () => {
    const source = episodeShortcutSource();
    const adapter = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../dest/modules/tvWebPlayerAdapter.js'), 'utf8'), {
        exports: adapter,
        require: () => ({ createHash: () => ({ update() { return this; }, digest: () =>
            '0063665dd9b29ebf96366ee7cc6825a6be7104a92b326d88a4d106b89fc95b85' }) }),
    });
    // Keep the upstream queue return, player bindings and button hook from 0.9.9.
    const original = [
        '_p=({playlist:i})=>{let a=i.findIndex(e=>e.guid===r().id),o=a===i.length-1,s=i[a],l=a+1,u=i[l],d=u?.guid;return{index:a,isLastMedia:o,currentMedia:s,nextIndex:l,nextMedia:u,nextId:d}}',
        'lh=({guid:e,episodeNumber:t,watched:n})=>{let{id:i}=r(),a=i===e,{onClick:o}=ch(e);return o}',
        'Ap=()=>{let{t:e}=i(),{temporarySkipDisabled:t,playInfoConfig:n,setIsInitialLoadingState:r}=Ln(),'
            + '{playlistVisible:p,playlist:h}=op(),{isLastMedia:g,currentMedia:_,nextMedia:v,onNext:y}=_p({playlist:h}),w=false;'
            + 'return{className:`relative flex h-full items-center gap-4`,children:[(0,Q.jsx)(`div`,{}),w&&v]}}',
    ].join(',');
    assert.equal(source.adapter.patchTvPlayerModule(original), null);
    assert.equal(adapter.patchTvPlayerModule(original.replace('ch(e)', 'other(e)')), null);
    assert.equal(adapter.patchTvPlayerModule(original + ',' + original), null);
    const patched = adapter.patchTvPlayerModule(original);
    assert.ok(patched);
    const { state, scope } = source;
    state.playlist = Array.from({ length: 700 }, (_, index) => ({ guid: 'episode-' + (index + 1) }));
    state.guid = 'episode-242';
    const render = vm.runInNewContext(`let _p,lh,Ap,useFntvEpisodeShortcut;${patched};Ap`, {
        ...scope, i: () => ({}), Ln: scope.zn, Q: { jsx: () => null },
        op: () => ({ playlistVisible: true, playlist: state.playlist, loading: state.loading }),
        ch: guid => ({ onClick: () => source.calls.push(guid) }),
    });
    for (const loading of [true, false]) {
        state.loading = loading;
        source.begin();
        render().ref.current = source.root;
        source.commit();
        assert.equal(source.dispatch('previous'), !loading);
        assert.equal(source.dispatch('next'), !loading);
    }
    assert.deepEqual(source.calls, ['episode-241', 'episode-243']);
    source.unmount();
    assert.equal(source.dispatch('next'), false);
});

function mountScrollHook(target, component, event, handler, options) {
    const callbackRef = { current: handler };
    let effect;
    const hook = vm.runInNewContext(`${component};zi`, {
        window: target,
        Ri: callback => { callbackRef.current = callback; return callbackRef; },
        Q: { useEffect: callback => { effect ??= callback; } },
    });
    hook(event, handler, options);
    const cleanup = effect();
    return {
        cleanup,
        update: callback => hook(event, callback, options),
    };
}

test('the original capture-listener leak is reproduced and the adapted hook releases every scrollbar listener', () => {
    const { ORIGINAL_SCROLL_LISTENER_COMPONENT, TV_SCROLL_LISTENER_COMPONENT } = require('../dest/modules/tvWebPlayerAdapter.js');
    const originalTarget = new EventTarget();
    let originalCalls = 0;
    const original = mountScrollHook(originalTarget, ORIGINAL_SCROLL_LISTENER_COMPONENT, 'mousemove', () => originalCalls++, { capture: true });
    original.cleanup();
    originalTarget.dispatchEvent(new Event('mousemove'));
    assert.equal(originalCalls, 1, 'The genuine upstream cleanup fails to remove its capture listener');
    assert.equal(getEventListeners(originalTarget, 'mousemove').length, 1);

    const target = new EventTarget();
    let calls = 0;
    for (let cycle = 0; cycle < 100; cycle++) {
        const first = mountScrollHook(target, TV_SCROLL_LISTENER_COMPONENT, 'mousemove', () => calls++, { capture: true });
        const second = mountScrollHook(target, TV_SCROLL_LISTENER_COMPONENT, 'mousemove', () => calls++, { capture: true });
        const mouseup = mountScrollHook(target, TV_SCROLL_LISTENER_COMPONENT, 'mouseup', () => calls++);
        target.dispatchEvent(new Event('mousemove'));
        target.dispatchEvent(new Event('mouseup'));
        assert.equal(calls, (cycle + 1) * 3);
        first.cleanup();
        second.cleanup();
        mouseup.cleanup();
        assert.equal(getEventListeners(target, 'mousemove').length, 0, 'Both rebuilt scrollbar capture listeners are released');
        assert.equal(getEventListeners(target, 'mouseup').length, 0, 'The original non-capture cleanup remains effective');
        target.dispatchEvent(new Event('mousemove'));
        target.dispatchEvent(new Event('mouseup'));
        assert.equal(calls, (cycle + 1) * 3, 'Unmounted callbacks never run');
    }
});

test('the scrollbar hook preserves capture modes, current callbacks and the disabled-event lifecycle', () => {
    const { TV_SCROLL_LISTENER_COMPONENT } = require('../dest/modules/tvWebPlayerAdapter.js');
    for (const options of [undefined, false, { capture: false }, { capture: true }, { capture: true, passive: true }]) {
        const target = new EventTarget();
        const calls = [];
        const mounted = mountScrollHook(target, TV_SCROLL_LISTENER_COMPONENT, 'mousemove', () => calls.push('initial'), options);
        mounted.update(() => calls.push('current'));
        target.dispatchEvent(new Event('mousemove'));
        assert.deepEqual(calls, ['current'], 'The original memoized callback ref receives the latest handler');
        assert.equal(getEventListeners(target, 'mousemove').length, 1);
        mounted.cleanup();
        assert.equal(getEventListeners(target, 'mousemove').length, 0);
    }
    const target = new EventTarget();
    const disabled = mountScrollHook(target, TV_SCROLL_LISTENER_COMPONENT, undefined, () => assert.fail('A disabled event fired'), { capture: true });
    disabled.cleanup();
    assert.equal(getEventListeners(target, 'undefined').length, 0);
});

test('the third verified module only replaces its unique scrollbar hook and leaves unknown source versions untouched', () => {
    const adapterFile = path.join(__dirname, '../dest/modules/tvWebPlayerAdapter.js');
    const adapter = require(adapterFile);
    assert.deepEqual(adapter.TV_PLAYER_MODULE_FILENAMES, moduleNames);
    assert.equal(adapter.TV_PLAYER_SCROLL_MODULE_FILENAME, scrollFilename);
    const original = adapter.ORIGINAL_SCROLL_LISTENER_COMPONENT;
    const replacement = adapter.TV_SCROLL_LISTENER_COMPONENT;
    assert.equal(replacement, original.replace('window.removeEventListener(e,t)', 'window.removeEventListener(e,t,n)'));
    assert.equal(adapter.patchTvPlayerModule(`/* unknown module version */${original}`), null, 'Matching hook text alone never authorizes an unknown module version');

    const exports = {};
    const context = {
        exports,
        require: request => {
            assert.equal(request, 'crypto');
            return {
                createHash: algorithm => {
                    assert.equal(algorithm, 'sha256');
                    return {
                        update() { return this; },
                        digest: encoding => {
                            assert.equal(encoding, 'hex');
                            return 'b3c19dc9880a8a9c6911d368e2eea89b9692770f299c3a260d291bbdfea0c10e';
                        },
                    };
                },
            };
        },
    };
    vm.runInNewContext(fs.readFileSync(adapterFile, 'utf8'), context, { filename: adapterFile });
    const source = `/* preceding vendor code */${original}/* following vendor code */`;
    assert.equal(exports.patchTvPlayerModule(source), source.replace(original, replacement));
    assert.equal(exports.patchTvPlayerModule('/* missing original hook */'), null);
    assert.equal(exports.patchTvPlayerModule(original + original), null, 'An ambiguous component match preserves the original response');
});

test('TV speed adapter controls the original dropdown without hover or animation timers', () => {
    const { TV_SPEED_DROPDOWN_COMPONENT } = require('../dest/modules/tvWebPlayerAdapter.js');
    const sourceDropdown = {};
    const body = {};
    const mount = {};
    const root = new EventTarget();
    const rootRef = { current: root };
    const refs = [rootRef, { current: null }];
    let refIndex = 0;
    let sharedMountPoint = { current: mount };
    let visible = false;
    let effect;
    const updates = [];
    const component = vm.runInNewContext(`let Jm;${TV_SPEED_DROPDOWN_COMPONENT};Jm`, {
        L: () => ({ sharedMountPoint }),
        z: {
            useState: () => [visible, next => { visible = next; updates.push(next); }],
            useRef: () => refs[refIndex++],
            useLayoutEffect: callback => { effect ??= callback; },
        },
        Q: { jsx: (component, props) => ({ component, props }) },
        He: sourceDropdown,
        m: (...values) => values.filter(Boolean).join(' '),
        document: { body },
    });
    const render = props => {
        refIndex = 0;
        return component(props);
    };
    const children = {};
    const sourceMenu = {};
    const changes = [];
    const props = { children, render: sourceMenu, className: 'source-class', onVisibleChange: next => changes.push(next) };
    const initial = render(props);
    assert.equal(initial.component, 'div');
    assert.equal(initial.props['data-fntv-speed-native-adapter'], '1');
    assert.equal(initial.props.style.display, 'contents');
    const dropdown = initial.props.children;
    assert.equal(dropdown.component, sourceDropdown);
    assert.equal(dropdown.props.children, children);
    assert.equal(dropdown.props.render.props.children, sourceMenu);
    assert.equal(dropdown.props.trigger, 'custom');
    assert.equal(dropdown.props.visible, false);
    assert.equal(dropdown.props.motion, false);
    assert.equal(dropdown.props.clickToHide, false);
    assert.equal(dropdown.props.keepDOM, true);
    assert.equal(dropdown.props.returnFocusOnClose, false);
    assert.equal(dropdown.props.mouseEnterDelay, 0);
    assert.equal(dropdown.props.mouseLeaveDelay, 0);
    assert.equal(dropdown.props.getPopupContainer(), mount);
    const cleanup = effect();
    root.dispatchEvent(new CustomEvent('fntv-speed-visibility', { detail: true }));
    assert.equal(render(props).props.children.props.visible, true);
    root.dispatchEvent(new CustomEvent('fntv-speed-visibility', { detail: 'true' }));
    assert.deepEqual(updates, [true], 'Only a boolean visibility event controls the original dropdown');
    dropdown.props.onVisibleChange(false);
    assert.equal(visible, false);
    assert.deepEqual(changes, [false], 'The original source visibility callback receives its own close');
    sharedMountPoint = null;
    assert.equal(render(props).props.children.props.getPopupContainer(), body);
    cleanup();
    root.dispatchEvent(new CustomEvent('fntv-speed-visibility', { detail: true }));
    assert.equal(visible, false, 'Unmounting removes the visibility listener');
});

test('a fresh player opens its first controlled speed menu promptly and retains source callbacks', { timeout: 30000 }, async () => {
    const env = { ...process.env, FNTV_TV_COLD_SPEED_ONLY: '1' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'FNTV_TV_SKIP_ONLY', 'FNTV_TV_SPEED_ONLY', 'FNTV_TV_SETTINGS_ONLY', 'FNTV_TV_STRESS_ONLY', 'FNTV_TV_STRESS_CASE', 'FNTV_TV_NATIVE_ONLY']) delete env[key];
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/tv-browser-harness.cjs')], {
        env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const timer = setTimeout(() => child.kill(), 28000);
    const code = await new Promise((resolve, reject) => { child.once('exit', resolve); child.once('error', reject); });
    clearTimeout(timer);
    assert.equal(code, 0, output);
    const result = /FNTV_TV_RESULT (.*)/.exec(output);
    assert.ok(result, output);
    const report = JSON.parse(result[1]);
    assert.deepEqual(report.passed, ['the cold speed controlled source opens on first entry and keeps its native callbacks']);
    assert.equal(report.hidden, true);
    assert.equal(report.legacyPlaybackDialogs, 0);
});

test('controlled native player panels retain their complete TV lifecycle in an isolated process', { timeout: 60000 }, async () => {
    const env = { ...process.env, FNTV_TV_NATIVE_ONLY: '1' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'FNTV_TV_SKIP_ONLY', 'FNTV_TV_SPEED_ONLY', 'FNTV_TV_SETTINGS_ONLY', 'FNTV_TV_STRESS_ONLY', 'FNTV_TV_STRESS_CASE', 'FNTV_TV_COLD_SPEED_ONLY']) delete env[key];
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/tv-browser-harness.cjs')], {
        env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const timer = setTimeout(() => child.kill(), 55000);
    let exitCode;
    try {
        exitCode = await new Promise((resolve, reject) => { child.once('exit', resolve); child.once('error', reject); });
    } finally {
        clearTimeout(timer);
    }
    assert.equal(exitCode, 0, output);
    const result = /FNTV_TV_RESULT (.*)/.exec(output);
    assert.ok(result, output);
    const report = JSON.parse(result[1]);
    assert.ok(report.passed.length > 0);
    assert.ok(report.passed.every(name => name.startsWith('the native lifecycle ')));
    assert.equal(report.hidden, true);
    assert.equal(report.legacyPlaybackDialogs, 0);
});

test('TV popper adapter uses the source persistent lifecycle and preserves its original handlers', () => {
    const { TV_PLAYER_POPPER_COMPONENT } = require('../dest/modules/tvWebPlayerAdapter.js');
    const body = {};
    const mount = {};
    const player = {};
    const sourcePopper = {};
    let sharedMountPoint = { current: mount };
    const render = vm.runInNewContext(`let Tf;${TV_PLAYER_POPPER_COMPONENT};Tf`, {
        L: () => ({ player, sharedMountPoint }),
        Q: { jsx: (component, props) => ({ component, props }) },
        ko: sourcePopper,
        document: { body },
    });
    const onVisibleChange = () => {};
    const children = {};
    const popperChildren = {};
    const props = { persistent: false, onVisibleChange, children, popperChildren, hideDelay: 50 };
    const output = render(props);
    assert.equal(output.component, sourcePopper);
    assert.equal(output.props.persistent, true, 'The genuine PlayerPopper cancels outside-hover dismissal in TV mode');
    assert.equal(output.props.player, player);
    assert.equal(output.props.onVisibleChange, onVisibleChange);
    assert.equal(output.props.children, children);
    assert.equal(output.props.popperChildren, popperChildren);
    assert.equal(output.props.hideDelay, 50);
    assert.equal(output.props.getPopupContainer(), mount);
    assert.equal(props.persistent, false, 'The caller props retain their original value');
    sharedMountPoint = null;
    assert.equal(render(props).props.getPopupContainer(), body, 'The original body fallback is retained');
});

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, resolve, reject };
}

async function drain() {
    for (let index = 0; index < 12; index++) await Promise.resolve();
}

function fixture(options = {}) {
    const commands = [];
    const patches = [];
    const logs = [];
    const timers = new Map();
    let clock = 0;
    let timerId = 0;
    const schedule = (callback, milliseconds) => {
        const id = ++timerId;
        timers.set(id, { callback, deadline: clock + milliseconds });
        return id;
    };
    const advance = async milliseconds => {
        clock += milliseconds;
        for (const [id, timer] of [...timers]) {
            if (timer.deadline <= clock) {
                timers.delete(id);
                timer.callback();
            }
        }
        await drain();
    };

    const debuggerApi = new EventEmitter();
    debuggerApi.attached = Boolean(options.attached);
    debuggerApi.attachCalls = 0;
    debuggerApi.detachCalls = 0;
    debuggerApi.isAttached = () => debuggerApi.attached;
    debuggerApi.attach = version => {
        assert.equal(version, '1.3');
        debuggerApi.attachCalls++;
        if (options.attachError) throw new Error('private attach detail');
        debuggerApi.attached = true;
    };
    debuggerApi.detach = () => {
        debuggerApi.detachCalls++;
        debuggerApi.attached = false;
        debuggerApi.emit('detach', {}, 'private detach detail');
    };
    debuggerApi.sendCommand = async (method, parameters, sessionId) => {
        commands.push({ method, parameters, sessionId });
        const handler = options.handlers?.[method];
        if (handler) return handler(parameters);
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
        if (method === 'Fetch.getResponseBody') return { body: 'original-module', base64Encoded: false };
        return {};
    };

    const contents = new EventEmitter();
    contents.debugger = debuggerApi;
    contents.url = options.pageUrl ?? 'http://nas.example/v/video/one';
    contents.destroyed = false;
    contents.getURL = () => contents.url;
    contents.isDestroyed = () => contents.destroyed;
    const window = { webContents: contents, isDestroyed: () => contents.destroyed };
    const exports = {};
    const context = {
        exports, module: { exports }, Buffer, URL,
        setTimeout: schedule, clearTimeout: id => timers.delete(id),
        require: request => {
            if (request === '../../common/mainwin') return { getMainWindow: () => window };
            if (request === '../../../modules/logger') {
                return { info: message => logs.push(message), warn: message => logs.push(message) };
            }
            if (request === '../../../modules/tvWebPlayerAdapter') {
                return {
                    TV_PLAYER_MODULE_FILENAME: filename,
                    TV_PLAYER_MODULE_FILENAMES: moduleNames,
                    patchTvPlayerModule: source => {
                        patches.push(source);
                        return options.patch ? options.patch(source) : 'patched-module';
                    },
                };
            }
            throw new Error('Unexpected import');
        },
    };
    vm.runInNewContext(fs.readFileSync(compiledFile, 'utf8'), context, { filename: compiledFile });
    const pause = (changes = {}, sessionId) => {
        debuggerApi.emit('message', {}, 'Fetch.requestPaused', {
            requestId: 'module-request', frameId: 'main-frame', resourceType: 'Script',
            request: { url: 'http://nas.example/v/assets/' + filename, method: 'GET' },
            responseStatusCode: 200, responseHeaders: [], ...changes,
        }, sessionId);
    };
    const selected = method => commands.filter(command => command.method === method);
    return { api: exports, window, contents, debuggerApi, commands, patches, logs, timers, advance, pause, selected };
}

test('TV module interception preserves its URL and only reconstructs a verified main-frame script response', async () => {
    const state = fixture({
        handlers: {
            'Fetch.getResponseBody': () => ({ body: Buffer.from('original-module').toString('base64'), base64Encoded: true }),
        },
    });
    await state.api.installTvWebPlayerAdapter(state.window);
    await state.api.installTvWebPlayerAdapter(state.window);
    assert.equal(state.debuggerApi.attachCalls, 1);
    const patterns = state.selected('Fetch.enable')[0].parameters.patterns;
    assert.equal(patterns.length, moduleNames.length * 2);
    for (const pattern of patterns) {
        assert.ok(moduleNames.some(name => pattern.urlPattern.endsWith('/' + name + '*')));
        assert.equal(pattern.resourceType, 'Script');
        assert.equal(pattern.requestStage, 'Response');
    }
    state.pause({
        responseHeaders: [
            { name: 'Content-Encoding', value: 'gzip' }, { name: 'Content-Length', value: '12' },
            { name: 'ETag', value: 'old' }, { name: 'Last-Modified', value: 'old' },
            { name: 'Transfer-Encoding', value: 'chunked' }, { name: 'Cache-Control', value: 'max-age=600' },
            { name: 'Content-Type', value: 'application/javascript' }, { name: 'X-Original', value: 'retained' },
        ],
    });
    await drain();
    const fulfilled = state.selected('Fetch.fulfillRequest');
    assert.equal(fulfilled.length, 1);
    const response = fulfilled[0].parameters;
    assert.equal(response.responseCode, 200);
    assert.equal(Buffer.from(response.body, 'base64').toString(), 'patched-module');
    const headers = Object.fromEntries(response.responseHeaders.map(header => [header.name.toLowerCase(), header.value]));
    assert.equal(headers['content-length'], String(Buffer.byteLength('patched-module')));
    assert.equal(headers['cache-control'], 'no-store');
    assert.equal(headers['x-original'], 'retained');
    for (const name of ['content-encoding', 'etag', 'last-modified', 'transfer-encoding']) assert.equal(headers[name], undefined);
    assert.equal(state.selected('Fetch.continueRequest').length, 0);
    assert.equal(state.timers.size, 0);
    state.debuggerApi.detach();
});

test('TV module interception routes all verified player modules through the same owned response lifecycle', async () => {
    const state = fixture({
        handlers: { 'Fetch.getResponseBody': parameters => ({ body: parameters.requestId, base64Encoded: false }) },
        patch: source => `adapted:${source}`,
    });
    await state.api.installTvWebPlayerAdapter(state.window);
    for (const name of moduleNames) {
        state.pause({
            requestId: name,
            request: { url: 'http://nas.example/v/assets/' + name, method: 'GET' },
        });
        await drain();
        const responses = state.selected('Fetch.fulfillRequest').filter(command => command.parameters.requestId === name);
        assert.equal(responses.length, 1);
        assert.equal(Buffer.from(responses[0].parameters.body, 'base64').toString(), `adapted:${name}`);
    }
    assert.deepEqual(state.patches, moduleNames);
    assert.equal(state.selected('Fetch.continueRequest').length, 0);
    assert.equal(state.timers.size, 0);
    state.debuggerApi.detach();
});

test('TV module interception resumes foreign, non-script, failed and subframe responses without reading their bodies', async () => {
    const scenarios = [
        { request: { url: 'http://foreign.example/v/assets/' + filename, method: 'GET' } },
        { request: { url: 'http://nas.example/v/assets/' + filename + '.other', method: 'GET' } },
        { request: { url: 'http://nas.example/v/assets/unknown-scroll-module.js', method: 'GET' } },
        { request: { url: 'http://foreign.example/v/assets/' + scrollFilename, method: 'GET' } },
        { request: { url: 'http://nas.example/v/assets/' + filename, method: 'POST' } },
        { resourceType: 'Media' }, { responseStatusCode: 404 }, { responseErrorReason: 'Failed' },
        { frameId: 'child-frame' }, { frameId: undefined },
    ];
    for (const changes of scenarios) {
        const state = fixture();
        await state.api.installTvWebPlayerAdapter(state.window);
        state.pause(changes);
        await drain();
        assert.equal(state.selected('Fetch.continueRequest').length, 1);
        assert.equal(state.selected('Fetch.getResponseBody').length, 0);
        assert.equal(state.selected('Fetch.fulfillRequest').length, 0);
        state.debuggerApi.detach();
    }
    const state = fixture({ pageUrl: 'about:blank' });
    await state.api.installTvWebPlayerAdapter(state.window);
    state.pause();
    await drain();
    assert.equal(state.selected('Fetch.continueRequest').length, 1);
    assert.equal(state.selected('Fetch.getResponseBody').length, 0);
    state.debuggerApi.detach();
});

test('TV module interception retains unknown versions and recovers from source and fulfillment failures', async () => {
    const cases = [
        { patch: () => null },
        { patch: () => { throw new Error('private patch detail'); } },
        { handlers: { 'Fetch.getResponseBody': () => Promise.reject(new Error('private body detail')) } },
        { handlers: { 'Fetch.fulfillRequest': () => Promise.reject(new Error('private fulfill detail')) } },
    ];
    for (const options of cases) {
        const state = fixture(options);
        await state.api.installTvWebPlayerAdapter(state.window);
        state.pause();
        await drain();
        assert.equal(state.selected('Fetch.continueRequest').length, 1);
        assert.equal(state.timers.size, 0);
        assert.ok(state.logs.every(message => typeof message === 'string' && !/private|nas\.example|original-module/.test(message)));
        state.debuggerApi.detach();
    }
});

test('TV module interception has a bounded pause and never fulfills a body that arrives after continuation', async () => {
    const body = deferred();
    const state = fixture({ handlers: { 'Fetch.getResponseBody': () => body.promise } });
    await state.api.installTvWebPlayerAdapter(state.window);
    state.pause();
    await drain();
    await state.advance(2400);
    assert.equal(state.selected('Fetch.continueRequest').length, 1);
    body.resolve({ body: 'original-module' });
    await drain();
    assert.equal(state.selected('Fetch.fulfillRequest').length, 0);
    assert.equal(state.patches.length, 0);
    assert.equal(state.timers.size, 0);
    state.debuggerApi.detach();
});

test('TV module interception claims fulfillment before a delayed acknowledgement can race its pause deadline', async () => {
    for (const reject of [false, true]) {
        const fulfillment = deferred();
        const state = fixture({ handlers: { 'Fetch.fulfillRequest': () => fulfillment.promise } });
        await state.api.installTvWebPlayerAdapter(state.window);
        state.pause();
        await drain();
        assert.equal(state.selected('Fetch.fulfillRequest').length, 1);
        assert.equal(state.timers.size, 0);
        await state.advance(2400);
        assert.equal(state.selected('Fetch.continueRequest').length, 0);
        if (reject) fulfillment.reject(new Error('private delayed acknowledgement'));
        else fulfillment.resolve({});
        await drain();
        assert.equal(state.selected('Fetch.fulfillRequest').length, 1);
        assert.equal(state.selected('Fetch.continueRequest').length, reject ? 1 : 0);
        assert.equal(state.timers.size, 0);
        state.debuggerApi.detach();
    }
});

test('TV module interception releases paused responses on navigation and rejects a stale in-page result', async () => {
    for (const mainNavigation of [true, false]) {
        const body = deferred();
        const state = fixture({ handlers: { 'Fetch.getResponseBody': () => body.promise } });
        await state.api.installTvWebPlayerAdapter(state.window);
        state.pause();
        await drain();
        state.contents.url = 'http://nas.example/v/video/two';
        state.contents.emit('did-start-navigation', {}, state.contents.url, !mainNavigation, true);
        body.resolve({ body: 'original-module' });
        await drain();
        assert.equal(state.selected('Fetch.continueRequest').length, 1);
        assert.equal(state.selected('Fetch.fulfillRequest').length, 0);
        assert.equal(state.timers.size, 0);
        state.debuggerApi.detach();
    }
});

test('TV module interception clears ownership after detach and leaves another debugger untouched', async () => {
    const state = fixture({ attached: true });
    await state.api.installTvWebPlayerAdapter(state.window);
    assert.equal(state.debuggerApi.attachCalls, 0);
    assert.equal(state.debuggerApi.detachCalls, 0);
    assert.equal(state.commands.length, 0);

    const body = deferred();
    const active = fixture({ handlers: { 'Fetch.getResponseBody': () => body.promise } });
    await active.api.installTvWebPlayerAdapter(active.window);
    active.pause();
    await drain();
    active.debuggerApi.detach();
    body.resolve({ body: 'original-module' });
    await drain();
    assert.equal(active.selected('Fetch.fulfillRequest').length, 0);
    assert.equal(active.timers.size, 0);
    assert.equal(active.debuggerApi.listenerCount('message'), 0);
    assert.equal(active.contents.listenerCount('did-start-navigation'), 0);
});

test('TV module interception setup is bounded even before the first page or when detached while enabling', async () => {
    for (const detach of [false, true]) {
        const enable = deferred();
        const state = fixture({ pageUrl: 'about:blank', handlers: { 'Fetch.enable': () => enable.promise } });
        const install = state.api.installTvWebPlayerAdapter(state.window);
        if (detach) state.debuggerApi.detach();
        await state.advance(2400);
        await install;
        enable.resolve({});
        await drain();
        assert.equal(state.debuggerApi.isAttached(), false);
        assert.equal(state.debuggerApi.listenerCount('message'), 0);
        assert.equal(state.timers.size, 0);
    }
});

test('TV module interception init starts the same owned-window installation and releases a destroyed window', async () => {
    const state = fixture();
    state.api.init();
    await state.api.installTvWebPlayerAdapter(state.window);
    assert.equal(state.debuggerApi.attachCalls, 1);
    state.contents.destroyed = true;
    state.contents.emit('destroyed');
    assert.equal(state.debuggerApi.isAttached(), false);
    assert.equal(state.debuggerApi.listenerCount('message'), 0);
});
