const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

function legacyEncrypt(value) {
    const key = Buffer.from(process.env.FNTV_LEGACY_KEY);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, Buffer.alloc(16, 0));
    return cipher.update(value, 'utf8', 'hex') + cipher.final('hex');
}

test('leaves first-run account and host empty and preserves existing credentials during secure migration', () => {
    const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-credentials-'));
    const paths = { home: testRoot, userData: path.join(testRoot, '.fntv-gamepad') };
    const electronMock = {
        app: {
            getPath(name) { return paths[name]; },
            setPath(name, value) { paths[name] = value; },
        },
        safeStorage: {
            isEncryptionAvailable() { return true; },
            encryptString(value) { return Buffer.from(`protected:${value}`, 'utf8'); },
            decryptString(value) {
                const decoded = value.toString('utf8');
                assert.match(decoded, /^protected:/);
                return decoded.slice('protected:'.length);
            },
        },
    };

    const previousKey = process.env.FNTV_LEGACY_KEY;
    process.env.FNTV_LEGACY_KEY = crypto.randomBytes(16).toString('hex');
    const originalLoad = Module._load;
    Module._load = function(request, parent, isMain) {
        if (request === 'electron') return electronMock;
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        fs.mkdirSync(paths.userData, { recursive: true });
        const configPath = path.join(paths.userData, 'config.json');
        const configModulePath = require.resolve('../dest/modules/fn_config/config.js');
        delete require.cache[configModulePath];
        const config = require(configModulePath);
        assert.equal(fs.existsSync(configPath), false);
        const fresh = config.readConfig();
        assert.equal(fresh.domain, '');
        assert.equal(fresh.account, '');
        assert.equal(fresh.useHttps, false);
        assert.ok([undefined, ''].includes(fresh.token));
        assert.ok([undefined, ''].includes(fresh.password));
        assert.deepEqual(config.getHistory(), []);
        const freshStored = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        assert.equal(freshStored.domain, fresh.domain);
        assert.equal(freshStored.account, fresh.account);
        assert.equal(freshStored.useHttps, false);
        assert.ok([undefined, ''].includes(freshStored.token));
        assert.doesNotMatch(fs.readFileSync(configPath, 'utf8'), /"password"\s*:/);

        fs.writeFileSync(configPath, JSON.stringify({
            account: 'user',
            domain: 'https://nas.example',
            useHttps: true,
            token: 'legacy-token',
            accessCode: 'legacy-access-code',
            history: [{
                domain: 'nas.example',
                account: 'user',
                password: legacyEncrypt('legacy-password'),
                accessCode: 'legacy-history-access-code',
            }],
        }));

        assert.equal(config.readConfig().domain, 'https://nas.example');
        assert.equal(config.readConfig().account, 'user');
        assert.equal(config.readConfig().useHttps, true);
        assert.equal(config.readConfig().token, 'legacy-token');
        assert.equal(config.readConfig().accessCode, 'legacy-access-code');
        assert.equal(config.getHistory()[0].password, 'legacy-password');
        assert.equal(config.getHistory()[0].accessCode, 'legacy-history-access-code');

        const stored = fs.readFileSync(configPath, 'utf8');
        assert.doesNotMatch(stored, /legacy-token|legacy-password|legacy-access-code|legacy-history-access-code/);
        assert.match(stored, /safe-storage:v1:/);

        const explicitEmpty = { ...JSON.parse(stored), domain: '', account: '' };
        fs.writeFileSync(configPath, JSON.stringify(explicitEmpty));
        assert.equal(config.readConfig().domain, '');
        assert.equal(config.readConfig().account, '');
        assert.equal(config.readConfig().useHttps, true);
        assert.equal(config.readConfig().token, 'legacy-token');
        assert.equal(config.getHistory()[0].password, 'legacy-password');
    } finally {
        Module._load = originalLoad;
        if (previousKey === undefined) delete process.env.FNTV_LEGACY_KEY;
        else process.env.FNTV_LEGACY_KEY = previousKey;
        assert.equal(path.dirname(path.resolve(testRoot)), path.resolve(os.tmpdir()));
        assert.ok(path.basename(testRoot).startsWith('fntv-credentials-'));
        fs.rmSync(testRoot, { recursive: true, force: true });
    }
});
