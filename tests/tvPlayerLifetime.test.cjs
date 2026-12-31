const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { TV_SHARED_POPPER_COMPONENT } = require('../dest/modules/tvWebPlayerAdapter.js');

class TestDocument extends EventTarget {
    listeners = new Map();

    addEventListener(type, listener, options) {
        super.addEventListener(type, listener, options);
        let registrations = this.listeners.get(type);
        if (!registrations) this.listeners.set(type, registrations = new Set());
        registrations.add(listener);
    }

    removeEventListener(type, listener, options) {
        super.removeEventListener(type, listener, options);
        this.listeners.get(type)?.delete(listener);
    }

    count(type) {
        if (type) return this.listeners.get(type)?.size || 0;
        return Array.from(this.listeners.values()).reduce((count, listeners) => count + listeners.size, 0);
    }

    emit(type, target, options = {}) {
        const event = new Event(type, { bubbles: true });
        const path = options.path || [target, this];
        Object.defineProperties(event, {
            target: { value: target },
            detail: { value: options.detail },
            composedPath: { value: () => path },
            clientX: { value: options.clientX ?? 10 },
            clientY: { value: options.clientY ?? 10 },
        });
        this.dispatchEvent(event);
    }
}

class TestNode extends EventTarget {
    attributes = new Map();
    parent = null;
    className = '';
    dataset = {};

    contains(target) {
        for (let node = target; node; node = node.parent) {
            if (node === this) return true;
        }
        return false;
    }

    append(node) {
        node.parent = this;
        return node;
    }

    closest(selector) {
        assert.equal(selector, '.plugin-placeholder');
        for (let node = this; node; node = node.parent) {
            if (node.className.split(/\s+/).includes('plugin-placeholder')) return node;
        }
        return null;
    }

    setAttribute(name, value) {
        this.attributes.set(name, value);
    }

    getAttribute(name) {
        return this.attributes.get(name) ?? null;
    }

    removeAttribute(name) {
        this.attributes.delete(name);
    }
}

function createClock() {
    let now = 1000;
    let nextId = 0;
    const timers = new Map();
    return {
        timers,
        now: () => now,
        setTimeout(callback, delay) {
            const id = ++nextId;
            timers.set(id, { callback, deadline: now + delay });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        advance(milliseconds) {
            now += milliseconds;
            for (const [id, timer] of timers) {
                if (timer.deadline <= now) {
                    timers.delete(id);
                    timer.callback();
                }
            }
        },
    };
}

function dependenciesEqual(previous, next) {
    return previous && next && previous.length === next.length
        && previous.every((value, index) => Object.is(value, next[index]));
}

// Execute the exported production component, attaching refs before its layout
// effects. The source portal mounts lazily and keepDOM retains its mounted node.
function createPlayer(initialProps = {}, environment = {}) {
    const document = environment.document || new TestDocument();
    const clock = environment.clock || createClock();
    const slots = [];
    const sourcePopover = {};
    const sourceProvider = {};
    const defaultContainer = {};
    const placeholder = new TestNode();
    placeholder.className = 'plugin-placeholder';
    placeholder.dataset.index = environment.pluginIndex ?? '6';
    const trigger = new TestNode();
    placeholder.append(trigger);
    const content = new TestNode();
    const notifications = [];
    const playerFocus = [];
    let props = {
        player: { focus: options => playerFocus.push(options) },
        onVisibleChange: value => notifications.push(value),
        ...initialProps,
    };
    let cursor = 0;
    let dirty = true;
    let unmounted = false;
    let contentMounted = false;
    let tree;
    let pendingEffects = [];

    function useRef(initial) {
        const index = cursor++;
        if (!slots[index]) slots[index] = { value: { current: initial } };
        return slots[index].value;
    }

    function useState(initial) {
        const index = cursor++;
        if (!slots[index]) {
            const slot = { value: initial };
            slot.set = next => {
                assert.equal(unmounted, false, 'An unmounted player must receive no state updates');
                const value = typeof next === 'function' ? next(slot.value) : next;
                if (!Object.is(value, slot.value)) {
                    slot.value = value;
                    dirty = true;
                }
            };
            slots[index] = slot;
        }
        return [slots[index].value, slots[index].set];
    }

    function useMemo(factory, dependencies) {
        const index = cursor++;
        if (!slots[index] || !dependenciesEqual(slots[index].dependencies, dependencies)) {
            slots[index] = { value: factory(), dependencies };
        }
        return slots[index].value;
    }

    function useEffect(kind, callback, dependencies) {
        const index = cursor++;
        const previous = slots[index];
        if (!previous || !dependenciesEqual(previous.dependencies, dependencies)) {
            const slot = { dependencies, cleanup: previous?.cleanup };
            slots[index] = slot;
            pendingEffects.push({ kind, callback, slot });
        }
    }

    const hooks = {
        useRef, useState, useMemo,
        useLayoutEffect: (callback, dependencies) => useEffect('layout', callback, dependencies),
        useEffect: (callback, dependencies) => useEffect('passive', callback, dependencies),
    };
    const component = vm.runInNewContext(`let PlayerPopper;${TV_SHARED_POPPER_COMPONENT};PlayerPopper`, {
        import_react: hooks,
        import_jsx_runtime: { jsx: (type, elementProps) => ({ type, props: elementProps }) },
        useMemoizedFn(callback) {
            const callbackRef = useRef(callback);
            callbackRef.current = callback;
            return useMemo(() => (...args) => callbackRef.current(...args), []);
        },
        Popover: sourcePopover,
        PlayerPopperStoreProvider: sourceProvider,
        getDefaultPopupContainer: () => defaultContainer,
        cn: (...values) => values.filter(Boolean).join(' '),
        y: value => typeof value === 'number' && Number.isFinite(value),
        Date: { now: clock.now },
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
        document,
        window: { innerWidth: 1920, innerHeight: 1080 },
    });

    function flush() {
        let renders = 0;
        while (dirty) {
            assert.ok(++renders <= 20, 'Visibility settles without a render loop');
            dirty = false;
            cursor = 0;
            pendingEffects = [];
            tree = component(props);
            tree.props.children.props.ref.current = trigger;
            contentMounted = tree.props.visible || (tree.props.keepDOM && contentMounted);
            tree.props.content.props.children.props.ref.current = contentMounted ? content : null;
            for (const kind of ['layout', 'passive']) {
                for (const effect of pendingEffects.filter(entry => entry.kind === kind)) {
                    effect.slot.cleanup?.();
                    effect.slot.cleanup = effect.callback();
                }
            }
        }
    }

    function emit(type, target, options) {
        document.emit(type, target, options);
        flush();
    }

    const fixture = {
        document, clock, trigger, content, notifications, playerFocus,
        sourcePopover, sourceProvider, defaultContainer,
        get tree() { return tree; },
        get visible() { return tree.props.visible; },
        get source() { return tree.props.content.props.children; },
        flush, emit,
        visibility(next, target = trigger) {
            emit('fntv-player-visibility', target, { detail: next });
        },
        advance(milliseconds) {
            clock.advance(milliseconds);
            flush();
        },
        update(nextProps) {
            props = { ...props, ...nextProps };
            dirty = true;
            flush();
        },
        close() {
            tree.props.content.props.close();
            flush();
        },
        unmount() {
            for (const slot of slots) slot.cleanup?.();
            tree.props.children.props.ref.current = null;
            tree.props.content.props.children.props.ref.current = null;
            unmounted = true;
        },
    };
    flush();
    return fixture;
}

test('controlled player preserves source content and uses a persistent animation-free portal', () => {
    const sourceChildren = {};
    const sourceMenu = {};
    const sourceMount = {};
    const player = createPlayer({
        controlled: true, persistent: true,
        children: sourceChildren, popperChildren: sourceMenu,
        getPopupContainer: () => sourceMount, className: 'original-class',
        style: { color: 'white' }, spacing: { y: 12 },
    });
    assert.equal(player.tree.type, player.sourcePopover);
    assert.equal(player.tree.props.content.type, player.sourceProvider);
    assert.equal(player.tree.props.children.props.children, sourceChildren);
    assert.equal(player.source.props.children, sourceMenu);
    assert.equal(player.tree.props.keepDOM, true);
    assert.equal(player.tree.props.motion, false);
    assert.equal(player.tree.props.returnFocusOnClose, false);
    assert.equal(player.tree.props.trigger, 'custom');
    assert.equal(player.tree.props.position, 'top');
    assert.match(player.tree.props.className, /original-class/);
    assert.equal(player.tree.props.style.color, 'white');
    assert.equal(player.tree.props.style['--player-popper-hover-bridge-height'], '28px');
    assert.equal(player.tree.props.getPopupContainer(), sourceMount);
    assert.equal(player.tree.props.children.props['data-fntv-player-native-adapter'], '1');
    assert.equal(player.source.props['data-fntv-player-native-source'], '1');
    assert.deepEqual(player.notifications, [false]);
    assert.equal(player.clock.timers.size, 0);
    player.visibility(true);
    assert.equal(player.tree.props.content.props.getPopupContainer(), player.content);
    assert.equal(player.source.props['data-fntv-player-native-kind'], '6');
    player.update({ getPopupContainer: () => null, spacing: 4 });
    assert.equal(player.tree.props.getPopupContainer(), player.defaultContainer);
    assert.equal(player.tree.props.style['--player-popper-hover-bridge-height'], '20px');
    player.update({ spacing: undefined });
    assert.equal(player.tree.props.style['--player-popper-hover-bridge-height'], '16px');
    player.unmount();
});

test('controlled source kind follows its original plugin identity across persistent child pages', () => {
    for (const pluginIndex of ['3', '4', '5', '6']) {
        const player = createPlayer({ controlled: true }, { pluginIndex });
        player.visibility(true);
        const source = player.source.props.ref.current;
        assert.equal(player.source.props['data-fntv-player-native-kind'], pluginIndex);
        player.update({ popperChildren: { title: 'A different active child page' } });
        assert.equal(player.source.props['data-fntv-player-native-kind'], pluginIndex);
        player.visibility(false);
        player.visibility(true);
        assert.equal(player.source.props.ref.current, source);
        assert.equal(player.source.props['data-fntv-player-native-kind'], pluginIndex);
        player.unmount();
    }
});

test('controlled visibility accepts only boolean events on its exact trigger or mounted source', () => {
    const player = createPlayer({ controlled: true, persistent: true });
    const foreign = new TestNode();
    const descendant = player.trigger.append(new TestNode());
    for (const value of [undefined, null, 'true', 1, {}]) player.visibility(value);
    player.visibility(true, descendant);
    player.visibility(true, foreign);
    assert.equal(player.visible, false);
    player.visibility(true);
    assert.equal(player.visible, true);
    assert.equal(player.playerFocus.length, 1);
    assert.equal(player.playerFocus[0].autoHide, false);
    player.visibility(false, player.content);
    assert.equal(player.visible, false);
    assert.equal(player.source.props.ref.current, player.content, 'The original source node survives hiding');
    player.visibility(true, player.content);
    assert.equal(player.visible, true);
    assert.deepEqual(player.notifications, [false, true, false, true]);
    player.unmount();
});

test('shared document visibility routes to one source and cleans stale route listeners on unmount', () => {
    const document = new TestDocument();
    const clock = createClock();
    const first = createPlayer({ controlled: true }, { document, clock });
    const second = createPlayer({ controlled: true }, { document, clock });
    assert.equal(document.count('fntv-player-visibility'), 2);
    first.visibility(true);
    second.flush();
    assert.equal(first.visible, true);
    assert.equal(second.visible, false);
    second.visibility(true);
    first.flush();
    assert.equal(first.visible, true);
    assert.equal(second.visible, true);
    const staleTrigger = first.trigger;
    first.unmount();
    assert.equal(document.count('fntv-player-visibility'), 1);
    second.visibility(false, staleTrigger);
    assert.equal(second.visible, true);
    second.visibility(false);
    assert.equal(second.visible, false);
    second.unmount();
    assert.equal(document.count(), 0);
});

test('native reopen clears outgoing state while business close and source notifications remain live', () => {
    const player = createPlayer({ controlled: true, persistent: true });
    player.visibility(true);
    const originalSource = player.source.props.ref.current;
    player.content.setAttribute('data-fntv-player-outgoing', '1');
    player.visibility(false);
    assert.equal(player.visible, false);
    player.visibility(true);
    assert.equal(player.content.getAttribute('data-fntv-player-outgoing'), null);
    assert.equal(player.source.props.ref.current, originalSource);
    player.tree.props.onVisibleChange(true);
    assert.deepEqual(player.notifications, [false, true, false, true], 'Native duplicate notifications are suppressed');
    player.close();
    assert.equal(player.visible, false, 'The original business provider close still closes the panel');
    player.tree.props.onVisibleChange(false);
    assert.deepEqual(player.notifications, [false, true, false, true, false]);
    const updatedNotifications = [];
    player.update({ onVisibleChange: value => updatedNotifications.push(value) });
    player.visibility(true);
    player.close();
    assert.deepEqual(updatedNotifications, [true, false], 'Stable listeners use the latest source callback');
    assert.equal(player.clock.timers.size, 0);
    player.unmount();
});

test('quality and settings audio confirmations retain the native panel while explicit dismissal still closes it', () => {
    for (const pluginIndex of ['3', '5']) {
        const player = createPlayer({ controlled: true, persistent: true }, { pluginIndex });
        player.visibility(true);
        const originalSource = player.source.props.ref.current;
        player.close();
        assert.equal(player.visible, true, 'The original confirmation keeps its TV panel expanded');
        assert.equal(player.source.props.ref.current, originalSource);
        assert.deepEqual(player.notifications, [false, true], 'A retained business close never emits a false visibility change');
        player.visibility(false);
        assert.equal(player.visible, false, 'An explicit native dismissal still closes the panel');
        player.visibility(true);
        player.emit('click', new TestNode());
        assert.equal(player.visible, false, 'Native click-away remains an explicit close');
        player.unmount();

        const legacy = createPlayer({}, { pluginIndex });
        legacy.emit('mouseover', legacy.trigger);
        legacy.close();
        assert.equal(legacy.visible, false, 'Unknown source versions retain their original confirmation close');
        legacy.unmount();
    }
    for (const pluginIndex of ['4', '6']) {
        const player = createPlayer({ controlled: true }, { pluginIndex });
        player.visibility(true);
        player.close();
        assert.equal(player.visible, false, 'Subtitle dialog handoffs and episode changes retain their source close');
        player.unmount();
    }
});

test('controlled menus ignore hover timers and window edges while preserving persistent click-away', () => {
    const player = createPlayer({ controlled: true, persistent: true });
    const foreign = new TestNode();
    player.emit('mouseover', player.trigger);
    assert.equal(player.visible, false);
    player.visibility(true);
    player.emit('mouseover', foreign);
    player.emit('mouseleave', foreign, { clientX: 0, clientY: 0 });
    player.advance(1000);
    assert.equal(player.visible, true);
    assert.equal(player.clock.timers.size, 0);
    const clickedChild = player.content.append(new TestNode());
    clickedChild.parent = null;
    player.emit('click', clickedChild, { path: [clickedChild, player.content, player.document] });
    assert.equal(player.visible, true, 'A native row removed during its click retains its composed-path ownership');
    player.emit('click', foreign);
    assert.equal(player.visible, false);
    player.unmount();
    assert.equal(player.document.count(), 0);
});

test('unknown modules retain the original hover lifecycle and timed close behavior', () => {
    const player = createPlayer();
    const foreign = new TestNode();
    assert.equal(player.tree.props.keepDOM, false);
    assert.equal(player.tree.props.motion, undefined);
    assert.equal(player.tree.props.returnFocusOnClose, undefined);
    assert.equal(player.tree.props.children.props['data-fntv-player-native-adapter'], undefined);
    assert.equal(player.source.props['data-fntv-player-native-source'], undefined);
    assert.equal(player.source.props['data-fntv-player-native-kind'], undefined);
    assert.equal(player.document.count('fntv-player-visibility'), 0);
    assert.deepEqual(player.notifications, []);
    player.visibility(true);
    assert.equal(player.visible, false);
    player.emit('mouseover', player.trigger);
    assert.equal(player.visible, true);
    player.tree.props.onVisibleChange(true);
    assert.deepEqual(player.notifications, [true]);
    player.emit('mouseover', foreign);
    assert.equal(player.clock.timers.size, 1);
    player.advance(49);
    assert.equal(player.visible, true);
    player.emit('mouseover', player.content);
    assert.equal(player.clock.timers.size, 0, 'Re-entering source content cancels the old close timer');
    player.emit('mouseover', foreign);
    player.advance(50);
    assert.equal(player.visible, false);
    assert.equal(player.source.props.ref.current, null, 'Legacy portal mounting remains unchanged');
    player.emit('mouseover', player.trigger);
    assert.equal(player.visible, true);
    player.close();
    player.emit('mouseover', player.trigger);
    assert.equal(player.visible, false, 'A source business close suppresses immediate hover reopening');
    player.advance(100);
    player.emit('mouseover', player.trigger);
    assert.equal(player.visible, true);
    player.unmount();
});

test('legacy persistent menus keep inside clicks and close on outside clicks or window leave', () => {
    const player = createPlayer({ persistent: true });
    const foreign = new TestNode();
    player.emit('mouseover', player.trigger);
    player.emit('mouseover', foreign);
    player.advance(100);
    assert.equal(player.visible, true);
    assert.equal(player.clock.timers.size, 0);
    player.emit('click', player.content.append(new TestNode()));
    assert.equal(player.visible, true);
    player.emit('mouseleave', foreign, { clientX: 50, clientY: 50 });
    assert.equal(player.visible, true);
    player.emit('mouseleave', foreign, { clientX: 1920, clientY: 50 });
    assert.equal(player.visible, false);
    player.advance(100);
    player.emit('mouseover', player.trigger);
    player.emit('click', foreign);
    assert.equal(player.visible, false);
    player.unmount();
    assert.equal(player.document.count(), 0);
});

test('unmount cancels pending hide work and releases every document listener', () => {
    for (const persistent of [false, true]) {
        const player = createPlayer({ persistent });
        player.emit('mouseover', player.trigger);
        if (!persistent) {
            player.emit('mouseover', new TestNode());
            assert.equal(player.clock.timers.size, 1);
        }
        player.unmount();
        assert.equal(player.document.count(), 0);
        assert.equal(player.clock.timers.size, 0);
        player.clock.advance(1000);
        player.document.emit('mouseover', player.trigger);
        player.document.emit('click', new TestNode());
        player.document.emit('mouseleave', new TestNode(), { clientX: 0 });
    }
});
