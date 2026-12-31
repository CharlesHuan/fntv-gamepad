const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function resolveStorage({ marker = false, args = [], env = {} } = {}) {
    const result = {};
    const runtimeRoot = path.resolve('portable-storage-fixture');
    const source = fs.readFileSync(path.join(__dirname, '../dest/public/constants.js'), 'utf8');
    vm.runInNewContext(source, {
        exports: result,
        process: { argv: args, env, execPath: path.join(runtimeRoot, 'client.exe'), cwd: () => runtimeRoot },
        require(name) {
            if (name === 'electron') return { app: { isPackaged: true, getPath: () => path.join(runtimeRoot, 'home') } };
            if (name === 'node:fs') return { existsSync: file => marker && file === path.join(runtimeRoot, 'portable-mode') };
            return require(name);
        },
    });
    return { result, runtimeRoot };
}

test('portable marker or flag stores data beside the executable', () => {
    for (const options of [{ marker: true }, { args: ['--portable'] }]) {
        const { result, runtimeRoot } = resolveStorage(options);
        assert.equal(result.IS_PORTABLE, true);
        assert.equal(result.USER_DATA_PATH, path.join(runtimeRoot, 'portable-data'));
    }
});

test('installed storage and isolated test override remain available', () => {
    const installed = resolveStorage();
    assert.equal(installed.result.USER_DATA_PATH, path.join(installed.runtimeRoot, 'home', '.fntv-gamepad'));
    const isolated = resolveStorage({ marker: true, env: { FNTV_GAMEPAD_DATA_DIR: 'isolated-test-data' } });
    assert.equal(isolated.result.USER_DATA_PATH, 'isolated-test-data');
});

test('bootstrap sets session and log paths before project services initialize', () => {
    const main = fs.readFileSync(path.join(__dirname, '../dest/main/main.js'), 'utf8');
    assert.ok(main.indexOf('require("./common/bootstrap")') < main.indexOf('require("./handlers")'));
    const source = fs.readFileSync(path.join(__dirname, '../dest/main/common/bootstrap.js'), 'utf8');
    const calls = [];
    vm.runInNewContext(source, {
        exports: {},
        require(name) {
            if (name === 'electron') return { app: {
                setPath: (key, value) => calls.push([key, value]),
                setAppLogsPath: value => calls.push(['logs', value]),
            } };
            if (name === 'node:fs') return { mkdirSync: value => calls.push(['mkdir', value]) };
            if (name === '../../public/constants') return { USER_DATA_PATH: 'portable-data' };
            return require(name);
        },
    });
    assert.deepEqual(calls, [
        ['mkdir', 'portable-data'], ['userData', 'portable-data'], ['sessionData', 'portable-data'],
        ['logs', path.join('portable-data', 'logs')],
    ]);
});

test('Windows portable launchers preserve CRLF for UTF-8 command parsing', () => {
    for (const name of ['启动客户端.cmd']) {
        const source = fs.readFileSync(path.join(__dirname, '../resource/portable', name), 'utf8');
        assert.ok(source.includes('chcp 65001 >nul\r\n'));
        assert.doesNotMatch(source, /(^|[^\r])\n/);
    }
});
