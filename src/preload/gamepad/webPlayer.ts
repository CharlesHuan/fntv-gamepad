import type { GamepadAction } from '../../modules/gamepad-native/actions';
import { overlayHost } from './overlayHost';
import { WEB_PLAYER_STYLES } from './webPlayerStyles';

export type WebPlayerTab = '选集' | '清晰度' | '字幕' | '音轨' | '倍速' | '设置';
type PlayerLayer = 'hidden' | 'progress' | 'tabs' | 'original';

export interface WebPlayerOptions {
    getVideo: () => HTMLVideoElement | null;
    getAvailableTabs: () => WebPlayerTab[];
    getTabLabel?: (tab: WebPlayerTab) => string;
    openOriginal: (tab: WebPlayerTab) => boolean;
    closeOriginal?: () => void;
    changeEpisode: (direction: 'previous' | 'next') => boolean;
    exit: () => void;
    status?: (message: string) => void;
    getTitle?: () => string;
    getSubtitle?: () => string;
}

function text(element: HTMLElement, value: string): void {
    if (element.textContent !== value) element.textContent = value;
}

function attribute(element: HTMLElement, name: string, value: string): void {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

function percent(element: HTMLElement, property: 'width' | 'left', value: number): void {
    const formatted = `${Math.round(value * 1000) / 10}%`;
    if (element.style[property] !== formatted) element.style[property] = formatted;
}

function clock(value: number): string {
    const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
    const minutes = Math.floor(seconds / 60);
    const suffix = `${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${suffix}` : suffix;
}

/** Presents controller UI while the page retains every actual media control and popover. */
export class WebPlayerControls {
    readonly element = document.createElement('div');
    private readonly style = document.createElement('style');
    private readonly title = document.createElement('div');
    private readonly subtitle = document.createElement('div');
    private readonly time = document.createElement('div');
    private readonly progress = document.createElement('div');
    private readonly buffer = document.createElement('div');
    private readonly played = document.createElement('div');
    private readonly thumb = document.createElement('div');
    private readonly tabsElement = document.createElement('div');
    private readonly bubble = document.createElement('div');
    private readonly playbackInfo = document.createElement('div');
    private infoVisible = localStorage.getItem('fntv-tv-playback-info') === 'true';
    private layer: PlayerLayer = 'hidden';
    private video: HTMLVideoElement | null = null;
    private tabs: WebPlayerTab[] = [];
    private selected = 0;
    private disposed = false;
    private seekTarget: number | null = null;
    private seekDirection: 'left' | 'right' | null = null;
    private seekStarted = 0;
    private bubbleTimer: ReturnType<typeof setTimeout> | null = null;
    private exitTimer: ReturnType<typeof setTimeout> | null = null;
    private exitAt: number | null = null;
    private cursorTimer: ReturnType<typeof setTimeout> | null = null;

    get selectedTab(): WebPlayerTab | undefined { return this.tabs[this.selected]; }

    constructor(private readonly options: WebPlayerOptions) {
        this.element.id = 'fntv-web-player-controls';
        this.element.dataset.layer = 'hidden';
        this.element.dataset.fntvGamepadUi = 'true';
        this.element.addEventListener('click', (event) => event.stopPropagation());
        this.element.addEventListener('pointerdown', (event) => event.stopPropagation());
        this.style.id = 'fntv-web-player-style';
        this.style.textContent = WEB_PLAYER_STYLES;
        document.head.appendChild(this.style);
        const scene = document.createElement('div');
        scene.className = 'fntv-web-player-scene';
        const stack = document.createElement('div');
        stack.className = 'fntv-web-player-stack';
        this.title.className = 'fntv-web-player-title';
        this.subtitle.className = 'fntv-web-player-subtitle';
        this.time.className = 'fntv-web-player-time';
        this.progress.className = 'fntv-web-player-progress';
        this.progress.dataset.webPlayerProgress = 'true';
        this.progress.setAttribute('role', 'slider');
        this.progress.setAttribute('aria-label', '播放进度');
        this.progress.setAttribute('aria-valuemin', '0');
        this.progress.addEventListener('click', event => {
            if (event.button !== 0 || !this.video) return;
            const bounds = this.progress.getBoundingClientRect();
            if (bounds.width <= 0) return;
            this.cancelSeek();
            this.commitSeek((event.clientX - bounds.left) / bounds.width * this.video.duration);
            this.refresh();
        });
        this.buffer.className = 'fntv-web-player-buffer';
        this.played.className = 'fntv-web-player-played';
        this.thumb.className = 'fntv-web-player-thumb';
        this.progress.append(this.buffer, this.played, this.thumb);
        this.tabsElement.className = 'fntv-web-player-tabs';
        this.tabsElement.dataset.webPlayerTabs = 'true';
        const panel = document.createElement('div');
        panel.className = 'fntv-web-player-panel';
        stack.append(this.subtitle, this.title, this.progress, this.time, this.tabsElement, panel);
        scene.appendChild(stack);
        this.bubble.className = 'fntv-web-player-bubble';
        this.bubble.hidden = true;
        this.playbackInfo.id = 'fntv-web-player-info';
        this.playbackInfo.hidden = true;
        this.element.append(scene, this.bubble, this.playbackInfo);
        overlayHost().appendChild(this.element);
        document.addEventListener('fullscreenchange', this.refresh);
        document.addEventListener('fntv-playback-info-visibility', this.handleInfoVisibility);
        // Playback cursor inactivity follows pointer input even when another
        // window has focus; foreground input routing is handled separately.
        document.addEventListener('mousemove', this.handleCursorActivity, true);
        document.addEventListener('pointerdown', this.handleCursorActivity, true);
        document.addEventListener('wheel', this.handleCursorActivity, { capture: true, passive: true });
        this.refresh();
    }

    handleAction(action: GamepadAction): boolean {
        this.refresh();
        if (!this.video || this.disposed) return false;
        if (action === 'seek-cancel') {
            this.cancelSeek();
            this.refresh();
            return true;
        }
        if (action === 'previous' || action === 'next') {
            this.cancelSeek();
            if (this.options.changeEpisode(action)) {
                this.close();
            } else if (!document.querySelector('[data-fntv-player-episode-shortcuts]')) {
                this.options.status?.('切集快捷键暂不可用，请打开「选集」');
            } else {
                this.options.status?.(`当前没有可切换的${action === 'previous' ? '上一集' : '下一集'}`);
            }
            this.refresh();
            return true;
        }
        if (action === 'toggle-pause') {
            this.togglePlayback();
            this.refresh();
            return true;
        }
        if (action === 'volume-up' || action === 'volume-down') {
            if (action === 'volume-up') this.video.muted = false;
            this.video.volume = Math.max(0, Math.min(1, this.video.volume + (action === 'volume-up' ? 0.05 : -0.05)));
            this.options.status?.(`音量 ${Math.round(this.video.volume * 100)}%`);
            this.refresh();
            return true;
        }
        if (this.layer === 'original') return false;
        if (action === 'left-release' || action === 'right-release') {
            this.releaseSeek(action === 'left-release' ? 'left' : 'right');
        } else if (action === 'back') {
            this.back();
        } else if (action === 'confirm') {
            if (this.layer === 'hidden' || this.layer === 'progress') this.togglePlayback();
        } else if (action === 'up') {
            if (this.layer === 'tabs') this.showProgress();
        } else if (action === 'down') {
            if (this.layer === 'hidden') this.showProgress();
            else if (this.layer === 'progress') this.previewSelected();
            else this.openSelected();
        } else if (action === 'left' || action === 'right') {
            if (this.layer === 'tabs') {
                const next = Math.max(0, Math.min(this.tabs.length - 1,
                    this.selected + (action === 'left' ? -1 : 1)));
                if (next !== this.selected) {
                    this.selected = next;
                    this.previewSelected();
                }
            } else this.previewSeek(action);
        } else if (action === 'menu') this.showProgress();
        else if (action === 'help' || action === 'search') {
            if (this.layer === 'hidden') this.showProgress();
            else this.close();
        }
        this.refresh();
        return true;
    }

    readonly refresh = (): void => {
        if (this.disposed) return;
        const video = this.options.getVideo();
        if (video !== this.video) {
            this.bindVideo(video);
            this.layer = 'hidden';
            this.cancelSeek();
            this.clearOriginalMarkers();
        }
        const host = document.fullscreenElement ? overlayHost()
            : video?.closest<HTMLElement>('.xgplayer') ?? overlayHost();
        if (this.element.parentElement !== host) host.appendChild(this.element);
        attribute(this.element, 'data-layer', this.layer);
        const active = Boolean(video);
        this.playbackInfo.hidden = !active || !this.infoVisible;
        if (active) attribute(document.documentElement, 'data-fntv-web-player-active', 'true');
        else if (document.documentElement.hasAttribute('data-fntv-web-player-active')) {
            document.documentElement.removeAttribute('data-fntv-web-player-active');
        }
        if (!video) return;
        const nextTabs = this.options.getAvailableTabs();
        if (nextTabs.join('|') !== this.tabs.join('|')) {
            const previous = this.tabs[this.selected];
            this.tabs = [...new Set(nextTabs)];
            this.selected = Math.max(0, this.tabs.indexOf(previous));
            const buttons = this.tabs.map(tab => {
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.webPlayerTab = tab;
                button.textContent = tab === '音轨' ? '音频' : tab;
                button.addEventListener('click', () => {
                    const changed = this.tabs[this.selected] !== tab;
                    this.selected = this.tabs.indexOf(tab);
                    if (changed) this.previewSelected();
                    this.openSelected();
                    this.refresh();
                });
                return button;
            });
            this.tabsElement.replaceChildren(...buttons);
        }
        for (const [index, button] of Array.from(this.tabsElement.children).entries()) {
            if (!(button instanceof HTMLElement)) continue;
            attribute(button, 'aria-selected', String(index === this.selected));
            attribute(button, 'data-focused', String(index === this.selected && this.layer === 'tabs'));
            text(button, this.options.getTabLabel?.(this.tabs[index]) ?? (this.tabs[index] === '音轨' ? '音频' : this.tabs[index]));
        }
        text(this.title, this.options.getTitle?.() || document.title || '飞牛影视');
        text(this.subtitle, this.options.getSubtitle?.() || '');
        const current = this.seekTarget ?? video.currentTime;
        const duration = video.duration;
        const seekable = Number.isFinite(duration) && duration > 0;
        attribute(this.progress, 'aria-valuemax', String(seekable ? duration : 0));
        attribute(this.progress, 'aria-valuenow', String(Number.isFinite(current) ? current : 0));
        attribute(this.progress, 'aria-disabled', String(!seekable));
        const ratio = Number.isFinite(duration) && duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
        percent(this.played, 'width', ratio);
        percent(this.thumb, 'left', ratio);
        const buffered = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
        if (this.infoVisible) {
            const quality = video.getVideoPlaybackQuality?.();
            const resolution = video.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : '解析中';
            text(this.playbackInfo, `${resolution} · ${video.playbackRate}× · 缓存 ${Math.max(0, buffered - video.currentTime).toFixed(1)} 秒`
                + (quality ? ` · 丢帧 ${quality.droppedVideoFrames} / ${quality.totalVideoFrames}` : ''));
        }
        percent(this.buffer, 'width', Number.isFinite(duration) && duration > 0 ? Math.min(1, buffered / duration) : 0);
        text(this.time, `${clock(current)} / ${Number.isFinite(duration) && duration > 0 ? clock(duration) : '时长未知'}`);
        const bubbleHidden = this.seekTarget === null;
        if (this.bubble.hidden !== bubbleHidden) this.bubble.hidden = bubbleHidden;
        if (!bubbleHidden) text(this.bubble, `${clock(this.seekTarget ?? 0)} / ${clock(duration)}`);
    };

    restoreFromOriginal(): void {
        if (this.layer !== 'original') return;
        this.layer = 'tabs';
        this.refresh();
    }

    private handleInfoVisibility = (event: Event): void => {
        const visible = (event as CustomEvent).detail;
        if (typeof visible !== 'boolean') return;
        this.infoVisible = visible;
        localStorage.setItem('fntv-tv-playback-info', String(visible));
        this.refresh();
    };

    pointerActivity(): void {
        this.refresh();
        if (!this.video || this.disposed) return;
        if (this.layer === 'tabs' || this.layer === 'original') return;
        if (this.layer !== 'progress') this.showProgress();
        this.refresh();
    }

    close(): void {
        this.cancelSeek();
        if (this.exitTimer) clearTimeout(this.exitTimer);
        this.exitTimer = null;
        this.exitAt = null;
        this.layer = 'hidden';
        this.options.closeOriginal?.();
        this.clearOriginalMarkers();
        this.refresh();
    }

    dispose(): void {
        if (this.disposed) return;
        this.close();
        this.bindVideo(null);
        if (this.exitTimer) clearTimeout(this.exitTimer);
        this.disposed = true;
        document.removeEventListener('fullscreenchange', this.refresh);
        document.removeEventListener('fntv-playback-info-visibility', this.handleInfoVisibility);
        document.removeEventListener('mousemove', this.handleCursorActivity, true);
        document.removeEventListener('pointerdown', this.handleCursorActivity, true);
        document.removeEventListener('wheel', this.handleCursorActivity, true);
        document.documentElement.removeAttribute('data-fntv-web-player-active');
        this.element.remove();
        this.style.remove();
    }

    private bindVideo(video: HTMLVideoElement | null): void {
        const events = ['timeupdate', 'durationchange', 'loadedmetadata', 'play', 'pause', 'progress', 'emptied'];
        for (const event of events) this.video?.removeEventListener(event, this.refresh);
        this.video = video;
        for (const event of events) this.video?.addEventListener(event, this.refresh);
        this.queueCursorHide();
    }

    private showCursor = (): void => {
        if (this.cursorTimer) clearTimeout(this.cursorTimer);
        this.cursorTimer = null;
        document.documentElement.removeAttribute('data-fntv-player-cursor-hidden');
    };

    private queueCursorHide = (): void => {
        this.showCursor();
        if (!this.video || this.disposed) return;
        this.cursorTimer = setTimeout(() => {
            this.cursorTimer = null;
            if (!this.disposed && this.video?.isConnected) {
                attribute(document.documentElement, 'data-fntv-player-cursor-hidden', 'true');
            }
        }, 3000);
    };

    private handleCursorActivity = (event: Event): void => {
        if (!event.isTrusted || !this.video || this.disposed) return;
        if (event.type === 'mousemove' && document.documentElement.dataset.fntvNativePlayerHover === 'true') return;
        this.queueCursorHide();
    };

    private clearOriginalMarkers(): void {
        const selector = '[data-fntv-player-panel], [data-fntv-player-content], [data-fntv-player-portal], [data-fntv-player-settings], '
            + '[data-fntv-player-episodes], [data-fntv-player-episode], [data-fntv-player-episode-scroller]';
        for (const element of Array.from(document.querySelectorAll(selector))) {
            element.removeAttribute('data-fntv-player-panel');
            element.removeAttribute('data-fntv-player-content');
            element.removeAttribute('data-fntv-player-portal');
            element.removeAttribute('data-fntv-player-settings');
            element.removeAttribute('data-fntv-player-episodes');
            element.removeAttribute('data-fntv-player-episode');
            element.removeAttribute('data-fntv-player-episode-scroller');
        }
    }

    openSelected(): void {
        const tab = this.tabs[this.selected];
        if (!tab) return;
        this.cancelSeek();
        if (this.options.openOriginal(tab)) this.layer = 'original';
    }

    private previewSelected(): void {
        this.cancelSeek();
        this.layer = 'tabs';
        // The source adapter and native-hover bridge read the rendered layer and
        // selected tab. Publish that state before invoking either callback.
        this.refresh();
        this.options.closeOriginal?.();
        const tab = this.tabs[this.selected];
        if (tab) this.options.openOriginal(tab);
    }

    private showProgress(): void {
        this.cancelSeek();
        this.options.closeOriginal?.();
        this.layer = 'progress';
    }

    private togglePlayback(): void {
        if (!this.video) return;
        this.cancelSeek();
        if (this.video.paused) this.video.play().catch(() => this.options.status?.('播放未启动，请检查片源状态'));
        else this.video.pause();
    }

    private previewSeek(direction: 'left' | 'right'): void {
        if (!this.video || !Number.isFinite(this.video.duration) || this.video.duration <= 0) return;
        if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
        if (!this.seekDirection) {
            this.seekStarted = performance.now();
            this.seekTarget = this.video.currentTime;
        }
        this.seekDirection = direction;
        const held = (performance.now() - this.seekStarted) / 1000;
        const step = held > 6 ? 120 : held > 5 ? 80 : held > 4 ? 60 : held > 3 ? 40 : 10;
        this.seekTarget = Math.max(0, Math.min(this.video.duration,
            (this.seekTarget ?? this.video.currentTime) + (direction === 'left' ? -step : step)));
    }

    private releaseSeek(direction: 'left' | 'right'): void {
        if (direction !== this.seekDirection || this.seekTarget === null) return;
        this.commitSeek(this.seekTarget);
        this.seekDirection = null;
        this.bubbleTimer = setTimeout(() => {
            this.bubbleTimer = null;
            this.seekTarget = null;
            this.refresh();
        }, 500);
    }

    private commitSeek(target: number): void {
        if (!this.video || !Number.isFinite(this.video.duration) || this.video.duration <= 0) return;
        this.video.currentTime = Math.max(0, Math.min(this.video.duration, target));
    }

    private cancelSeek(): void {
        if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
        this.bubbleTimer = null;
        this.seekTarget = null;
        this.seekDirection = null;
    }

    private back(): void {
        if (this.layer !== 'hidden') {
            this.exitAt = null;
            if (this.exitTimer) clearTimeout(this.exitTimer);
            this.close();
            return;
        }
        this.cancelSeek();
        const now = performance.now();
        if (this.exitAt !== null && now - this.exitAt <= 2000) {
            this.exitAt = null;
            this.options.exit();
        } else {
            this.exitAt = now;
            this.options.status?.('再按一次退出播放器');
            if (this.exitTimer) clearTimeout(this.exitTimer);
            this.exitTimer = setTimeout(() => { this.exitAt = null; this.exitTimer = null; }, 2000);
        }
    }
}
