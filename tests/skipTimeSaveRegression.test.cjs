const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('skip saves survive Back and retry their original handlers without overlapping acknowledgements', { timeout: 30000 }, () => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(require('electron'), [path.join(__dirname, 'fixtures/skip-time-save-harness.cjs')], {
        cwd: path.join(__dirname, '..'), env, encoding: 'utf8', timeout: 25000,
    });
    assert.equal(result.status, 0, `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
    assert.match(result.stdout, /PASS original blur exactly once/);
    assert.match(result.stdout, /PASS actual Wg API execution/);
    assert.match(result.stdout, /PASS whole-config request ordering/);
});
