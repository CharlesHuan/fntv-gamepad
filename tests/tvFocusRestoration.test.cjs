const test = require('node:test');
const assert = require('node:assert/strict');
const { GamepadController } = require('../dest/preload/gamepad/controller.js');

test('route restoration reveals a virtualized item before choosing its saved focus', () => {
    const previousDocument = global.document;
    const originalElement = {};
    const target = {
        tagName: 'A', id: '',
        closest: () => null,
        querySelector: () => null,
        getAttribute: name => name === 'href' ? '/v/tv/episode/selected' : null,
    };
    const scroller = {
        className: 'episode-scrollbar', scrollLeft: 0, scrollTop: 0,
        scrollTo(position) { this.scrollLeft = position.left; this.scrollTop = position.top; },
    };
    let rendered = false;
    let focused = null;
    let refreshes = 0;
    const controller = {
        pendingFocus: {
            element: originalElement,
            signature: 'A||/v/tv/episode/selected|',
            scrollPositions: [{
                element: { isConnected: false }, selector: '#season-episodes',
                className: scroller.className, left: 3484, top: 0,
            }],
        },
        candidates: () => rendered ? [target] : [],
        setFocus: element => { focused = element; },
        scheduleRefresh: () => { refreshes += 1; },
    };
    try {
        global.document = { querySelector: selector => selector === '#season-episodes' ? scroller : null };
        assert.equal(GamepadController.prototype.ensureFocus.call(controller), null);
        assert.equal(scroller.scrollLeft, 3484);
        assert.equal(refreshes, 1);
        assert.equal(focused, null);
        assert.ok(controller.pendingFocus);

        rendered = true;
        assert.equal(GamepadController.prototype.ensureFocus.call(controller), target);
        assert.equal(focused, target);
        assert.equal(controller.pendingFocus, null);
    } finally {
        if (previousDocument === undefined) delete global.document;
        else global.document = previousDocument;
    }
});

test('the next deliberate controller input cancels an unfinished route restoration', () => {
    const previousDocument = global.document;
    let moved = false;
    const controller = {
        disposed: false,
        lastInput: null,
        pendingFocus: {},
        refreshScope: () => {},
        checkRoute: () => {},
        ensureFocus: () => null,
        video: () => null,
        webPlayer: { refresh() {}, handleAction() { return false; } },
        updateHints: () => {},
        move() { moved = true; assert.equal(this.pendingFocus, null); },
    };
    try {
        global.document = { documentElement: { dataset: {} } };
        GamepadController.prototype.handleAction.call(controller, 'right');
        assert.equal(moved, true);
        assert.equal(controller.pendingFocus, null);
    } finally {
        if (previousDocument === undefined) delete global.document;
        else global.document = previousDocument;
    }
});
