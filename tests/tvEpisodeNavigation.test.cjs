const assert = require('node:assert/strict');
const path = require('node:path');

if (!process.versions.electron) {
    const test = require('node:test');
    const { spawn } = require('node:child_process');

    test('episode navigation preserves the original play and detail handlers', { timeout: 15000 }, async () => {
        const environment = { ...process.env };
        delete environment.ELECTRON_RUN_AS_NODE;
        const child = spawn(require('electron'), [__filename], {
            env: environment,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        child.stdout.on('data', data => { output += data; });
        child.stderr.on('data', data => { output += data; });
        const timeout = setTimeout(() => child.kill(), 12000);
        const exitCode = await new Promise((resolve, reject) => {
            child.once('exit', resolve);
            child.once('error', reject);
        });
        clearTimeout(timeout);
        assert.equal(exitCode, 0, output);
        assert.match(output, /FNTV_EPISODE_NAVIGATION_OK/);
    });
} else {
    const { app, BrowserWindow, ipcMain } = require('electron');
    const fs = require('node:fs');
    const http = require('node:http');
    const os = require('node:os');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-episode-navigation-'));
    const episodeGuid = '1234567890abcdef1234567890abcdef';
    const modulePath = path.join(__dirname, '../dest/preload/gamepad/tvNavigation.js');
    const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    const playRequests = [];
    let mpvEnabled = true;
    let server;
    let window;

    app.setPath('userData', profile);
    app.disableHardwareAcceleration();
    ipcMain.on('get-play-button-config', event => {
        event.reply('play-button-config-info', { hideOriginalPlayButton: mpvEnabled });
    });
    ipcMain.on('play-movie', (_event, payload) => playRequests.push(payload));

    app.whenReady().then(async () => {
        // The two episode regions and numeric cell reproduce the served season
        // component shapes. Their click listeners stand in for its own handlers.
        const html = `<!doctype html><html><body>
          <div id="season-card" class="card-root"><a href="/v/tv/season/season-two">第二季</a></div>
          <div id="episode-card" data-id="details" class="relative flex max-h-[260px] w-[260px] shrink-0 flex-col cursor-pointer">
            <div id="episode-poster" class="relative mb-3 flex h-[146px] w-full shrink-0 overflow-hidden">
              <a href="/v/tv/episode/${episodeGuid}"><div id="episode-play" data-id="play" class="play-mask__btn--play"></div></a>
            </div>
            <a id="episode-details" class="flex w-full flex-col justify-start" href="/v/tv/episode/${episodeGuid}">
              <p>第2集 原始标题</p><p>原始逐集简介</p><p>45分钟</p>
            </a>
          </div>
          <button id="episode-number"><span class="semi-button-content"><a id="number-details" href="/v/tv/episode/${episodeGuid}">2</a></span></button>
          <script>
            window.clicked = [];
            document.addEventListener('click', event => {
              event.preventDefault();
              const handler = event.target.closest('#episode-play, #episode-details, #number-details, #season-card > a');
              if (handler) window.clicked.push(handler.id || 'season-details');
            });
          </script>
        </body></html>`;
        server = http.createServer((_request, response) => {
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            response.end(html);
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

        try {
            window = new BrowserWindow({
                show: false,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                    sandbox: false,
                    offscreen: true,
                    backgroundThrottling: false,
                },
            });
            window.on('show', () => { throw new Error('Episode regression window became visible'); });
            await window.loadURL(`http://127.0.0.1:${server.address().port}/v/tv/season/season-one`);
            const result = await window.webContents.executeJavaScript(`(() => {
                const navigation = require(${JSON.stringify(modulePath)});
                const find = id => document.getElementById(id);
                const targets = navigation.collectTvTargets(document.body, () => true);
                const detailsText = find('episode-details').textContent;
                const regions = navigation.tvEpisodeCardRegions(find('episode-poster'));
                const context = navigation.tvContextActions(document.body, find('episode-poster'), () => true);
                const result = {
                    targets: targets.map(element => element.id),
                    posterKind: navigation.classifyTvTarget(find('episode-poster')),
                    regions: [regions.poster.id, regions.details.id],
                    sameGroup: navigation.tvTargetGroup(regions.poster) === navigation.tvTargetGroup(regions.details),
                    detailsAction: context.find(action => action.label === '剧集详情')?.element.id,
                    posterHandled: navigation.activateTvTarget(regions.poster),
                    detailsHandled: navigation.activateTvTarget(regions.details),
                };
                regions.details.click();
                navigation.activateTvTarget(find('season-card'));
                result.numberHandled = navigation.activateTvTarget(find('episode-number'));
                result.detailsPreserved = detailsText === find('episode-details').textContent;
                return result;
            })()`);
            await delay(100);
            assert.deepEqual(result.targets, ['season-card', 'episode-poster', 'episode-details', 'episode-number']);
            assert.equal(result.posterKind, 'episode');
            assert.deepEqual(result.regions, ['episode-poster', 'episode-details']);
            assert.equal(result.sameGroup, true);
            assert.equal(result.detailsAction, 'episode-details');
            assert.equal(result.posterHandled, true);
            assert.equal(result.detailsHandled, false);
            assert.equal(result.numberHandled, true);
            assert.equal(result.detailsPreserved, true);
            assert.deepEqual(await window.webContents.executeJavaScript('window.clicked'), [
                'episode-play', 'episode-details', 'season-details',
            ]);
            assert.deepEqual(playRequests, [{ id: episodeGuid, sourceIndex: 0 }]);

            // An explicitly disabled MPV preference preserves the webpage's own
            // numbered episode handler instead of changing the playback mode.
            mpvEnabled = false;
            await window.webContents.executeJavaScript(`(() => {
                const playbackPath = require.resolve(${JSON.stringify(path.join(__dirname, '../dest/preload/core/playback.js'))});
                delete require.cache[playbackPath];
                delete require.cache[require.resolve(${JSON.stringify(modulePath)})];
                const navigation = require(${JSON.stringify(modulePath)});
                window.clicked = [];
                navigation.activateTvTarget(document.getElementById('episode-number'));
            })()`);
            await delay(100);
            assert.deepEqual(await window.webContents.executeJavaScript('window.clicked'), ['number-details']);
            assert.equal(playRequests.length, 1);
            assert.equal(window.isVisible(), false);
            console.log('FNTV_EPISODE_NAVIGATION_OK');
        } finally {
            window?.destroy();
            server.close();
        }
        app.exit(0);
    }).catch(error => {
        console.error(error.stack);
        window?.destroy();
        server?.close();
        app.exit(1);
    });
    app.on('window-all-closed', () => {});
    app.on('will-quit', () => {
        const relativeProfile = path.relative(os.tmpdir(), profile);
        assert.ok(relativeProfile.startsWith('fntv-episode-navigation-') && !relativeProfile.includes(path.sep));
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    });
}
