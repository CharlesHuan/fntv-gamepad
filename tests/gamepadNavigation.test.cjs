const test = require('node:test');
const assert = require('node:assert/strict');
const { findDirectionalItem, isDirection } = require('../dest/preload/gamepad/navigation.js');
const { getPinyinCandidates } = require('../dest/preload/gamepad/pinyin.js');
const { isNavigable } = require('../dest/preload/gamepad/controller.js');

function rect(left, top, width = 100, height = 150) {
    return { left, top, width, height, right: left + width, bottom: top + height };
}

test('controller navigation follows the same row and then the next row', () => {
    const origin = rect(100, 100);
    const candidates = [
        { value: 'same-row', rect: rect(230, 100) },
        { value: 'diagonal', rect: rect(215, 270) },
        { value: 'below', rect: rect(100, 270) },
    ];
    assert.equal(findDirectionalItem(origin, candidates, 'right'), 'same-row');
    assert.equal(findDirectionalItem(origin, candidates, 'down'), 'below');
    assert.equal(findDirectionalItem(origin, candidates, 'left'), null);
});

test('controller navigation skips targets behind the requested direction', () => {
    const origin = rect(200, 100);
    assert.equal(findDirectionalItem(origin, [
        { value: 'left', rect: rect(50, 100) },
        { value: 'right', rect: rect(350, 100) },
    ], 'left'), 'left');
    assert.equal(isDirection('confirm'), false);
    assert.equal(isDirection('up'), true);
});

test('controller navigation can reach a diagonal target when the row ends', () => {
    assert.equal(findDirectionalItem(rect(100, 100), [
        { value: 'next-section', rect: rect(225, 300) },
    ], 'down'), 'next-section');
});

test('offline pinyin covers game and film names without a network service', () => {
    for (const [syllable, character] of [['hei', '黑'], ['shen', '神'], ['hua', '话'], ['wu', '悟'], ['kong', '空'], ['lv', '旅']]) {
        const result = getPinyinCandidates(syllable);
        assert.equal(result.syllable, syllable);
        assert.ok(result.characters.includes(character), `${syllable} contains ${character}`);
    }
    assert.deepEqual(getPinyinCandidates(''), { syllable: '', remaining: '', characters: [] });
});

test('offline pinyin composes multiple syllables one character at a time', () => {
    const joined = getPinyinCandidates('heishen');
    assert.equal(joined.syllable, 'hei');
    assert.equal(joined.remaining, 'shen');
    const split = getPinyinCandidates("xi'an");
    assert.equal(split.syllable, 'xi');
    assert.equal(split.remaining, 'an');
});

test('offline pinyin preserves alternative readings', () => {
    assert.ok(getPinyinCandidates('xing').characters.includes('行'));
    assert.ok(getPinyinCandidates('hang').characters.includes('行'));
    assert.ok(getPinyinCandidates('lv').characters.includes('绿'));
});

test('fixed modal controls on a short document use the root viewport, not the flow height', () => {
    const previousDocument = global.document;
    const previousStyle = global.getComputedStyle;
    function element(bounds, parent = null, overflow = 'visible') {
        return {
            isConnected: true,
            dataset: {},
            parentElement: parent,
            closest: () => null,
            matches: () => false,
            getBoundingClientRect: () => bounds,
            clientWidth: bounds.width,
            clientHeight: bounds.height,
            scrollWidth: bounds.width,
            scrollHeight: bounds.height,
            style: { display: 'block', visibility: 'visible', opacity: '1', overflowX: overflow, overflowY: overflow },
        };
    }
    try {
        const html = element(rect(0, 0, 1384, 163), null, 'hidden');
        html.clientHeight = 835;
        html.scrollHeight = 835;
        const body = element(rect(8, 8, 1368, 147), html);
        const fixedDialog = element(rect(300, 150, 784, 535), body);
        const button = element(rect(341, 191, 120, 65), fixedDialog);
        global.document = { body, documentElement: html };
        global.getComputedStyle = (node) => node.style;
        assert.equal(isNavigable(button), true);

        const clippedContainer = element(rect(10, 10, 200, 100), body, 'hidden');
        const clippedButton = element(rect(20, 130, 120, 40), clippedContainer);
        assert.equal(isNavigable(clippedButton), false);
        clippedContainer.scrollHeight = 500;
        assert.equal(isNavigable(clippedButton), true);
        fixedDialog.style.opacity = '0';
        assert.equal(isNavigable(button), false);
    } finally {
        if (previousDocument === undefined) delete global.document;
        else global.document = previousDocument;
        if (previousStyle === undefined) delete global.getComputedStyle;
        else global.getComputedStyle = previousStyle;
    }
});
