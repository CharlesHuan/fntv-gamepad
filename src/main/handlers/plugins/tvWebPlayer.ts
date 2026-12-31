import { BrowserWindow } from 'electron';
import { getMainWindow } from '../../common/mainwin';
import { patchTvPlayerModule, TV_PLAYER_MODULE_FILENAMES } from '../../../modules/tvWebPlayerAdapter';
import * as log from '../../../modules/logger';

const PAUSE_TIMEOUT_MS = 2400;
const MAX_MODULE_BYTES = 4 * 1024 * 1024;
const installations = new WeakMap<BrowserWindow, Promise<void>>();

interface ResponseHeader {
    name: string;
    value: string;
}

interface PausedResponse {
    requestId: string;
    frameId?: string;
    resourceType?: string;
    request?: { url?: string; method?: string };
    responseStatusCode?: number;
    responseErrorReason?: string;
    responseHeaders?: ResponseHeader[];
}

interface PendingResponse {
    response: PausedResponse;
    sessionId?: string;
    pageUrl: string;
    timeout: NodeJS.Timeout;
}

async function attachAdapter(window: BrowserWindow): Promise<void> {
    if (window.isDestroyed() || window.webContents.isDestroyed()) return;
    const contents = window.webContents;
    const debuggerApi = contents.debugger;
    if (debuggerApi.isAttached()) {
        log.warn('TV webpage adapter inspection is already in use');
        return;
    }

    const pending = new Map<string, PendingResponse>();
    let stopped = false;
    let ownsDebugger = false;
    let enableTimeout: NodeJS.Timeout | undefined;

    const connected = (): boolean => !stopped && ownsDebugger
        && !window.isDestroyed() && !contents.isDestroyed() && debuggerApi.isAttached();

    const complete = (request: PendingResponse): boolean => {
        if (pending.get(request.response.requestId) !== request) return false;
        clearTimeout(request.timeout);
        pending.delete(request.response.requestId);
        return true;
    };

    const sendContinuation = (request: PendingResponse): void => {
        if (!connected()) return;
        try {
            void debuggerApi.sendCommand('Fetch.continueRequest', {
                requestId: request.response.requestId,
            }, request.sessionId).catch(() => {
                log.warn('TV webpage adapter response continuation ended');
            });
        } catch {
            log.warn('TV webpage adapter response continuation ended');
        }
    };

    const continueOriginal = (request: PendingResponse): void => {
        if (complete(request)) sendContinuation(request);
    };

    const stop = (detached = false): void => {
        if (stopped) return;
        if (!detached) for (const request of pending.values()) continueOriginal(request);
        stopped = true;
        for (const request of pending.values()) clearTimeout(request.timeout);
        pending.clear();
        debuggerApi.removeListener('message', onMessage);
        debuggerApi.removeListener('detach', onDetach);
        contents.removeListener('did-start-navigation', onNavigation);
        contents.removeListener('destroyed', onDestroyed);
        if (!detached && ownsDebugger) {
            try {
                if (debuggerApi.isAttached()) debuggerApi.detach();
            } catch {
                log.warn('TV webpage adapter inspection cleanup ended');
            }
        }
        ownsDebugger = false;
    };

    const onDetach = (): void => {
        // Chromium resumes its paused requests when the owning debugger detaches.
        stop(true);
        log.warn('TV webpage adapter inspection detached');
    };
    const onDestroyed = (): void => stop();
    const onNavigation = (_event: unknown, _url: string, inPlace: boolean, mainFrame: boolean): void => {
        if (mainFrame && !inPlace) for (const request of pending.values()) continueOriginal(request);
    };

    const adaptResponse = async (request: PendingResponse): Promise<void> => {
        try {
            const response = request.response;
            const page = new URL(request.pageUrl);
            const target = new URL(response.request?.url ?? '');
            if (request.sessionId || response.resourceType !== 'Script' || response.responseStatusCode !== 200
                || response.responseErrorReason || response.request?.method !== 'GET'
                || !['http:', 'https:'].includes(page.protocol) || target.origin !== page.origin
                || !TV_PLAYER_MODULE_FILENAMES.includes(target.pathname.split('/').pop() ?? '')) {
                continueOriginal(request);
                return;
            }
            const tree = await debuggerApi.sendCommand('Page.getFrameTree') as { frameTree?: { frame?: { id?: string } } };
            if (!connected() || pending.get(response.requestId) !== request) return;
            if (!response.frameId || response.frameId !== tree.frameTree?.frame?.id) {
                continueOriginal(request);
                return;
            }
            const body = await debuggerApi.sendCommand('Fetch.getResponseBody', {
                requestId: response.requestId,
            }) as { body?: string; base64Encoded?: boolean };
            if (!connected() || pending.get(response.requestId) !== request) return;
            if (typeof body.body !== 'string') throw new Error('Invalid module response');
            const bytes = Buffer.from(body.body, body.base64Encoded ? 'base64' : 'utf8');
            const patched = bytes.length <= MAX_MODULE_BYTES ? patchTvPlayerModule(bytes.toString('utf8')) : null;
            if (!patched || contents.getURL() !== request.pageUrl) {
                continueOriginal(request);
                return;
            }
            const output = Buffer.from(patched, 'utf8');
            const replaced = new Set([
                'content-encoding', 'content-length', 'transfer-encoding', 'etag', 'last-modified',
                'content-md5', 'digest', 'cache-control', 'content-type',
            ]);
            const headers = (response.responseHeaders ?? []).filter(header => !replaced.has(header.name.toLowerCase()));
            headers.push(
                { name: 'Content-Type', value: 'text/javascript; charset=utf-8' },
                { name: 'Content-Length', value: String(output.length) },
                { name: 'Cache-Control', value: 'no-store' },
            );
            // Claim this terminal command before sending it. Its acknowledgement
            // may arrive after the pause deadline even though Chromium accepted it.
            if (!complete(request)) return;
            try {
                await debuggerApi.sendCommand('Fetch.fulfillRequest', {
                    requestId: response.requestId,
                    responseCode: 200,
                    responseHeaders: headers,
                    body: output.toString('base64'),
                });
                if (connected()) log.info('TV webpage adapter module prepared');
            } catch {
                sendContinuation(request);
                log.warn('TV webpage adapter retained the original module');
            }
        } catch {
            continueOriginal(request);
            log.warn('TV webpage adapter retained the original module');
        }
    };

    const onMessage = (_event: unknown, method: string, value: unknown, sessionId?: string): void => {
        if (method !== 'Fetch.requestPaused' || !connected() || !value || typeof value !== 'object') return;
        const response = value as PausedResponse;
        if (typeof response.requestId !== 'string' || pending.has(response.requestId)) return;
        const request: PendingResponse = {
            response, sessionId, pageUrl: contents.getURL(),
            timeout: setTimeout(() => {
                continueOriginal(request);
                log.warn('TV webpage adapter response deadline reached');
            }, PAUSE_TIMEOUT_MS),
        };
        pending.set(response.requestId, request);
        void adaptResponse(request);
    };

    try {
        debuggerApi.attach('1.3');
        ownsDebugger = true;
        debuggerApi.on('message', onMessage);
        debuggerApi.on('detach', onDetach);
        contents.on('did-start-navigation', onNavigation);
        contents.once('destroyed', onDestroyed);
        await Promise.race([
            debuggerApi.sendCommand('Fetch.enable', {
                patterns: ['http', 'https'].flatMap(scheme => TV_PLAYER_MODULE_FILENAMES.map(filename => ({
                    urlPattern: `${scheme}://*/${filename}*`,
                    resourceType: 'Script', requestStage: 'Response',
                }))),
            }),
            new Promise<never>((_resolve, reject) => {
                enableTimeout = setTimeout(() => reject(new Error('Adapter setup deadline')), PAUSE_TIMEOUT_MS);
            }),
        ]);
    } catch {
        stop();
        log.warn('TV webpage adapter setup retained the original player');
    } finally {
        if (enableTimeout) clearTimeout(enableTimeout);
    }
}

export async function installTvWebPlayerAdapter(window: BrowserWindow): Promise<void> {
    let installation = installations.get(window);
    if (!installation) {
        installation = attachAdapter(window).catch(() => {
            log.warn('TV webpage adapter setup retained the original player');
        });
        installations.set(window, installation);
    }
    await installation;
}

export function init(): void {
    void installTvWebPlayerAdapter(getMainWindow());
}
