const test = require('node:test');
const assert = require('node:assert/strict');
const { MpvPlayer } = require('../dest/modules/players/impl/mpv.js');

function player() {
    return new MpvPlayer({ fnapi: {}, onEvent() {} });
}

function playItem(changes = {}) {
    return {
        itemGuid: 'test-item', title: '', tvTitle: '', seasonNumber: 0, episodeNumber: 0,
        ts: 0, duration: 120, playLink: 'https://media.test/video?source=a%2Bb&track=original',
        ...changes,
    };
}

test('player reports its actual spawned process and routes only to the running mpv instance', async () => {
    const current = player();
    assert.equal(current.getProcessId(), null);
    assert.equal(await current.controlGamepad('confirm'), false);
    const calls = [];
    current.mpvInstance = {
        mpvPlayer: { pid: 12345 },
        isRunning: () => true,
        command: async (...args) => { calls.push(args); },
    };
    assert.equal(current.getProcessId(), 12345);
    assert.equal(await current.controlGamepad('back'), true);
    assert.deepEqual(calls, [['script-message', ['fntv-gamepad', 'back']]]);
    current.mpvInstance.isRunning = () => false;
    assert.equal(await current.controlGamepad('confirm'), false);
    assert.equal(calls.length, 1);
});

test('an unnamed episode has a useful full title and a compact actual episode label', () => {
    const current = player();
    const item = playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: 16 });
    assert.equal(current.getTitle(item), '马大帅 · 第2季 第16集');
    assert.equal(current.generateM3U8Playlist([item]), `#EXTM3U\n#EXTINF:120,第16集\n${item.playLink}\n`);
});

test('real Unicode and English episode titles remain visible in full and compact labels', () => {
    const current = player();
    for (const title of ['海风来信', 'The Signal — 风起 🐉']) {
        const item = playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: 16, title });
        assert.equal(current.getTitle(item), `马大帅 · 第2季 第16集 · ${title}`);
        assert.equal(current.generateM3U8Playlist([item]), `#EXTM3U\n#EXTINF:120,第16集 · ${title}\n${item.playLink}\n`);
    }
});

test('playlist labels prefer actual episode numbers and preserve movies and positional fallbacks', () => {
    const current = player();
    const items = [
        playItem({ title: '千与千寻', episodeNumber: 0 }),
        playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: 16 }),
        playItem({ title: 'A New Day', episodeNumber: 42 }),
        playItem({ title: '  \r\n ', episodeNumber: 0 }),
    ];
    const labels = ['千与千寻', '第16集', '第42集 · A New Day', '视频 4'];
    const expected = ['#EXTM3U'];
    items.forEach((item, index) => expected.push(`#EXTINF:120,${labels[index]}`, item.playLink));
    assert.equal(current.generateM3U8Playlist(items), `${expected.join('\n')}\n`);
    assert.equal(current.getTitle(items[0]), '千与千寻');
});

test('duplicate episode names are omitted while explicit episode zero remains identifiable', () => {
    const current = player();
    for (const title of ['马大帅', '第16集']) {
        const item = playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: 16, title });
        assert.equal(current.getTitle(item), '马大帅 · 第2季 第16集');
        assert.equal(current.generateM3U8Playlist([item]), `#EXTM3U\n#EXTINF:120,第16集\n${item.playLink}\n`);
    }
    const special = playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: 0 });
    assert.equal(current.generateM3U8Playlist([special]), `#EXTM3U\n#EXTINF:120,第0集\n${special.playLink}\n`);
});

test('missing episode metadata uses the real title or video fallback without inventing an episode', () => {
    const current = player();
    const items = [
        playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: undefined, title: '番外篇' }),
        playItem({ tvTitle: '马大帅', seasonNumber: 2, episodeNumber: undefined }),
    ];
    assert.equal(current.generateM3U8Playlist(items), [
        '#EXTM3U', '#EXTINF:120,番外篇', items[0].playLink,
        '#EXTINF:120,视频 2', items[1].playLink, '',
    ].join('\n'));
});

test('metadata line breaks cannot add M3U records and original playback links stay intact', () => {
    const current = player();
    const item = playItem({
        tvTitle: '马大帅\r\n特别版', seasonNumber: 2, episodeNumber: 16,
        title: '上部\r\n下部',
    });
    assert.equal(current.getTitle(item), '马大帅 特别版 · 第2季 第16集 · 上部 下部');
    assert.deepEqual(current.generateM3U8Playlist([item]).split('\n'), [
        '#EXTM3U', '#EXTINF:120,第16集 · 上部 下部', item.playLink, '',
    ]);
});
