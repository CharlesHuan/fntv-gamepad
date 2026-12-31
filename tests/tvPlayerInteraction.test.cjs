const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const root = path.resolve(__dirname, '..');
const runtime = path.join(root, 'third_party/fntv-mpv/mpv.exe');
const script = path.join(root, 'src/modules/gamepad-native/controller.lua');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeAudio(filename) {
    const samples = 8000 * 600;
    const audio = Buffer.alloc(44 + samples * 2);
    audio.write('RIFF', 0);
    audio.writeUInt32LE(audio.length - 8, 4);
    audio.write('WAVEfmt ', 8);
    audio.writeUInt32LE(16, 16);
    audio.writeUInt16LE(1, 20);
    audio.writeUInt16LE(1, 22);
    audio.writeUInt32LE(8000, 24);
    audio.writeUInt32LE(16000, 28);
    audio.writeUInt16LE(2, 32);
    audio.writeUInt16LE(16, 34);
    audio.write('data', 36);
    audio.writeUInt32LE(samples * 2, 40);
    fs.writeFileSync(filename, audio);
}

async function connect(pipe) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        try {
            return await new Promise((resolve, reject) => {
                const socket = net.createConnection(pipe);
                socket.once('connect', () => resolve(socket));
                socket.once('error', reject);
            });
        } catch (error) {
            if (error.code !== 'ENOENT' && error.code !== 'ECONNREFUSED') throw error;
            await wait(30);
        }
    }
    throw new Error('Headless mpv IPC did not start');
}

function ipc(socket) {
    let requestId = 0;
    let pending = '';
    const callbacks = new Map();
    socket.setEncoding('utf8');
    socket.on('data', (data) => {
        pending += data;
        let newline;
        while ((newline = pending.indexOf('\n')) >= 0) {
            const response = JSON.parse(pending.slice(0, newline));
            pending = pending.slice(newline + 1);
            const callback = callbacks.get(response.request_id);
            if (callback) {
                callbacks.delete(response.request_id);
                callback(response);
            }
        }
    });
    return async (command) => {
        const id = ++requestId;
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                callbacks.delete(id);
                reject(new Error('Timed out waiting for mpv IPC'));
            }, 4000);
            callbacks.set(id, (response) => {
                clearTimeout(timeout);
                if (response.error !== 'success') reject(new Error(response.error));
                else resolve(response.data);
            });
            socket.write(JSON.stringify({ command, request_id: id }) + '\n');
        });
    };
}

test('native player follows TV controls with the original mpv functions and playlist', {
    skip: process.platform !== 'win32' || !fs.existsSync(runtime),
    timeout: 30000,
}, async (t) => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-tv-player-'));
    const media = path.join(temporary, 'controller.wav');
    const subtitle = path.join(temporary, 'controller.srt');
    writeAudio(media);
    fs.writeFileSync(subtitle, '1\n00:00:00,000 --> 00:01:29,000\nOriginal player regression\n');
    const pipe = '\\\\.\\pipe\\fntv-tv-player-' + process.pid + '-' + Date.now();
    const child = spawn(runtime, [
        '--no-config', '--vo=null', '--ao=null', '--idle=yes', '--pause=yes',
        '--osc=no', '--osd-level=0', '--audio-display=no', '--script=' + script,
        '--input-ipc-server=' + pipe,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let diagnostics = '';
    child.stdout.on('data', data => { diagnostics += data.toString(); });
    child.stderr.on('data', data => { diagnostics += data.toString(); });
    const exited = once(child, 'exit');
    let socket;
    try {
        socket = await connect(pipe);
        const command = ipc(socket);
        const get = name => command(['get_property', name]);
        const set = (name, value) => command(['set_property', name, value]);
        const state = () => get('user-data/fntv-gamepad');
        const action = async name => {
            await command(['script-message', 'fntv-gamepad', name]);
            await wait(35);
            return state();
        };
        const settle = async predicate => {
            for (let attempt = 0; attempt < 80; attempt += 1) {
                if (await predicate()) return;
                await wait(25);
            }
            assert.fail('Player did not reach expected state\n' + diagnostics);
        };
        const selectTab = async key => {
            if ((await state()).visible) await action('back');
            await action('down');
            let current = await action('down');
            while (current.layer === 'content') current = await action('up');
            const labels = { episodes: '选集', sub: '字幕', audio: '音轨', speed: '倍速', settings: '设置' };
            const index = current.tabs.indexOf(labels[key]) + 1;
            assert.ok(index > 0, 'The original function must have a reachable tab');
            while (current.selected !== index) {
                current = await action(current.selected < index ? 'right' : 'left');
            }
            assert.equal(current.tab, key);
            assert.equal(current.layer, 'tabs');
            return current;
        };
        const selectItem = async index => {
            let current = await state();
            if (current.layer === 'tabs') current = await action('down');
            assert.ok(index >= 1 && index <= current.options.length, 'The requested original menu item must exist');
            const [previous, next] = current.menu === '选集' ? ['left', 'right'] : ['up', 'down'];
            while (current.menu_index !== index) {
                current = await action(current.menu_index < index ? next : previous);
            }
            return current;
        };

        await command(['loadfile', media]);
        await settle(async () => {
            try { return (await get('duration')) > 0 && (await state()).layer === 'video'; }
            catch { return false; }
        });
        await set('pause', true);

        await t.test('hidden Up stays hidden and collapsed A toggles playback without opening controls', async () => {
            assert.equal((await state()).visible, false);
            assert.equal((await action('up')).visible, false);
            assert.equal((await action('confirm')).visible, false);
            assert.equal(await get('pause'), false);
            assert.equal((await action('confirm')).visible, false);
            assert.equal(await get('pause'), true);
            await action('toggle-pause');
            assert.equal(await get('pause'), false);
            await action('toggle-pause');
            assert.equal(await get('pause'), true);
        });

        await t.test('one Down shows progress and tabs, the next expands the actual function without changing pause', async () => {
            await set('pause', false);
            const opened = await action('down');
            assert.equal(opened.visible, true);
            assert.equal(opened.layer, 'seekbar');
            assert.equal(opened.menu, '');
            assert.deepEqual(opened.tabs, ['字幕', '音轨', '倍速', '设置']);
            assert.equal(await get('pause'), false);
            await set('pause', true);
            const expanded = await action('down');
            assert.equal(expanded.layer, 'tabs');
            assert.equal(expanded.menu, '字幕');
            assert.equal((await action('confirm')).layer, 'tabs');
            assert.equal((await action('right')).menu, '音轨');
            assert.equal((await action('left')).menu, '字幕');
            assert.equal((await action('down')).layer, 'content');
            assert.equal((await action('up')).layer, 'tabs');
            assert.equal((await action('up')).layer, 'seekbar');
            assert.equal((await action('confirm')).layer, 'seekbar');
            assert.equal(await get('pause'), false);
            await set('pause', true);
            assert.equal((await action('back')).visible, false);
            assert.equal((await state()).exit_armed, false);
            assert.equal((await action('menu')).layer, 'seekbar');
            await action('back');
        });

        await t.test('tabs switch actual content immediately and reopen the remembered content focus', async () => {
            await selectTab('speed');
            await selectItem(4);
            assert.equal((await action('confirm')).layer, 'content');
            assert.equal(await get('speed'), 1.25);
            await action('back');
            assert.equal((await state()).exit_armed, false);
            assert.equal((await action('down')).layer, 'seekbar');
            const restored = await action('down');
            assert.equal(restored.tab, 'speed');
            assert.equal(restored.menu, '播放速度');
            assert.equal(restored.layer, 'content');
            assert.equal(restored.menu_index, 4);
            await action('up'); await action('up'); await action('up');
            assert.equal((await action('up')).layer, 'tabs');
            assert.equal((await action('left')).menu, '音轨');
            const speedAgain = await action('right');
            assert.equal(speedAgain.layer, 'tabs');
            assert.equal(speedAgain.menu_index, 1);
            assert.equal((await action('down')).layer, 'content');
            await action('back');
            await set('speed', 1);
        });

        await t.test('hidden and visible seeking commit only on the matching direction release', async () => {
            await set('time-pos', 20);
            await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - 20) < 0.2);
            const baseline = await get('time-pos');
            const hiddenPreview = await action('right');
            assert.equal(hiddenPreview.visible, false);
            assert.equal(hiddenPreview.layer, 'video');
            assert.ok(Math.abs(hiddenPreview.seek_preview - baseline - 10) < 0.2);
            await action('left-release');
            assert.ok(Math.abs((await get('time-pos')) - baseline) < 0.2);
            const released = await action('right-release');
            assert.equal(released.seeking, '');
            assert.ok(released.seek_preview > baseline);
            await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - baseline - 10) < 0.2);
            assert.equal((await state()).visible, false);
            await wait(300);
            assert.ok((await state()).seek_preview > baseline);
            await settle(async () => (await state()).seek_preview === -1);
            assert.equal((await state()).seek_preview, -1);
            assert.equal(await get('pause'), true);
            await action('down');
            const beforeVisible = await get('time-pos');
            assert.equal((await action('left')).layer, 'seekbar');
            await action('left-release');
            await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - beforeVisible + 10) < 0.2);
            assert.equal((await state()).visible, true);
            assert.equal(await get('pause'), true);
            await action('back');
        });

        await t.test('held seeking keeps the initial 10-second step and accelerates after the TV time boundaries', async () => {
            await set('time-pos', 30);
            await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - 30) < 0.2);
            const baseline = await get('time-pos');
            let current = await action('right');
            assert.ok(Math.abs(current.seek_preview - baseline - 10) < 0.2);
            await wait(2800);
            let previous = current.seek_preview;
            current = await action('right');
            assert.ok(Math.abs(current.seek_preview - previous - 10) < 0.001);
            for (const [delay, step] of [[250, 40], [1000, 60], [1000, 80], [1000, 120]]) {
                await wait(delay);
                previous = current.seek_preview;
                current = await action('right');
                assert.ok(Math.abs(current.seek_preview - previous - step) < 0.001);
            }
            await action('seek-cancel');
            await action('right-release');
            assert.ok(Math.abs((await get('time-pos')) - baseline) < 0.2);
            assert.ok(Math.abs((await action('right')).seek_preview - baseline - 10) < 0.2);
            await action('seek-cancel');
            assert.equal(await get('pause'), true);
        });

        await t.test('Back and continuity cancellation discard previews and preserve paused or playing state', async () => {
            for (const paused of [true, false]) {
                await set('pause', paused);
                const baseline = await get('time-pos');
                await action('right');
                await action('seek-cancel');
                await action('right-release');
                assert.equal((await state()).seek_preview, -1);
                assert.equal((await state()).visible, false);
                assert.equal(await get('pause'), paused);
                assert.ok(Math.abs((await get('time-pos')) - baseline) < 1);
                await action('left');
                assert.equal((await action('back')).exit_armed, true);
                await action('left-release');
                assert.equal((await state()).seek_preview, -1);
                assert.equal((await state()).exit_armed, true);
                assert.equal(await get('pause'), paused);
                await action('down');
                await action('back');
                assert.equal((await state()).exit_armed, false);
            }
            await set('pause', true);
        });

        await t.test('shoulder episode navigation and volume shortcuts preserve playback state', async () => {
            await set('time-pos', 30);
            await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - 30) < 0.2);
            const baseline = await get('time-pos');
            const originalCount = await get('playlist-count');
            const originalPosition = await get('playlist-pos');
            const settleEpisode = position => settle(async () => {
                try {
                    return (await get('playlist-pos')) === position && (await state()).layer === 'video'
                        && (await get('duration')) > 0 && (await get('time-pos')) >= 0 && !(await get('seeking'));
                } catch { return false; }
            });
            const restorePosition = async () => {
                await set('time-pos', baseline);
                await settle(async () => !(await get('seeking')) && Math.abs((await get('time-pos')) - baseline) < 0.2);
            };
            await command(['loadfile', media, 'append']);
            await command(['loadfile', media, 'append']);
            try {
                await set('playlist-pos', 1);
                await settleEpisode(1);
                await action('previous');
                await settleEpisode(0);
                await restorePosition();
                await action('previous');
                assert.equal(await get('playlist-pos'), 0);
                assert.ok(Math.abs((await get('time-pos')) - baseline) < 0.2,
                    'Previous at the first episode neither seeks nor wraps');
                await action('next');
                await settleEpisode(1);
                await action('down');
                await action('down');
                assert.equal((await state()).visible, true);
                await action('next');
                await settleEpisode(2);
                assert.equal((await state()).visible, false, 'File loading resets the expanded controls');
                await restorePosition();
                await action('next');
                assert.equal(await get('playlist-pos'), 2);
                assert.ok(Math.abs((await get('time-pos')) - baseline) < 0.2,
                    'Next at the last episode neither seeks nor wraps');
            } finally {
                await set('playlist-pos', originalPosition);
                await settleEpisode(originalPosition);
                await command(['playlist-remove', originalCount + 1]);
                await command(['playlist-remove', originalCount]);
                assert.equal(await get('playlist-count'), originalCount);
                await restorePosition();
            }
            await set('volume', 50);
            await action('volume-up');
            assert.equal(await get('volume'), 55);
            await action('volume-down');
            assert.equal(await get('volume'), 50);
            assert.equal(await get('pause'), true);
            assert.equal((await state()).visible, false);
        });

        await t.test('the original subtitle, audio, speed, aspect and fullscreen functions remain available', async () => {
            await command(['sub-add', subtitle, 'select', '回归字幕']);
            await selectTab('sub');
            await selectItem(1);
            assert.equal((await action('confirm')).layer, 'content');
            assert.equal(await get('sid'), false);
            await selectItem(2);
            await action('confirm');
            assert.equal(await get('sid'), 1);
            await selectTab('audio');
            await selectItem(1);
            assert.equal((await action('confirm')).layer, 'content');
            assert.equal(await get('aid'), 1);
            await selectTab('settings');
            assert.deepEqual((await state()).options, [
                '字幕', '音轨', '选集', '播放速度', '画面比例', '切换全屏', '退出播放',
            ]);
            await selectItem(4);
            assert.equal((await action('confirm')).menu, '播放速度');
            await selectItem(4);
            await action('confirm');
            assert.equal(await get('speed'), 1.25);
            await selectItem(6);
            await action('confirm');
            assert.equal(await get('speed'), 1.75);
            await selectTab('settings');
            await selectItem(5);
            assert.equal((await action('confirm')).menu, '画面比例');
            await selectItem(2);
            await action('confirm');
            assert.ok(Math.abs((await get('video-aspect-override')) - 16 / 9) < 0.001);
            assert.equal((await action('left')).menu, '播放设置');
            assert.equal((await state()).menu_index, 5);
            await action('confirm');
            await action('back');
            await action('down');
            const settingsAgain = await action('down');
            assert.equal(settingsAgain.menu, '播放设置');
            assert.equal(settingsAgain.menu_index, 5);
            await selectItem(6);
            await set('fullscreen', false);
            await action('confirm');
            assert.equal(await get('fullscreen'), true);
            await action('confirm');
            assert.equal(await get('fullscreen'), false);
            await action('back');
        });

        await t.test('episodes form one horizontal row with direct Up to tabs and every real playlist entry reachable', async () => {
            const playlist = path.join(temporary, 'controller.m3u8');
            const titles = [
                '第41集', '第42集 · 重逢',
                '马大帅 - S2E16: noTitle', '马大帅 - S02E017: 逢凶化吉',
                '  马大帅 - S2E18:   ', '马大帅 - S0E0: noTitle', 'noTitle', '',
                'The S2E3: Documentary', '第16集 · The S2E3: Documentary 日本語 Café 🐉',
                '马大帅 - S2E19: 第19集', '第16集 · The Series - S2E3: Documentary',
                '第13集', '第14集', '第15集', '第16集',
            ];
            fs.writeFileSync(playlist, '#EXTM3U\n' + titles.map(title =>
                `#EXTINF:600,${title}\n${media}\n`).join(''), 'utf8');
            await command(['loadlist', playlist, 'replace']);
            await settle(async () => {
                try {
                    return (await get('playlist-count')) === 16 && (await get('media-title')) === titles[0]
                        && (await state()).tab === 'episodes' && (await state()).layer === 'video';
                } catch { return false; }
            });
            await set('pause', true);
            await selectTab('episodes');
            assert.equal((await state()).options.length, 16);
            assert.deepEqual((await state()).options.map(label => label.replace(/^✓\s*/, '')), [
                '第41集', '第42集 · 重逢', '第16集', '第17集 · 逢凶化吉',
                '第18集', '第6集', '第7集', '第8集', 'The S2E3: Documentary', '第16集 · The S2E3: Documentary 日本語 Café 🐉',
                '第19集', '第16集 · The Series - S2E3: Documentary', '第13集', '第14集', '第15集', '第16集',
            ], 'Compact labels preserve actual episode numbers, names and movies without a duplicate list index');
            assert.equal((await get('playlist'))[2].title, titles[2], 'Legacy presentation does not rewrite the original playlist');
            assert.equal((await action('down')).menu_index, 1);
            assert.equal((await action('left')).menu_index, 1);
            assert.equal((await action('down')).menu_index, 1);
            for (let index = 2; index <= 16; index += 1) {
                const selected = await action('right');
                assert.equal(selected.layer, 'content');
                assert.equal(selected.menu_index, index);
                assert.equal(selected.seek_preview, -1);
                if (index === 5 || index === 9) {
                    assert.equal((await action('up')).layer, 'tabs');
                    const restored = await action('down');
                    assert.equal(restored.layer, 'content');
                    assert.equal(restored.menu_index, index);
                }
            }
            assert.equal((await action('right')).menu_index, 16);
            assert.equal((await action('down')).menu_index, 16);
            assert.equal((await action('up')).layer, 'tabs');
            await action('down');
            await action('confirm');
            await settle(async () => (await get('playlist-pos')) === 15 && (await state()).layer === 'video');
            assert.equal((await state()).seek_preview, -1);
            assert.equal((await state()).tab, 'episodes');
            await set('pause', true);
            await selectTab('episodes');
            assert.equal((await state()).menu_index, 16);
            await action('down');
            assert.equal((await action('left')).menu_index, 15);
            await action('confirm');
            await settle(async () => (await get('playlist-pos')) === 14 && (await state()).layer === 'video');
            await set('pause', true);

            await selectTab('settings');
            await selectItem(3);
            assert.equal((await action('confirm')).menu, '选集');
            await selectItem(8);
            assert.equal((await action('down')).menu_index, 8);
            const settingsTab = await action('up');
            assert.equal(settingsTab.layer, 'tabs');
            assert.equal(settingsTab.tab, 'settings');
            assert.equal((await action('down')).menu_index, 8);
            assert.equal((await action('left')).menu_index, 7);
            await action('confirm');
            await settle(async () => (await get('playlist-pos')) === 6 && (await state()).layer === 'video');
            await set('pause', true);
            await selectTab('episodes');
            await selectItem(1);
            await action('confirm');
            await settle(async () => (await get('playlist-pos')) === 0 && (await state()).layer === 'video');
            await set('pause', true);
        });

        await t.test('presentation metadata follows actual GUIDs, recovers images and clears the visible thumbnail window', async () => {
            const guids = ['episode-41', 'episode-42', 'movie-original'];
            const metadataPlaylist = path.join(temporary, 'metadata.m3u8');
            for (const guid of guids) fs.linkSync(media, path.join(temporary, guid));
            fs.writeFileSync(metadataPlaylist, '#EXTM3U\n' + guids.map((guid, index) =>
                `#EXTINF:600,metadata-${index}\n${path.join(temporary, guid).replace(/\\/g, '/')}\n`).join(''), 'utf8');
            const image = { file: path.join(temporary, 'missing.bgra'), width: 368, height: 240, stride: 1472 };
            const items = [
                { itemGuid: guids[0], seriesTitle: '马大帅', parentTitle: '马大帅Ⅱ', title: '',
                    seasonNumber: 2, episodeNumber: 41, duration: 2651, progress: 120, thumbnail: image },
                { itemGuid: guids[1], seriesTitle: '马大帅', parentTitle: '马大帅Ⅱ', title: '重逢',
                    seasonNumber: 2, episodeNumber: 42, duration: 2521, progress: 0 },
                { itemGuid: guids[2], seriesTitle: '', parentTitle: '', title: 'The S2E3: Documentary',
                    seasonNumber: 0, episodeNumber: 0, duration: 600, progress: 0 },
            ];
            await set('user-data/fntv-gamepad-media', { items });
            await command(['loadlist', metadataPlaylist, 'replace']);
            await settle(async () => {
                try { return (await get('media-title')) === 'metadata-0' && (await state()).layer === 'video'; }
                catch { return false; }
            });
            await set('pause', true);
            await selectTab('episodes');
            let presentation = (await state()).presentation;
            assert.equal(presentation.title, '马大帅');
            assert.equal(presentation.subtitle, '第 2 季  第 41 集');
            assert.equal(presentation.group, '马大帅 · 马大帅Ⅱ');
            assert.deepEqual(presentation.episodeTitles, ['41.', '42. 重逢', 'The S2E3: Documentary']);
            assert.deepEqual(presentation.thumbnailGuids, [], 'A missing image preserves text without claiming a ready bitmap');
            assert.deepEqual((await get('user-data/fntv-gamepad-window')).itemGuids, guids);

            const ready = path.join(temporary, 'ready.bgra');
            fs.writeFileSync(ready, Buffer.alloc(368 * 240 * 4, 255));
            items[0].thumbnail = { ...image, file: ready };
            await set('user-data/fntv-gamepad-media', { items });
            await settle(async () => (await state()).presentation.thumbnailGuids.includes(guids[0]));
            assert.equal((await state()).presentation.bitmapCount, 0, 'The null VO test verifies readiness separately from pixel rendering');
            await action('down');
            await action('right');
            assert.equal((await get('user-data/fntv-gamepad-window')).selectedGuid, guids[1]);
            await action('up');
            assert.equal((await get('user-data/fntv-gamepad-window')).visible, true);
            await action('up');
            assert.equal((await get('user-data/fntv-gamepad-window')).visible, false);
            assert.deepEqual((await get('user-data/fntv-gamepad-window')).itemGuids, []);

            await command(['playlist-move', 0, 2]);
            await selectTab('episodes');
            presentation = (await state()).presentation;
            assert.deepEqual(presentation.episodeTitles, ['42. 重逢', '41.', 'The S2E3: Documentary']);
            assert.equal(presentation.title, '马大帅', 'Header metadata follows the playing GUID after queue reordering');
            assert.deepEqual((await get('user-data/fntv-gamepad-window')).itemGuids, [guids[1], guids[0], guids[2]]);
            await action('back');
            assert.equal((await get('user-data/fntv-gamepad-window')).visible, false);
            assert.deepEqual((await get('user-data/fntv-gamepad-window')).itemGuids, []);
            await set('user-data/fntv-gamepad-media', { items: [] });
            await settle(async () => (await state()).presentation.title !== '马大帅');
            await command(['sub-add', subtitle, 'select', '回归字幕']);
        });

        await t.test('visible Back closes everything, hidden Back requires two presses within two seconds to exit', async () => {
            await selectTab('sub');
            await selectItem(2);
            await set('fullscreen', true);
            const closed = await action('back');
            assert.equal(closed.layer, 'video');
            assert.equal(closed.visible, false);
            assert.equal(closed.exit_armed, false);
            assert.equal(await get('fullscreen'), true);
            assert.equal(await get('pause'), true);
            assert.equal((await action('back')).exit_armed, true);
            await wait(2100);
            assert.equal((await state()).exit_armed, false);
            assert.equal((await action('back')).exit_armed, true);
            assert.equal(child.exitCode, null);
            assert.equal((await action('up')).exit_armed, true);
            await command(['script-message', 'fntv-gamepad', 'back']);
            const [code] = await exited;
            assert.equal(code, 0);
        });
    } finally {
        socket?.destroy();
        if (child.exitCode === null) child.kill();
        await Promise.race([exited, wait(3000)]);
        fs.rmSync(temporary, { recursive: true, force: true });
    }
});
