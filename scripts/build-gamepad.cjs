const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'src', 'modules', 'gamepad-native');
const output = path.join(root, 'third_party', 'gamepad');
const localGo = path.join(root, '.private', 'toolchain', 'go', 'bin', 'go.exe');
const go = process.env.FNTV_GO || (fs.existsSync(localGo) ? localGo : 'go');

fs.mkdirSync(output, { recursive: true });
const result = spawnSync(go, ['build', '-trimpath', '-ldflags=-s -w', '-o', path.join(output, 'fntv-gamepad-input.exe'), '.'], {
    cwd: source,
    stdio: 'inherit',
    env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' },
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
fs.copyFileSync(path.join(source, 'controller.lua'), path.join(output, 'controller.lua'));
