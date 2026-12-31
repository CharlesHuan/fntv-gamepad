const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');
const asar = require('@electron/asar');

const keys = crypto.generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const unconfigured = fs.readFileSync(path.resolve(__dirname, '../dest/modules/updater/portableOta.js'), 'utf8');
const compiled = unconfigured
    .replace('const feed = [];', "const feed = ['https://primary.invalid', 'https://backup.invalid'];")
    .replace("Buffer.from('', 'base64')", "Buffer.from('" + publicKey + "', 'base64')");
const current = '2.6.2-gamepad.15-web.19';
const next = '2.6.2-gamepad.15-web.20';

test('unconfigured builds skip OTA without making a request', async () => {
    const api = {};
    let requests = 0;
    const fetch = async () => { requests++; throw new Error('unexpected request'); };
    vm.runInNewContext(unconfigured, { exports: api, require, process, Buffer, module, AbortSignal, fetch });
    assert.equal(await api.getUpdate(current), null);
    assert.equal(requests, 0);
});

function signed(data) {
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    const message = ['fntv-web-win32-x64-electron38-v1', next, data.length, sha256].join('\n');
    const signature = crypto.sign(null, Buffer.from(message), keys.privateKey).toString('base64');
    return { version: next, bytes: data.length, sha256, signature };
}

test('portable OTA verifies the release, version order and downloaded bytes', async () => {
    const api = {};
    const context = { exports: api, require, process, Buffer, module, AbortSignal,
        fetch: async () => { throw new Error('offline'); } };
    vm.runInNewContext(compiled, context);
    const data = Buffer.from('fixture');
    const release = signed(data);
    const json = JSON.stringify(release);
    assert.equal(api.readRelease(json, '2.6.2-gamepad.15-web.9').version, next);
    assert.equal(api.readRelease(json, next), null);
    assert.equal(api.readRelease(json, '2.6.2-gamepad.15-web.100'), null);
    for (const change of [{ version: current }, { version: '2.6.2-gamepad.41' }, { bytes: 0 },
        { bytes: 33554433 }, { sha256: '0'.repeat(64) }, { signature: '' }]) {
        assert.throws(() => api.readRelease(JSON.stringify({ ...release, ...change }), current));
    }
    api.checkPackage(data, release);
    assert.throws(() => api.checkPackage(Buffer.from('changed'), release));
    assert.throws(() => api.checkPackage(data.subarray(1), release));
    await assert.rejects(api.startPortableUpdate(current), /offline/);
});

const entry = [
    "const {app}=require('electron'), fs=require('node:fs'), path=require('node:path');",
    "const root=path.dirname(process.execPath), ota=require('./ota.js');",
    "app.setPath('userData',path.join(root,'profile'));",
    "app.whenReady().then(async()=>{",
    " const version=app.getVersion();",
    " if (process.env.FNTV_OTA_RESTART) {",
    "   if (version===process.env.BROKEN_VERSION) return app.exit(1);",
    "   ota.confirmPortableStart(version);",
    "   fs.writeFileSync(path.join(root,'started'),version);",
    " } else {",
    "   global.fetch=async url=>new Response(require('original-fs').readFileSync(path.join(root,path.basename(url))));",
    "   if (!await ota.startPortableUpdate(version)) throw Error('handoff failed');",
    " }",
    " app.quit();",
    "}).catch(e=>{fs.writeFileSync(path.join(root,'failed'),String(e));app.exit(2)});",
].join('\n');

for (const broken of [false, true]) {
    test('packaged Windows OTA ' + (broken ? 'recovers a failed launch' : 'restarts the signed release'),
        { skip: process.platform !== 'win32', timeout: 35000 }, async () => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-ota-'));
            const runtime = path.dirname(require('electron'));
            const resources = path.join(root, 'resources');
            const fixture = path.join(root, 'fixture');
            try {
                for (const dir of ['resources', 'locales', 'fixture', 'profile']) fs.mkdirSync(path.join(root, dir));
                for (const file of [...fs.readdirSync(runtime, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name),
                    'locales/en-US.pak', 'locales/zh-CN.pak']) {
                    fs.copyFileSync(path.join(runtime, file), path.join(root, file));
                }
                fs.writeFileSync(path.join(fixture, 'main.js'), entry);
                fs.writeFileSync(path.join(fixture, 'ota.js'), compiled);
                for (const version of [next, current]) {
                    fs.writeFileSync(path.join(fixture, 'package.json'), JSON.stringify({ name: 'fntv-test', main: 'main.js', version }));
                    const archive = path.join(resources, 'app.asar');
                    await asar.createPackage(fixture, archive);
                    if (version === next) {
                        const release = signed(fs.readFileSync(archive));
                        fs.renameSync(archive, path.join(root, release.sha256 + '.asar'));
                        fs.writeFileSync(path.join(root, 'latest.json'), JSON.stringify(release));
                    }
                }
                fs.writeFileSync(path.join(root, '版本-' + current + '.txt'), current);
                const env = { ...process.env, BROKEN_VERSION: broken ? next : '' };
                delete env.ELECTRON_RUN_AS_NODE;
                const child = spawn(path.join(root, 'electron.exe'), [], { env, windowsHide: true, stdio: 'ignore' });
                const status = await new Promise((resolve, reject) => {
                    child.once('error', reject);
                    child.once('exit', resolve);
                });
                const result = path.join(root, 'started');
                const failed = path.join(root, 'failed');
                const deadline = Date.now() + 22000;
                while (!fs.existsSync(result) && !fs.existsSync(failed) && Date.now() < deadline) await delay(100);
                if (fs.existsSync(failed)) assert.fail(fs.readFileSync(failed, 'utf8'));
                assert.equal(status, 0);
                const expected = broken ? current : next;
                assert.equal(fs.readFileSync(result, 'utf8'), expected);
                assert.deepEqual(fs.readdirSync(root).filter(n => n.startsWith('版本-')), ['版本-' + expected + '.txt']);
                assert.deepEqual(fs.readdirSync(resources), ['app.asar']);
            } finally {
                await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 120 });
            }
        });
}
