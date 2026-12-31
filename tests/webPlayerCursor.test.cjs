const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('the compiled web player hides only the idle cursor and releases its lifetime offscreen', { timeout:55000 }, async () => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-cursor-test-'));
    const env = { ...process.env, FNTV_CURSOR_TEST_DATA_DIR:temporary };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/web-player-cursor-harness.cjs')], {
        env, windowsHide:true, stdio:['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const collect = data => { output = (output + data).slice(-20000); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timeout = setTimeout(() => child.kill(), 50000);
    let exitCode;
    try {
        exitCode = await new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('exit', resolve);
        });
    } finally {
        clearTimeout(timeout);
        if (child.exitCode === null) child.kill();
        if (fs.existsSync(temporary)) {
            const resolved = fs.realpathSync(temporary);
            if (path.dirname(resolved) === fs.realpathSync(os.tmpdir()) && path.basename(resolved).startsWith('fntv-cursor-test-')) {
                fs.rmSync(resolved, { recursive:true, force:true });
            }
        }
    }
    assert.equal(exitCode, 0, output);
    const result = /FNTV_CURSOR_RESULT (.*)/.exec(output);
    assert.ok(result, output);
    const report = JSON.parse(result[1]);
    assert.equal(report.hidden, true);
    assert.deepEqual(report.passed, [
        'idle cursor styling preserves open menus, focus and input mode',
        'synthetic and native-hover bridge movements preserve the hidden cursor',
        'trusted one-pixel movement restores and restarts the cursor interval',
        'trusted clicking restores the cursor and menu closing preserves its interval',
        'trusted wheel activity keeps its original idle deadline across window blur',
        'focus transitions preserve an idle cursor until trusted mouse activity',
        'playback removal and disposal cancel timers and release listeners',
    ]);
});
