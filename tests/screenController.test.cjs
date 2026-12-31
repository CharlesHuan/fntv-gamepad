const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('embedded controller uses the production web controller without taking page focus', { timeout: 45000 }, async t => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/screen-controller-harness.cjs')], {
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const timer = setTimeout(() => child.kill(), 40000);
    const code = await new Promise((resolve, reject) => {
        child.once('exit', resolve);
        child.once('error', reject);
    });
    clearTimeout(timer);
    assert.equal(code, 0, output);
    const match = /FNTV_SCREEN_RESULT (.*)/.exec(output);
    assert.ok(match, output);
    const report = JSON.parse(match[1]);
    assert.equal(report.hidden, true);
    for (const name of report.passed) await t.test(name, () => {});
});
