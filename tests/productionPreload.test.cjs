const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

test('the production preload retains native and keyboard navigation without the test controller', { timeout: 30000 }, async t => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures/production-preload-harness.cjs')], {
        env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    const timeout = setTimeout(() => child.kill(), 28000);
    let exitCode;
    try {
        exitCode = await new Promise((resolve, reject) => {
            child.once('exit', resolve);
            child.once('error', reject);
        });
    } finally {
        clearTimeout(timeout);
    }
    assert.equal(exitCode, 0, output);
    const match = /FNTV_PRODUCTION_PRELOAD_RESULT (.*)/.exec(output);
    assert.ok(match, output);
    const report = JSON.parse(match[1]);
    assert.equal(report.productionEntry, true);
    assert.equal(report.hidden, true);
    assert.equal(report.screenControllers, 0);
    for (const name of report.passed) await t.test(name, () => {});
});
