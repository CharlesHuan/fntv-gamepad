import { createHash, verify } from 'node:crypto';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// This module also runs as a standalone Node worker, outside the locked ASAR.
// Configure the endpoints and pin the public key at build time.
const feed: string[] = [];
const channel = 'fntv-web-win32-x64-electron38-v1';
const publicKey = Buffer.from('', 'base64');
const versionPattern = /^2\.6\.2-gamepad\.15-web\.([1-9]\d{0,8})$/;
const root = path.dirname(process.execPath);
const resources = path.join(root, 'resources');
const archive = path.join(resources, 'app.asar');
const pending = path.join(resources, 'fntv-update.pending');
const rollback = path.join(resources, 'fntv-update.rollback');
const worker = path.join(resources, 'fntv-update.cjs');

interface Release {
    version: string;
    bytes: number;
    sha256: string;
    signature: string;
}

export function readRelease(json: string, current: string): Release | null {
    const release: Release = JSON.parse(json);
    const { version, bytes, sha256, signature } = release;
    const installed = versionPattern.exec(current);
    const candidate = typeof version === 'string' && versionPattern.exec(version);
    if (!installed || !candidate || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 32 * 1024 * 1024
        || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) || typeof signature !== 'string') {
        throw new Error('Invalid portable release');
    }
    const message = Buffer.from([channel, version, bytes, sha256].join('\n'));
    if (!verify(null, message, { key: publicKey, format: 'der', type: 'spki' }, Buffer.from(signature, 'base64'))) {
        throw new Error('Invalid portable release signature');
    }
    return Number(candidate[1]) > Number(installed[1]) ? release : null;
}

export function checkPackage(data: Buffer, release: Release): void {
    if (data.length !== release.bytes || createHash('sha256').update(data).digest('hex') !== release.sha256) {
        throw new Error('Portable package mismatch');
    }
}

async function download(url: string, limit: number, timeout: number): Promise<Buffer> {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeout), cache: 'no-store' });
    if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit) {
        await response.body?.cancel();
        throw new Error('Invalid update response');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) return Buffer.concat(chunks, size);
            size += value.length;
            if (size > limit) throw new Error('Oversized update');
            chunks.push(value);
        }
    } finally {
        await reader.cancel().catch(() => undefined);
    }
}

export async function getUpdate(current: string): Promise<Release | null> {
    if (!feed.length || !publicKey.length) return null;
    let manifest: Buffer;
    let origin = feed[0];
    try {
        manifest = await download(origin + '/latest.json', 4096, 1200);
    } catch {
        if (!feed[1]) throw new Error('Update feed unavailable');
        origin = feed[1];
        manifest = await download(origin + '/latest.json', 4096, 1800);
    }
    const release = readRelease(manifest.toString('utf8'), current);
    if (!release) return null;
    const data = await download(origin + '/' + release.sha256 + '.asar', release.bytes, 25000);
    checkPackage(data, release);
    fs.writeFileSync(pending, data, { flush: true });
    return release;
}

// Called under Electron's single-instance lock, before opening the player.
export async function startPortableUpdate(current: string): Promise<boolean> {
    if (process.env.FNTV_OTA_RESTART || fs.existsSync(rollback)) return false;
    const release = await getUpdate(current);
    if (!release) return false;
    fs.copyFileSync(__filename, worker);
    const child = spawn(process.execPath, [worker, String(process.pid), current, JSON.stringify(release)], {
        detached: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' },
    });
    return new Promise(resolve => {
        const timer = setTimeout(() => {
            child.kill();
            resolve(false);
        }, 5000);
        const finish = (ready: boolean): void => {
            clearTimeout(timer);
            child.stdout.destroy();
            child.unref();
            resolve(ready);
        };
        child.once('error', () => finish(false));
        child.once('exit', () => finish(false));
        child.stdout.once('data', data => finish(data.toString().trim() === 'ready'));
    });
}

export function confirmPortableStart(version: string): void {
    if (!versionPattern.test(version)) return;
    const marker = '版本-' + version + '.txt';
    const target = path.join(root, marker);
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').trim() !== version) {
        fs.writeFileSync(target, version + '\r\n');
    }
    for (const name of fs.readdirSync(root)) {
        if (name !== marker && name.startsWith('版本-') && name.endsWith('.txt')
            && versionPattern.test(name.slice(3, -4))) fs.unlinkSync(path.join(root, name));
    }
    fs.rmSync(rollback, { force: true });
    fs.rmSync(pending, { force: true });
    fs.rmSync(worker, { force: true });
}

async function waitForExit(pid: number): Promise<void> {
    for (let attempt = 0; attempt < 150; attempt++) {
        try {
            process.kill(pid, 0);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ESRCH') return;
            throw error;
        }
        await delay(100);
    }
    throw new Error('Player is still running');
}

function relaunch(): ReturnType<typeof spawn> {
    const env: NodeJS.ProcessEnv = { ...process.env, FNTV_OTA_RESTART: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.ELECTRON_NO_ASAR;
    return spawn(process.execPath, ['--portable'], { detached: true, stdio: 'ignore', env, cwd: root });
}

async function installAfterExit(): Promise<void> {
    const [, , parent, current, json] = process.argv;
    const release = readRelease(json, current);
    if (!release || !/^[1-9]\d*$/.test(parent) || fs.existsSync(rollback)) throw new Error('Invalid handoff');
    checkPackage(fs.readFileSync(pending), release);
    process.stdout.write('ready\n');
    await waitForExit(Number(parent));
    try {
        checkPackage(fs.readFileSync(pending), release);
        fs.linkSync(archive, rollback);
        fs.renameSync(pending, archive);
        const child = relaunch();
        child.unref();
        // A healthy main window removes the rollback link. A failed early
        // startup gets one launch of the previous version, with OTA skipped.
        await new Promise<void>((resolve, reject) => {
            const timer = setInterval(() => {
                if (!fs.existsSync(rollback)) {
                    clearInterval(timer);
                    resolve();
                }
            }, 250);
            const failed = (): void => {
                clearInterval(timer);
                if (fs.existsSync(rollback)) reject(new Error('New player exited before startup'));
                else resolve();
            };
            child.once('error', failed);
            child.once('exit', failed);
        });
    } catch {
        if (fs.existsSync(rollback)) fs.renameSync(rollback, archive);
        relaunch().unref();
    }
}

if (require.main === module && process.env.ELECTRON_RUN_AS_NODE === '1') {
    installAfterExit().catch(() => { process.exitCode = 1; });
}
