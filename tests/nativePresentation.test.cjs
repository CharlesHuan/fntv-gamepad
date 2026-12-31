const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const runtime = path.join(__dirname, '../third_party/fntv-mpv/mpv.exe');

test('normal native playback carries real presentation assets through mpv and recovers partial failures', {
    skip: process.platform !== 'win32' || !fs.existsSync(runtime),
    timeout: 60000,
}, async t => {
    const environment = { ...process.env };
    delete environment.ELECTRON_RUN_AS_NODE;
    environment.NO_PROXY = '127.0.0.1,localhost';
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/native-presentation-harness.cjs')], {
        env: environment,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', bytes => { output += bytes; });
    child.stderr.on('data', bytes => { output += bytes; });
    const timeout = setTimeout(() => child.kill(), 55000);
    const code = await new Promise((resolve, reject) => {
        child.once('exit', resolve);
        child.once('error', reject);
    });
    clearTimeout(timeout);
    assert.equal(code, 0, output);
    const match = /FNTV_NATIVE_PRESENTATION_RESULT (.*)/.exec(output);
    assert.ok(match, output);
    const report = JSON.parse(match[1]);
    assert.equal(report.normalEntry, true);
    assert.equal(report.hidden, true);
    for (const name of report.passed) await t.test(name, () => {});
});
