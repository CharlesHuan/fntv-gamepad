import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const WIDTH = 368;
const HEIGHT = 240;
const STRIDE = 1472;

export interface PlayerThumbnail {
    file: string;
    width: 368;
    height: 240;
    stride: 1472;
}

export interface PlayerThumbnailCacheOptions {
    playerPath: string;
    loadImage: (path: string, signal: AbortSignal) => Promise<Buffer>;
    onReady: () => void;
}

interface ThumbnailJob {
    controller: AbortController;
    completion: Promise<void>;
}

/** Local presentation assets. All playback and playlist ownership stays with the player. */
export class PlayerThumbnailCache {
    private readonly directory: string | null;
    private readonly ready = new Map<string, PlayerThumbnail>();
    private readonly jobs = new Map<string, ThumbnailJob>();
    private queue: string[] = [];
    private sequence = 0;
    private disposed = false;
    private disposal: Promise<void> | null = null;

    constructor(private readonly options: PlayerThumbnailCacheOptions) {
        try {
            this.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fntv-player-thumbnails-'));
        } catch {
            this.directory = null;
        }
    }

    request(paths: readonly string[]): void {
        if (this.disposed || !this.directory) return;
        const visible = new Set(paths.filter(value => value.trim().length > 0));
        this.queue = [...visible].filter(value => !this.ready.has(value)
            && (!this.jobs.has(value) || this.jobs.get(value)?.controller.signal.aborted));
        for (const [imagePath, job] of this.jobs) {
            if (!visible.has(imagePath)) job.controller.abort();
        }
        this.pump();
    }

    get(imagePath: string): PlayerThumbnail | undefined {
        return this.disposed ? undefined : this.ready.get(imagePath);
    }

    cancel(): void {
        this.queue = [];
        for (const job of this.jobs.values()) job.controller.abort();
    }

    dispose(): Promise<void> {
        if (this.disposal) return this.disposal;
        this.disposed = true;
        this.cancel();
        this.disposal = this.removeDirectory();
        return this.disposal;
    }

    private async removeDirectory(): Promise<void> {
        await Promise.allSettled([...this.jobs.values()].map(job => job.completion));
        this.ready.clear();
        if (this.directory) {
            const directory = path.resolve(this.directory);
            if (path.dirname(directory) !== path.resolve(os.tmpdir())
                || !path.basename(directory).startsWith('fntv-player-thumbnails-')) return;
            await fs.promises.rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
                .catch(() => undefined);
        }
    }

    private pump(): void {
        while (!this.disposed && this.jobs.size < 2) {
            const index = this.queue.findIndex(value => !this.ready.has(value) && !this.jobs.has(value));
            if (index < 0) return;
            const [imagePath] = this.queue.splice(index, 1);
            const controller = new AbortController();
            const job: ThumbnailJob = { controller, completion: Promise.resolve() };
            this.jobs.set(imagePath, job);
            job.completion = this.load(imagePath, controller.signal).catch(() => undefined).finally(() => {
                this.jobs.delete(imagePath);
                this.pump();
            });
        }
    }

    private async load(imagePath: string, signal: AbortSignal): Promise<void> {
        if (!this.directory) return;
        const id = ++this.sequence;
        const input = path.join(this.directory, `${id}.image`);
        const output = path.join(this.directory, `${id}.raw`);
        const final = path.join(this.directory, `${id}.bgra`);
        let published = false;
        try {
            const bytes = await this.options.loadImage(imagePath, signal);
            if (signal.aborted) return;
            await fs.promises.writeFile(input, bytes);
            if (signal.aborted) return;
            await this.encode(input, output, signal);
            if (signal.aborted) return;
            const bitmap = await fs.promises.readFile(output);
            if (bitmap.length !== STRIDE * HEIGHT) throw new Error('Invalid thumbnail dimensions');
            this.roundAndPremultiply(bitmap);
            await fs.promises.writeFile(output, bitmap);
            if (signal.aborted) return;
            await fs.promises.rename(output, final);
            if (signal.aborted) return;
            this.ready.set(imagePath, { file: final, width: WIDTH, height: HEIGHT, stride: STRIDE });
            published = true;
            this.options.onReady();
        } finally {
            const discarded = published ? [input, output] : [input, output, final];
            await Promise.allSettled(discarded.map(file => fs.promises.rm(file, { force: true })));
        }
    }

    private encode(input: string, output: string, signal: AbortSignal): Promise<void> {
        if (signal.aborted) return Promise.reject(new Error('Thumbnail cancelled'));
        return new Promise((resolve, reject) => {
            const child = spawn(this.options.playerPath, [
                '--no-config', '--no-audio', '--vo=lavc', '--idle=no', '--keep-open=no',
                '--of=rawvideo', '--ovc=rawvideo',
                `--vf=lavfi=[scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},format=bgra]`,
                '--frames=1', `--o=${output}`, input,
            ], { windowsHide: true, stdio: 'ignore' });
            const abort = (): void => { child.kill(); };
            let failure: Error | null = null;
            signal.addEventListener('abort', abort, { once: true });
            child.once('error', error => { failure = error; });
            child.once('close', code => {
                signal.removeEventListener('abort', abort);
                if (signal.aborted) reject(new Error('Thumbnail cancelled'));
                else if (failure) reject(failure);
                else if (code !== 0) reject(new Error('Thumbnail encoding failed'));
                else resolve();
            });
            if (signal.aborted) abort();
        });
    }

    private roundAndPremultiply(bitmap: Buffer): void {
        const radius = 12;
        for (let y = 0; y < HEIGHT; y += 1) {
            const dy = Math.max(radius - y - 0.5, y + 0.5 - (HEIGHT - radius), 0);
            for (let x = 0; x < WIDTH; x += 1) {
                const dx = Math.max(radius - x - 0.5, x + 0.5 - (WIDTH - radius), 0);
                const coverage = Math.max(0, Math.min(1, radius + 0.5 - Math.hypot(dx, dy)));
                const offset = y * STRIDE + x * 4;
                const alpha = Math.round(bitmap[offset + 3] * coverage);
                bitmap[offset] = Math.round(bitmap[offset] * alpha / 255);
                bitmap[offset + 1] = Math.round(bitmap[offset + 1] * alpha / 255);
                bitmap[offset + 2] = Math.round(bitmap[offset + 2] * alpha / 255);
                bitmap[offset + 3] = alpha;
            }
        }
    }
}
