const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { GamepadInput, parseControllerSnapshot } = require('../dest/main/common/gamepadInput.js');
const { MpvPlayer } = require('../dest/modules/players/impl/mpv.js');

function frame(buttons = 0, changes = {}) {
    return { foregroundPid: 1200, controllers: [{
        index: 0, buttons, leftTrigger: 0, rightTrigger: 0, leftX: 0, leftY: 0,
        ...changes,
    }] };
}

function mainGamepadRouter(t, { windowFocused = false } = {}) {
    const root = path.resolve(__dirname, '..');
    const ownedPlayerPid = process.pid + 1000;
    const playerCommands = [];
    const webActions = [];
    const foregroundUpdates = [];
    const hoverEvents = [];
    const handlers = new Map();
    const player = new MpvPlayer({ fnapi: {}, onEvent() {} });
    player.mpvInstance = {
        mpvPlayer: { pid: ownedPlayerPid },
        isRunning: () => true,
        command: async (...args) => { playerCommands.push(args); },
    };
    const window = {
        isDestroyed: () => false,
        isFocused: () => windowFocused,
        getContentSize: () => [1280, 720],
        webContents: { id: 17, mainFrame: {}, send: (...args) => webActions.push(args),
            sendInputEvent: event => hoverEvents.push({ ...event }) },
    };
    const helper = new EventEmitter();
    helper.stdout = new PassThrough();
    helper.stderr = new PassThrough();
    helper.stdin = { end() {} };
    helper.kill = () => {};
    let stop;
    let now = 0;
    const plugin = {};
    const source = fs.readFileSync(path.join(root, 'dest/main/handlers/plugins/gamepad.js'), 'utf8');
    vm.runInNewContext(source, {
        exports: plugin,
        process: { pid: process.pid, platform: 'win32', execPath: process.execPath },
        Date: { now: () => now },
        setTimeout,
        clearTimeout,
        require(name) {
            if (name === 'electron') return { app: { isPackaged: false, getAppPath: () => root } };
            if (name === 'child_process') return { spawn(filename, args, options) {
                assert.equal(filename, path.join(root, 'third_party/gamepad/fntv-gamepad-input.exe'));
                assert.equal(args.length, 0);
                assert.equal(options.windowsHide, true);
                return helper;
            } };
            if (name === 'fs') return { existsSync: () => true };
            if (name === 'path') return path;
            if (name === '../../common/gamepadInput') return { GamepadInput, parseControllerSnapshot };
            if (name === '../../common/mainwin') return { getMainWindow: () => window };
            if (name === '../core/ipcHandler') return { registerHandler(name, callback) { handlers.set(name, callback); } };
            if (name === '../core/appHook') return { registerAppHook(_hook, callback) { stop = callback; } };
            if (name === './media') return {
                updatePlayerForegroundProcess: pid => foregroundUpdates.push(pid),
                getCurrentPlayerProcessId: () => player.getProcessId(),
                controlCurrentPlayer: action => player.controlGamepad(action),
            };
            if (name === '../../../modules/logger') return { warn() {}, error() {} };
            throw new Error(`Unexpected gamepad dependency ${name}`);
        },
    }, { filename: 'compiled-gamepad-routing.js' });
    plugin.init();
    t.after(() => {
        stop();
        helper.stdout.destroy();
        helper.stderr.destroy();
    });
    return {
        ownedPlayerPid,
        playerCommands,
        webActions,
        foregroundUpdates,
        window,
        handlers,
        hoverEvents,
        send(snapshot, time) {
            now = time;
            // Feed the helper's actual newline-delimited snapshot entry point.
            helper.stdout.write(`${JSON.stringify(snapshot)}\n`);
        },
    };
}

test('original player hover accepts bounded points only from the owned main frame', t => {
    const router = mainGamepadRouter(t);
    const hover = router.handlers.get('gamepad-player-hover');
    const event = { sender: router.window.webContents, senderFrame: router.window.webContents.mainFrame };
    for (const point of [null, {}, {x:NaN,y:10}, {x:10,y:Infinity}, {x:1.5,y:10},
        {x:-1,y:0}, {x:1280,y:10}, {x:10,y:720}, {x:'10',y:10}]) {
        hover(event,point && typeof point === 'object' ? {token:'12345-1',...point} : point);
    }
    hover({...event,sender:{}},{x:300,y:200,token:'12345-1'});
    hover({...event,senderFrame:{}},{x:300,y:200,token:'12345-1'});
    hover(event,{x:300,y:200,token:'invalid-token'});
    assert.deepEqual(router.hoverEvents,[]);
    hover(event,{x:300,y:200,token:'12345-1'});
    assert.deepEqual(router.hoverEvents,[
        {type:'mouseMove',x:0,y:0}, {type:'mouseMove',x:300,y:200},
    ]);
    const finish=router.handlers.get('gamepad-player-hover-end');
    finish({...event,senderFrame:{}},'12345-1');
    finish(event,'12345-0');
    assert.equal(router.hoverEvents.length,2,'Foreign and stale completion cannot park a newer hover');
    finish(event,'12345-1');
    assert.deepEqual(router.hoverEvents.slice(-2),[
        {type:'mouseMove',x:-10,y:-10},{type:'mouseLeave',x:-10,y:-10},
    ],'The native pointer leaves the source controls after popup insertion');
    finish(event,'12345-1');
    assert.equal(router.hoverEvents.length,4,'A completed hover cannot park the pointer again');
});

test('validates native frames and rejects malformed controller values', () => {
    assert.deepEqual(parseControllerSnapshot(frame()), frame());
    for (const invalid of [null, {}, { foregroundPid: -1, controllers: [] }, frame(-1),
        frame(0, { index: 4 }), frame(0, { rightTrigger: 256 }), frame(0, { leftX: NaN }),
        { foregroundPid: 1, controllers: [frame().controllers[0], frame().controllers[0]] }]) {
        assert.equal(parseControllerSnapshot(invalid), null);
    }
});

test('confirm/back use press edges while directions have bounded repeat', () => {
    const input = new GamepadInput();
    assert.deepEqual(input.update(frame(), 'web', 100), []);
    assert.deepEqual(input.update(frame(0x1000), 'web', 110), ['confirm']);
    assert.deepEqual(input.update(frame(0x1000), 'web', 500), []);
    input.update(frame(), 'web', 510);
    assert.deepEqual(input.update(frame(0x2000), 'web', 520), ['back']);
    input.update(frame(), 'web', 530);
    assert.deepEqual(input.update(frame(0x0008), 'web', 540), ['right']);
    assert.deepEqual(input.update(frame(0x0008), 'web', 800), []);
    assert.deepEqual(input.update(frame(0x0008), 'web', 920), ['right']);
    assert.deepEqual(input.update(frame(0x0008), 'web', 921), []);
    assert.deepEqual(input.update(frame(0x0008), 'web', 1030), ['right']);
});

test('foreground transitions and sleep resume never replay held buttons', () => {
    const input = new GamepadInput();
    input.update(frame(), 'web', 100);
    assert.deepEqual(input.update(frame(0x1000), null, 120), []);
    assert.deepEqual(input.update(frame(0x1000), 'web', 140), []);
    assert.deepEqual(input.update(frame(0x1000), 'web', 160), []);
    input.update(frame(), 'web', 180);
    assert.deepEqual(input.update(frame(0x1000), 'web', 200), ['confirm']);
    assert.deepEqual(input.update(frame(0x0008), 'web', 5000), []);
    assert.deepEqual(input.update(frame(0x0008), 'web', 5010), []);
    input.update(frame(), 'web', 5020);
    assert.deepEqual(input.update(frame(0x0008), 'web', 5030), ['right']);
    assert.deepEqual(input.update(frame(0x0008), 'player:20', 5040), ['seek-cancel']);
});

test('disconnect and reconnect suppress a button held during hotplug', () => {
    const input = new GamepadInput();
    input.update(frame(), 'web', 10);
    input.update({ foregroundPid: 1200, controllers: [] }, 'web', 20);
    assert.deepEqual(input.update(frame(0x1000), 'web', 30), []);
    assert.deepEqual(input.update(frame(0x1000), 'web', 40), []);
    input.update(frame(), 'web', 50);
    assert.deepEqual(input.update(frame(0x1000), 'web', 60), ['confirm']);
});

test('stick deadzone, volume modifier and opposing D-pad directions', () => {
    const input = new GamepadInput();
    input.update(frame(), 'web', 10);
    assert.deepEqual(input.update(frame(0, { leftX: 3000, leftY: 2000 }), 'web', 20), []);
    assert.deepEqual(input.update(frame(0, { leftY: 20000 }), 'web', 30), ['up']);
    input.update(frame(), 'web', 40);
    assert.deepEqual(input.update(frame(0x0001, { rightTrigger: 255 }), 'web', 50), ['volume-up']);
    assert.deepEqual(input.update(frame(0x0003), 'web', 60), []);
    assert.deepEqual(input.update(frame(0x000C), 'web', 70), []);
    input.update(frame(), 'web', 80);
    assert.deepEqual(input.update(frame(0, { leftY: -20000 }), 'web', 90), ['down']);
});

test('right stick vertical adjusts volume with deadzone and bounded held repeat', () => {
    const input = new GamepadInput();
    input.update(frame(), 'jellyfin:1200', 10);
    assert.deepEqual(input.update(frame(0, { rightY: 15000 }), 'jellyfin:1200', 20), []);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 30), ['volume-up']);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 409), []);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 410), ['volume-up']);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 519), []);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 520), ['volume-up']);
    assert.deepEqual(input.update(frame(0, { rightY: -32768 }), 'jellyfin:1200', 530), ['volume-down']);
    assert.deepEqual(input.update(frame(0, { rightY: -15000 }), 'jellyfin:1200', 540), []);
});

test('right stick volume is independent from navigation and cancels an opposing legacy volume input', () => {
    const input = new GamepadInput();
    input.update(frame(), 'jellyfin:1200', 10);
    assert.deepEqual(input.update(frame(0, { leftY: -20000, rightY: 20000 }), 'jellyfin:1200', 20), ['down', 'volume-up']);
    input.update(frame(), 'jellyfin:1200', 30);
    assert.deepEqual(input.update(frame(0, { leftY: -20000, rightY: 20000, rightTrigger: 255 }), 'jellyfin:1200', 40), []);
    assert.deepEqual(input.update(frame(0, { leftY: 20000, rightY: 20000, rightTrigger: 255 }), 'jellyfin:1200', 50), ['volume-up']);
});

test('native right stick values validate without breaking older helper frames', () => {
    assert.ok(parseControllerSnapshot(frame()));
    for (const rightY of [-32768, 0, 32767]) assert.ok(parseControllerSnapshot(frame(0, { rightY })));
    for (const rightY of [-32769, 32768, NaN, null, '20000', 0.5]) {
        assert.equal(parseControllerSnapshot(frame(0, { rightY })), null);
    }
});

test('shoulder shortcuts use press edges and held right stick is suppressed across focus or reconnect', () => {
    const input = new GamepadInput();
    input.update(frame(), 'jellyfin:1200', 10);
    assert.deepEqual(input.update(frame(0x0100), 'jellyfin:1200', 20), ['previous']);
    assert.deepEqual(input.update(frame(0x0100), 'jellyfin:1200', 420), []);
    input.update(frame(), 'jellyfin:1200', 430);
    assert.deepEqual(input.update(frame(0x0200), 'jellyfin:1200', 440), ['next']);
    assert.deepEqual(input.update(frame(0x0200), 'jellyfin:1200', 840), []);
    input.update(frame(), 'jellyfin:1200', 850);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), null, 860), []);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 870), []);
    input.update(frame(), 'jellyfin:1200', 880);
    assert.deepEqual(input.update(frame(0, { rightY: 20000 }), 'jellyfin:1200', 890), ['volume-up']);
    input.update({ foregroundPid: 1200, controllers: [] }, 'jellyfin:1200', 900);
    assert.deepEqual(input.update(frame(0, { rightY: -20000 }), 'jellyfin:1200', 910), []);
    input.update(frame(), 'jellyfin:1200', 920);
    assert.deepEqual(input.update(frame(0, { rightY: -20000 }), 'jellyfin:1200', 930), ['volume-down']);
});

test('leaves Guide/Home alone and maps wiliwili-style shortcuts', () => {
    const input = new GamepadInput();
    input.update(frame(), 'web', 1);
    assert.deepEqual(input.update(frame(0x0400), 'web', 2), []);
    assert.deepEqual(input.update(frame(0x8310), 'web', 3), ['search', 'previous', 'next', 'menu']);
});

test('direction release commits only an actual delivered seek press', () => {
    const input = new GamepadInput();
    input.update(frame(0x0008), 'web', 10);
    assert.deepEqual(input.update(frame(), 'web', 20), []);
    assert.deepEqual(input.update(frame(0x0008), 'web', 30), ['right']);
    assert.deepEqual(input.update(frame(0x0004), 'web', 40), ['right-release', 'left']);
    assert.deepEqual(input.update(frame(), 'web', 50), ['left-release']);
    assert.deepEqual(input.update(frame(), 'web', 60), []);
});

test('focus loss, disconnect and sleep cancel a held seek without committing it', () => {
    for (const transition of ['focus', 'disconnect', 'sleep']) {
        const input = new GamepadInput();
        input.update(frame(), 'web', 10);
        input.update(frame(0x0004), 'web', 20);
        const result = transition === 'disconnect'
            ? input.update({ foregroundPid: 1200, controllers: [] }, 'web', 30)
            : input.update(frame(0x0004), transition === 'focus' ? null : 'web', transition === 'sleep' ? 2000 : 30);
        assert.deepEqual(result, ['seek-cancel'], transition);
        assert.deepEqual(input.update(frame(), 'web', 2010), []);
    }
});

test('negative Y helper frames route Down through compiled main input to the owned mpv', t => {
    const router = mainGamepadRouter(t);
    router.send({ ...frame(), foregroundPid: router.ownedPlayerPid }, 10);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: router.ownedPlayerPid }, 20);
    assert.deepEqual(router.playerCommands, [['script-message', ['fntv-gamepad', 'down']]]);
    assert.deepEqual(router.webActions, []);
    assert.deepEqual(router.foregroundUpdates, [router.ownedPlayerPid, router.ownedPlayerPid]);
});

test('negative Y routes only to the focused web window when its process is foreground', t => {
    const router = mainGamepadRouter(t, { windowFocused: true });
    router.send({ ...frame(), foregroundPid: process.pid }, 10);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: process.pid }, 20);
    assert.deepEqual(router.webActions, [['gamepad-action', 'down']]);
    assert.deepEqual(router.playerCommands, []);
});

test('foreign foreground and returning with a held stick never control the owned player', t => {
    const router = mainGamepadRouter(t, { windowFocused: true });
    const foreignPid = router.ownedPlayerPid + 1000;
    router.send({ ...frame(), foregroundPid: router.ownedPlayerPid }, 10);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: foreignPid }, 20);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: router.ownedPlayerPid }, 30);
    assert.deepEqual(router.playerCommands, []);
    assert.deepEqual(router.webActions, []);

    router.send({ ...frame(), foregroundPid: router.ownedPlayerPid }, 40);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: router.ownedPlayerPid }, 50);
    assert.deepEqual(router.playerCommands, [['script-message', ['fntv-gamepad', 'down']]]);
    assert.deepEqual(router.webActions, []);
});

test('an unfocused web window suppresses negative Y even for the application process', t => {
    const router = mainGamepadRouter(t);
    router.send({ ...frame(), foregroundPid: process.pid }, 10);
    router.send({ ...frame(0, { leftY: -20000 }), foregroundPid: process.pid }, 20);
    assert.deepEqual(router.webActions, []);
    assert.deepEqual(router.playerCommands, []);
});
