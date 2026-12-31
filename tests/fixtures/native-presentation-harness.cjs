const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const NodeMpv = require('node-mpv-2');

const root = path.resolve(__dirname, '../..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-native-presentation-'));
const temporary = path.join(profile, 'temporary');
fs.mkdirSync(temporary);
process.env.FNTV_GAMEPAD_DATA_DIR = profile;
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setPath('temp', temporary);
app.disableHardwareAcceleration();

const mediaProperty = 'user-data/fntv-gamepad-media';
const windowProperty = 'user-data/fntv-gamepad-window';
const originalSetProperty = NodeMpv.prototype.setProperty;
const passed = [];
const requests = [];
const unexpectedRequests = [];
const lateResponses = [];
const thumbnailFiles = new Set();
const thumbnailDirectories = new Set();
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let metadataAttempts = 0;
let rejectedMetadata = 0;
let retryRequests = 0;
let externalRequest;
let externalPath;
let server;
let externalServer;
let player;
let instance;
let failed = false;

function wave(seconds) {
    const samples = 8000 * seconds;
    const bytes = Buffer.alloc(44 + samples * 2);
    bytes.write('RIFF', 0);
    bytes.writeUInt32LE(bytes.length - 8, 4);
    bytes.write('WAVEfmt ', 8);
    bytes.writeUInt32LE(16, 16);
    bytes.writeUInt16LE(1, 20);
    bytes.writeUInt16LE(1, 22);
    bytes.writeUInt32LE(8000, 24);
    bytes.writeUInt32LE(16000, 28);
    bytes.writeUInt16LE(2, 32);
    bytes.writeUInt16LE(16, 34);
    bytes.write('data', 36);
    bytes.writeUInt32LE(samples * 2, 40);
    return bytes;
}

async function settle(predicate, label, milliseconds = 10000) {
    const deadline = Date.now() + milliseconds;
    while (Date.now() < deadline) {
        if (await predicate()) return;
        await wait(40);
    }
    assert.fail(`Native presentation did not settle for ${label}`);
}

async function metadata() {
    try { return await instance.getProperty(mediaProperty); }
    catch { return null; }
}

async function state() {
    return instance.getProperty('user-data/fntv-gamepad');
}

async function action(name) {
    assert.equal(await player.controlGamepad(name), true);
    await wait(80);
    return state();
}

const watchdog = setTimeout(() => {
    instance?.mpvPlayer?.kill();
    console.error('Native presentation watchdog expired');
    app.exit(2);
}, 50000);

app.whenReady().then(async () => {
    const { ApiService } = require(path.join(root, 'dest/modules/fn_api/api.js'));
    const { setAccessGrant } = require(path.join(root, 'dest/modules/fn_api/accessGrant.js'));
    const { MpvPlayer } = require(path.join(root, 'dest/modules/players/impl/mpv.js'));
    const image = fs.readFileSync(path.join(root, 'resource/login/image/bg-login.webp'));
    const guids = ['native-episode-a', 'native-episode-b', 'native-episode-c', 'native-episode-d'];
    const durations = [180, 240, 300, 360];
    const media = new Map(guids.map((guid, index) => [guid, wave(durations[index])]));
    server = http.createServer((request, response) => {
        const url = new URL(request.url, 'http://127.0.0.1');
        if (url.pathname.startsWith('/media/')) {
            const bytes = media.get(url.pathname.split('/').pop());
            if (!bytes) { response.writeHead(404); response.end(); return; }
            const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
            const start = range ? Number(range[1]) : 0;
            const end = range && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
            const headers = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 };
            if (range) headers['Content-Range'] = `bytes ${start}-${end}/${bytes.length}`;
            response.writeHead(range ? 206 : 200, headers);
            response.end(bytes.subarray(start, end + 1));
        } else if (url.pathname.startsWith('/v/api/v1/sys/img/')) {
            requests.push({ path: url.pathname, width: url.searchParams.get('w'), headers: request.headers });
            if (url.pathname.endsWith('/retry.webp') && ++retryRequests === 1) {
                response.writeHead(503, { 'Content-Type': 'text/plain' });
                response.end('Temporary image failure');
            } else if (url.pathname.endsWith('/late.webp')) {
                const pending = { response, aborted: false };
                lateResponses.push(pending);
                response.on('close', () => { pending.aborted = !response.writableEnded; });
            } else {
                response.writeHead(200, { 'Content-Type': 'image/webp' });
                response.end(image);
            }
        } else if (url.pathname.startsWith('/v/api/v1/stream/list/')) {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ code: 0, msg: '', data: { subtitle_streams: [] } }));
        } else {
            unexpectedRequests.push(url.pathname);
            response.writeHead(404);
            response.end();
        }
    });
    externalServer = http.createServer((request, response) => {
        externalRequest = request.headers;
        externalPath = request.url;
        response.writeHead(200, { 'Content-Type': 'image/webp' });
        response.end(image);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await new Promise(resolve => externalServer.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const externalOrigin = `http://127.0.0.1:${externalServer.address().port}`;
    const token = 'native-presentation-fixture-token';
    setAccessGrant(origin, 'fixture-access=granted');
    const api = new ApiService(origin, token);
    const externalImagePath = '/anonymous.webp?signature=fixture%2Bsignature&size=original';
    assert.deepEqual(await api.getThumbnail(externalOrigin + externalImagePath), image);
    assert.equal(externalPath, externalImagePath);
    assert.equal(externalRequest.authorization, undefined);
    assert.equal(externalRequest.cookie, undefined);
    await assert.rejects(api.getThumbnail('file:///native-presentation-fixture.webp'));
    passed.push('Real image API keeps same-origin authentication and external images anonymous');

    // Inject one failure at the presentation property boundary. The normal
    // class, actual NodeMpv transport, media HTTP and Lua script all stay active.
    NodeMpv.prototype.setProperty = function (property, value) {
        if (property === mediaProperty) {
            metadataAttempts += 1;
            if (rejectedMetadata === 0) {
                rejectedMetadata += 1;
                return Promise.reject(new Error('One presentation IPC failure'));
            }
        }
        return originalSetProperty.call(this, property, value);
    };
    const items = guids.map((itemGuid, index) => ({
        itemGuid, title: index === 2 ? '重逢 Café 🐉' : '', tvTitle: '马大帅', parentTitle: '马大帅Ⅱ',
        seasonNumber: 2, episodeNumber: [1, 16, 30, 77][index], ts: 0, watchedTs: [30, 60, 0, 0][index],
        duration: durations[index], playLink: `${origin}/media/${itemGuid}`,
        posterPath: ['one.webp', 'retry.webp', 'two.webp', 'late.webp'][index],
    }));
    player = new MpvPlayer({
        fnapi: api, onEvent() {}, playerPath: path.join(root, 'third_party/fntv-mpv/mpv.exe'),
        extraArgs: ['--no-config', '--vo=null', '--ao=null', '--audio-display=no', '--idle=yes', '--pause=yes',
            '--osc=no', '--osd-level=0', '--script=' + path.join(root, 'src/modules/gamepad-native/controller.lua')],
    });
    assert.equal(await player.playList(items, 1), true);
    instance = player.mpvInstance;
    assert.ok(instance);
    assert.equal(player.getProcessId(), instance.mpvPlayer.pid);
    await settle(async () => (await instance.getProperty('playlist-count')) === 4
        && (await instance.getProperty('playlist-pos')) === 1, 'normal playlist load');
    await instance.setProperty('pause', true);
    await settle(async () => {
        const published = await metadata();
        return retryRequests >= 1 && published?.items?.find(item => item.itemGuid === guids[2])?.thumbnail;
    }, 'partial thumbnails and metadata IPC recovery');
    assert.equal(rejectedMetadata, 1);
    assert.ok(metadataAttempts > 1);
    let published = await metadata();
    assert.equal(published.items.length, 4);
    assert.equal(published.items.find(item => item.itemGuid === guids[1]).thumbnail, undefined);
    assert.equal(await instance.getProperty('playlist-count'), 4);
    assert.equal(await instance.getProperty('pause'), true);
    passed.push('Normal MpvPlayer entry preserves the real queue after one metadata IPC rejection and one image 503');

    await action('down');
    await action('down');
    await action('down');
    await settle(async () => {
        const published = await metadata();
        const presentation = (await state()).presentation;
        return retryRequests >= 2 && published?.items?.find(item => item.itemGuid === guids[1])?.thumbnail
            && presentation?.thumbnailGuids?.includes(guids[1]);
    }, 'visible failed thumbnail retries through the real API');
    published = await metadata();
    const episode = published.items.find(item => item.itemGuid === guids[1]);
    assert.equal(episode.seriesTitle, '马大帅');
    assert.equal(episode.parentTitle, '马大帅Ⅱ');
    assert.equal(episode.episodeNumber, 16);
    assert.equal(episode.duration, 240);
    assert.equal(episode.progress, 60);
    for (const item of published.items.filter(item => item.thumbnail)) {
        const thumbnail = item.thumbnail;
        assert.deepEqual({ width: thumbnail.width, height: thumbnail.height, stride: thumbnail.stride },
            { width: 368, height: 240, stride: 1472 });
        const bitmap = fs.readFileSync(thumbnail.file);
        assert.equal(bitmap.length, thumbnail.stride * thumbnail.height);
        assert.equal(bitmap[3], 0, 'Rounded thumbnail corner is transparent');
        assert.equal(bitmap[120 * 1472 + 184 * 4 + 3], 255, 'Decoded thumbnail center is opaque');
        thumbnailFiles.add(thumbnail.file);
        thumbnailDirectories.add(path.dirname(thumbnail.file));
    }
    const shown = (await state()).presentation;
    assert.equal(shown.title, '马大帅');
    assert.match(shown.subtitle, /第\s*2\s*季/);
    assert.match(shown.subtitle, /第\s*16\s*集/);
    assert.equal(shown.group, '马大帅 · 马大帅Ⅱ');
    assert.ok(shown.episodeTitles.includes('16.'));
    assert.ok(shown.thumbnailGuids.includes(guids[1]));
    assert.equal(shown.bitmapCount, 0, 'Null VO observes ready files without claiming screen rendering');
    assert.ok((await instance.getProperty(windowProperty)).itemGuids.includes(guids[1]));
    assert.ok(requests.every(request => request.width === '400' && request.headers.authorization === token
        && request.headers.cookie?.includes('fixture-access=granted') && request.headers.cookie.includes('mode=relay')));
    passed.push('Real image decode and Lua presentation expose separate titles, duration, progress and ready GUIDs');

    // Reorder the actual mpv queue so its position differs from the metadata
    // array. The original episode action must still select and display its GUID.
    await instance.command('playlist-move', [0, 3]);
    await action('back');
    await action('down');
    await action('down');
    await action('down');
    const queue = await instance.getProperty('playlist');
    const wanted = queue.findIndex(item => new URL(item.filename).pathname.endsWith('/' + guids[2]));
    assert.notEqual(wanted, 2);
    for (let attempt = 0; (await state()).menu_index !== wanted + 1 && attempt < 8; attempt++) {
        await action((await state()).menu_index < wanted + 1 ? 'right' : 'left');
    }
    assert.equal((await state()).menu_index, wanted + 1);
    await action('confirm');
    await settle(async () => {
        const current = (await state()).presentation;
        return (await instance.getProperty('playlist-pos')) === wanted
            && current?.subtitle?.match(/第\s*30\s*集/);
    }, 'actual queue selection uses metadata GUID');
    assert.equal((await state()).presentation.title, '马大帅');
    assert.equal(await instance.getProperty('media-title'), '马大帅 · 第2季 第30集 · 重逢 Café 🐉');
    assert.equal(await instance.getProperty('playlist-count'), 4);
    passed.push('Real reordered playlist selection resolves presentation by item GUID instead of array position');

    await instance.setProperty('pause', true);
    await instance.setProperty('time-pos', 45);
    await action('right');
    assert.ok((await state()).seek_preview > 45);
    await action('previous');
    await settle(async () => (await instance.getProperty('playlist-pos')) === wanted - 1
        && (await state()).layer === 'video', 'shoulder previous uses the actual reordered queue');
    assert.equal((await state()).seek_preview, -1);
    assert.equal((await state()).menu_index, 1);
    assert.equal((await state()).selected, 1);
    assert.equal(await instance.getProperty('path'), queue[wanted - 1].filename);

    await instance.setProperty('pause', true);
    await instance.setProperty('time-pos', 45);
    await action('previous');
    assert.equal(await instance.getProperty('playlist-pos'), 0);
    assert.ok(Math.abs(await instance.getProperty('time-pos') - 45) < 0.5,
        'Previous at the first episode neither seeks nor wraps');

    for (let destination = 1; destination < queue.length; destination++) {
        await action('down');
        await action('down');
        assert.equal((await state()).visible, true);
        await action('next');
        await settle(async () => (await instance.getProperty('playlist-pos')) === destination
            && (await state()).layer === 'video', 'shoulder next resets the original controls after file load');
        assert.equal(await instance.getProperty('path'), queue[destination].filename);
        assert.equal((await state()).visible, false);
        assert.equal((await state()).menu_index, 1);
        assert.equal((await state()).selected, 1);
    }
    await instance.setProperty('pause', true);
    await instance.setProperty('time-pos', 45);
    await action('next');
    assert.equal(await instance.getProperty('playlist-pos'), queue.length - 1);
    assert.ok(Math.abs(await instance.getProperty('time-pos') - 45) < 0.5,
        'Next at the last episode neither seeks nor wraps');
    assert.equal(await instance.getProperty('playlist-count'), queue.length);
    passed.push('Real mpv shoulder shortcuts follow the reordered queue and keep first and last episode boundaries');

    await settle(() => lateResponses.length > 0, 'late image request');
    const exited = once(instance.mpvPlayer, 'exit');
    player.stop();
    await Promise.race([exited, wait(3000).then(() => { throw new Error('Owned player did not exit'); })]);
    await settle(() => [...thumbnailFiles].every(file => !fs.existsSync(file)), 'thumbnail files removed after child exit');
    await settle(() => [...thumbnailDirectories].every(directory => !fs.existsSync(directory)), 'thumbnail work directories removed after child exit');
    await settle(() => lateResponses.some(request => request.aborted), 'late image cancelled');
    const attemptsAfterExit = metadataAttempts;
    for (const pending of lateResponses) if (!pending.response.destroyed) {
        pending.response.writeHead(200, { 'Content-Type': 'image/webp' });
        pending.response.end(image);
    }
    await wait(150);
    assert.equal(metadataAttempts, attemptsAfterExit, 'Late image work cannot publish into an exited player');
    assert.equal(player.getProcessId(), null);
    assert.deepEqual(unexpectedRequests, []);
    assert.deepEqual(BrowserWindow.getAllWindows(), []);
    passed.push('Owned player exit aborts late image work and removes presentation files');
    console.log('FNTV_NATIVE_PRESENTATION_RESULT ' + JSON.stringify({ passed, normalEntry: true, hidden: true }));
}).catch(error => {
    failed = true;
    console.error(error.stack || error.message || error.errmessage);
}).finally(async () => {
    clearTimeout(watchdog);
    NodeMpv.prototype.setProperty = originalSetProperty;
    player?.stop();
    if (instance?.isRunning()) await Promise.race([instance.quit().catch(() => {}), wait(1000)]);
    instance?.mpvPlayer?.kill();
    server?.closeAllConnections();
    externalServer?.closeAllConnections();
    server?.close();
    externalServer?.close();
    app.exit(failed ? 1 : 0);
});
app.on('will-quit', () => {
    if (path.dirname(profile) === os.tmpdir() && path.basename(profile).startsWith('fntv-native-presentation-')) {
        try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch {}
    }
});
