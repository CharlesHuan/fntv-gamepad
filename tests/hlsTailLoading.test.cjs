const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const adapter = require('../dest/modules/tvWebPlayerAdapter.js');
const originalSource = require('./fixtures/original-hls-fragment-selection.cjs');

function loadSelector(source) {
    return vm.runInNewContext(source, {
        FragmentState: { OK: 'OK', PARTIAL: 'PARTIAL', APPENDING: 'APPENDING', NOT_LOADED: 'NOT_LOADED' },
        PlaylistLevelType: { MAIN: 'main' },
    });
}

assert.equal(originalSource.split(adapter.ORIGINAL_HLS_FRAGMENT_SELECTION).length, 2);
const original = loadSelector(originalSource);
const patched = loadSelector(originalSource.replace(adapter.ORIGINAL_HLS_FRAGMENT_SELECTION, adapter.TV_HLS_FRAGMENT_SELECTION));

function tailState(change = () => {}) {
    // Generalized timing shape of the observed stall: common A/V buffer ends
    // inside fragment 3, fragment 4 is an appended video-only tail, and 5..7
    // have not loaded. No media URLs, user identifiers or payloads are needed.
    const durations = [3.2, 4.522666667, 1.877333333, 3.123333333, 0.2145, 4, 4, 1.008];
    let start = 0;
    const fragments = durations.map((duration, sn) => {
        const fragment = { sn, cc: 0, level: 0, type: 'main', start, duration, end: start + duration };
        start += duration;
        return fragment;
    });
    fragments[3].deltaPTS = 0.038333333;
    const states = new Map([[3, 'OK'], [4, 'OK']]);
    const details = { fragments, startSN: 0, endSN: 7, fragmentEnd: start, live: false };
    const controller = {
        config: { maxFragLookUpTolerance: 0.25 },
        fragPrevious: null,
        loadingParts: false,
        bitrateTest: false,
        playlistType: 'main',
        lastCurrentTime: 12.266316333,
        startFragRequested: true,
        media: { paused: false, seeking: false },
        fragmentTracker: { getState: fragment => states.get(fragment.sn) ?? 'NOT_LOADED' },
    };
    const input = { controller, details, fragments, states, position: 12.330644333 };
    change(input);
    return input;
}

function select(selector, input) {
    return selector.call(input.controller, input.position, input.details.fragmentEnd, input.details);
}

test('the original timestamp lookup stalls indefinitely; the fix returns each remaining fragment to the native loader', () => {
    const oldInput = tailState();
    for (let tick = 0; tick < 5; tick++) assert.equal(select(original, oldInput), null);

    const input = tailState();
    const unchangedPosition = input.position;
    for (const sn of [5, 6, 7]) {
        const next = select(patched, input);
        assert.equal(next, input.fragments[sn], 'Return the original fragment object for the existing loader');
        input.states.set(sn, 'OK'); // Model the native loader completing this fragment.
    }
    assert.equal(select(patched, input), null, 'No synthetic work remains after all fragments are appended');
    assert.equal(input.position, unchangedPosition, 'Loading can advance while the common buffer end remains fixed');
    assert.equal(input.controller.lastCurrentTime, 12.266316333);
});

const cases = [
    ['ordinary next fragment', x => x.states.set(4, 'NOT_LOADED'), 4, 4],
    ['immediate partial fragment', x => x.states.set(4, 'PARTIAL'), 4, 4],
    ['immediate appending fragment', x => x.states.set(4, 'APPENDING'), 4, 4],
    ['selected partial fragment', x => x.states.set(3, 'PARTIAL'), 3, 3],
    ['selected unloaded fragment', x => x.states.set(3, 'NOT_LOADED'), 3, 3],
    ['selected appending fragment', x => x.states.set(3, 'APPENDING'), 3, 3],
    ['pending partial after cached successors', x => x.states.set(5, 'PARTIAL'), null, 5],
    ['pending appending after cached successors', x => x.states.set(5, 'APPENDING'), null, 5],
    ['two cached successors', x => x.states.set(5, 'OK'), null, 6],
    ['last pending fragment', x => [5, 6].forEach(sn => x.states.set(sn, 'OK')), null, 7],
    ['all remaining fragments cached', x => [5, 6, 7].forEach(sn => x.states.set(sn, 'OK')), null, null],
    ['live playlist', x => { x.details.live = true; }, null, null],
    ['unknown playlist mode', x => { delete x.details.live; }, null, null],
    ['LL-HLS parts', x => { x.details.partList = [{}]; }, null, null],
    ['loading parts', x => { x.controller.loadingParts = true; }, null, null],
    ['live part loading with a fragment hint', x => {
        x.details.live = true;
        x.controller.loadingParts = true;
        x.details.fragmentHint = { ...x.fragments[7], sn: 8 };
        x.details.partList = [{ fragment: x.fragments[3] }, { fragment: x.details.fragmentHint }];
    }, 3, 3],
    ['seeking', x => { x.controller.media.seeking = true; }, null, null],
    ['audio playlist', x => { x.controller.playlistType = 'audio'; }, null, null],
    ['subtitle playlist', x => { x.controller.playlistType = 'subtitle'; }, null, null],
    ['selected gap', x => { x.fragments[3].gap = true; }, null, null],
    ['selected partial gap', x => { x.fragments[3].gap = true; x.states.set(3, 'PARTIAL'); }, null, null],
    ['empty parts list on VOD', x => { x.details.partList = []; }, null, 5],
    ['first fragment', x => { x.position = 0; }, 0, 0],
    ['last fragment at end', x => { x.position = x.details.fragmentEnd; }, 7, 7],
    ['cached last fragment at end', x => { x.position = x.details.fragmentEnd; x.states.set(7, 'OK'); }, null, null],
    ['cached successor at endSN', x => { x.details.endSN = 4; }, null, null],
    ['pending successor at endSN', x => { x.details.endSN = 5; }, null, 5],
];

for (const index of [4, 5]) {
    for (const [name, field, value] of [['level change', 'level', 1], ['discontinuity', 'cc', 1], ['type change', 'type', 'audio'], ['gap', 'gap', true]]) {
        cases.push([`${name} at successor ${index}`, x => { x.fragments[index][field] = value; }, null, null]);
    }
    cases.push([`noncontiguous SN at successor ${index}`, x => {
        const state = x.states.get(index);
        x.fragments[index].sn = 20;
        if (state) x.states.set(20, state);
    }, null, null]);
}

for (const [name, change, expectedOriginal, expectedPatched] of cases) {
    test(`fragment selection boundary: ${name}`, () => {
        const input = tailState(change);
        assert.equal(select(original, input)?.sn ?? null, expectedOriginal, 'Unmodified upstream behavior');
        assert.equal(select(patched, input)?.sn ?? null, expectedPatched, 'Scoped fallback behavior');
    });
}

test('shared-module patch requires its exact hash and both unique anchors before changing anything', () => {
    const exports = {};
    const compiled = fs.readFileSync(path.join(__dirname, '../dest/modules/tvWebPlayerAdapter.js'), 'utf8');
    // Supply the pinned digest only to isolate independent anchor protection.
    // The real adapter below still hashes the fixture and rejects it.
    vm.runInNewContext(compiled + '\nexports.originalPopper = ORIGINAL_SHARED_POPPER_COMPONENT;', {
        exports,
        require: name => {
            assert.equal(name, 'crypto');
            return { createHash: () => ({ update() { return this; }, digest: () => '7d0bbd592c13785010d305084d9bc2ec0eb3c4b15919f4863dcd80b8146d44ee' }) };
        },
    });
    const sharedSource = `${exports.originalPopper};\n${originalSource}`;
    const output = exports.patchTvPlayerModule(sharedSource);
    assert.equal(output, sharedSource.replace(exports.originalPopper, adapter.TV_SHARED_POPPER_COMPONENT)
        .replace(adapter.ORIGINAL_HLS_FRAGMENT_SELECTION, adapter.TV_HLS_FRAGMENT_SELECTION));
    const selector = loadSelector(output.slice(output.indexOf('const BinarySearch=')));
    const input = tailState();
    assert.equal(select(selector, input), input.fragments[5], 'The production patch emits the working selector');
    for (const anchor of [exports.originalPopper, adapter.ORIGINAL_HLS_FRAGMENT_SELECTION]) {
        assert.equal(exports.patchTvPlayerModule(sharedSource.replace(anchor, '')), null, 'Missing anchor');
        assert.equal(exports.patchTvPlayerModule(sharedSource + '\n' + anchor), null, 'Duplicate anchor');
    }
    assert.equal(adapter.patchTvPlayerModule(sharedSource), null, 'Matching fragments cannot bypass the module digest');
});
