const assert = require('node:assert/strict');
const path = require('node:path');

if (!process.versions.electron) {
    const test = require('node:test');
    const { spawn } = require('node:child_process');

    test('continue watching delegates confirmation and mouse clicks to the original resume handler', { timeout: 15000 }, async () => {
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
        assert.match(output, /FNTV_CONTINUE_NAVIGATION_OK/);
    });
} else {
    const { app, BrowserWindow } = require('electron');
    const fs = require('node:fs');
    const http = require('node:http');
    const os = require('node:os');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-continue-navigation-'));
    let server;
    let window;

    app.setPath('userData', profile);
    app.disableHardwareAcceleration();
    app.whenReady().then(async () => {
        // The served continue card has two season-detail anchors and a distinct
        // play-mask handler that retains the history entry's episode and position.
        const card = `
          <div id="recent" class="continue-card-root group relative mb-3 mr-4 inline-block cursor-pointer align-top" data-id="details">
            <div class="rounded-lg relative mb-2 overflow-hidden">
              <div class="continue-poster-box"></div>
              <div class="absolute inset-0 z-[1] size-full opacity-0">
                <a id="poster-link" class="no-underline flex size-full items-center justify-center" href="/v/tv/season/original-season">
                  <div class="relative flex size-[90px] cursor-pointer items-center justify-center overflow-hidden">
                    <div data-id="play" class="play-mask__btn--play play-mask__btn--with-offset"></div>
                  </div>
                </a>
                <div title="收藏"><div id="favorite" class="group/icon-box cursor-pointer"></div></div>
              </div>
            </div>
            <a id="caption" class="no-underline flex w-full flex-col items-center" href="/v/tv/season/original-season">
              <div id="caption-title" title="原始剧名">原始剧名</div><div>第 2 季 · 第 16 集</div>
            </a>
          </div>`;
        const html = `<!doctype html><html><body>
          <div class="relative box-border flex h-full flex-col px-5 py-7 w-[260px]"><a class="group h-10" href="/v/">首页</a></div>
          <div class="relative z-20 flex items-center justify-between px-11 py-5"><div></div><div></div></div>
          <div id="home" class="relative flex flex-col gap-6 pb-6 pr-4">
            <section><div class="library-card-root"><a href="/v/library/original-library">影视库</a></div></section>
            <section id="recent-section">${card}</section>
          </div>
          <div id="movie" class="card-root"><a id="movie-details" href="/v/movie/original-movie">电影详情</a></div>
          <script>
            window.played = [];
            window.details = [];
            window.favorites = 0;
            window.historyEntry = { episodeGuid: 'original-history-episode', sourceIndex: 1, position: 545 };
            window.bindCard = root => {
              root.querySelector('[data-id="play"]').addEventListener('click', event => {
                event.preventDefault(); event.stopPropagation();
                window.played.push({ ...window.historyEntry });
              });
              for (const link of root.querySelectorAll('a[href]')) link.addEventListener('click', event => {
                event.preventDefault(); window.details.push(link.id);
              });
              root.querySelector('#favorite').addEventListener('click', event => {
                event.preventDefault(); event.stopPropagation(); window.favorites++;
              });
            };
            window.bindCard(document.querySelector('#recent'));
            document.querySelector('#movie-details').addEventListener('click', event => {
              event.preventDefault(); window.details.push('movie-details');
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
                webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, offscreen: true },
            });
            window.on('show', () => { throw new Error('Continue regression window became visible'); });
            await window.loadURL(`http://127.0.0.1:${server.address().port}/v/`);
            const result = await window.webContents.executeJavaScript(`(() => {
                const navigation = require(${JSON.stringify(path.join(__dirname, '../dest/preload/gamepad/tvNavigation.js'))});
                const { TvHomePresentation } = require(${JSON.stringify(path.join(__dirname, '../dest/preload/gamepad/tvHomePresentation.js'))});
                const presentation = new TvHomePresentation({});
                for (let index = 0; index < 3; index++) presentation.refresh();
                const recent = document.getElementById('recent');
                const handled = navigation.activateTvTarget(recent);
                const targets = navigation.collectTvTargets(document.body, () => true);
                document.getElementById('caption-title').click();
                document.getElementById('poster-link').click();
                recent.querySelector('[data-id="play"]').click();
                document.getElementById('favorite').click();
                const normalPlays = window.played.length;
                recent.querySelector('[data-id="play"]').setAttribute('aria-disabled', 'true');
                navigation.activateTvTarget(recent);
                document.getElementById('caption-title').click();
                const disabledPlays = window.played.length;
                recent.querySelector('[data-id="play"]').removeAttribute('aria-disabled');
                const replacement = recent.cloneNode(true);
                recent.replaceWith(replacement);
                window.bindCard(replacement);
                replacement.querySelector('#caption-title').click();
                navigation.activateTvTarget(document.getElementById('movie'));
                const detailsBeforeDispose = [...window.details];
                presentation.dispose();
                replacement.querySelector('#caption-title').click();
                return { handled, collected: targets.includes(recent), normalPlays, disabledPlays,
                    played: window.played, favorites: window.favorites, detailsBeforeDispose, details: window.details };
            })()`);
            assert.equal(result.handled, true);
            assert.equal(result.collected, true);
            assert.equal(result.normalPlays, 4, 'Each confirmation, caption, poster and original play click resumes once');
            assert.equal(result.disabledPlays, 4, 'An unavailable original play target must not fall back to details');
            assert.equal(result.played.length, 5, 'React card replacement keeps delegated resume clicks usable');
            assert.ok(result.played.every(entry => entry.episodeGuid === 'original-history-episode' && entry.sourceIndex === 1 && entry.position === 545));
            assert.equal(result.favorites, 1);
            assert.deepEqual(result.detailsBeforeDispose, ['movie-details']);
            assert.deepEqual(result.details, ['movie-details', 'caption']);
            assert.equal(window.isVisible(), false);
            console.log('FNTV_CONTINUE_NAVIGATION_OK');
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
        assert.ok(relativeProfile.startsWith('fntv-continue-navigation-') && !relativeProfile.includes(path.sep));
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    });
}
