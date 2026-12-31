import { TV_QUALITY_PRESENTATION_STYLES } from './tvQualityPresentationStyles';
import { overlayHost } from './overlayHost';
import * as fs from 'fs';
import * as path from 'path';

const HEADER_SELECTOR = 'div.border-0.border-b.border-solid[class~="pb-3.5"][class~="pl-1.5"].pr-2[class~="pt-1.5"]';
const ROW_SELECTOR = 'div.group.flex.items-center.justify-between[class~="rounded-[6px]"]';
type QualityPage = 'routine' | 'advanced';

/** Presents only the quality choices already mounted by the original player. */
export class TvQualityPresentation {
    private readonly style = document.createElement('style');
    private readonly marked = new Map<HTMLElement, Set<string>>();
    private source: HTMLElement | null = null;
    private owner: HTMLElement | null = null;
    private navigation: HTMLElement | null = null;
    private routine: HTMLButtonElement | null = null;
    private advanced: HTMLButtonElement | null = null;
    private selectedTab: string | undefined;
    private desired: QualityPage | null = null;
    private deliveredHeader: { intent: number; source: HTMLElement; header: HTMLElement } | null = null;
    private intent = 0;
    private waitingForRoutine = false;
    private pendingValue = false;
    private route = window.location.href;
    private video: HTMLVideoElement | null = null;
    private disposed = false;

    get pending(): boolean { return this.pendingValue; }

    get scope(): HTMLElement | null { return this.owner?.isConnected ? this.owner : null; }

    sourceScope(): HTMLElement | null { return this.source?.isConnected ? this.source : null; }

    handleFocus(element: HTMLElement | null): void {
        const page = element?.dataset.fntvQualityCategory;
        if ((page === 'routine' || page === 'advanced') && this.owner?.contains(element)) {
            this.navigate(page);
            return;
        }
        if (this.pendingValue || this.source?.dataset.fntvTvQuality !== 'advanced') return;
        const option = element?.closest<HTMLElement>('[data-fntv-quality-option]');
        const resolutions = this.source.querySelector('[data-fntv-quality-columns]')?.firstElementChild;
        if (option && resolutions?.contains(option) && option.dataset.fntvQualitySelected !== 'true') {
            option.click();
        }
    }

    constructor(private readonly onRoutineReopen?: () => void) {
        this.style.id = 'fntv-tv-quality-presentation-style';
        this.style.textContent = TV_QUALITY_PRESENTATION_STYLES;
        document.head.appendChild(this.style);
    }

    refresh(scope: HTMLElement | null, selectedTab?: string): void {
        if (this.disposed) return;
        this.selectedTab = selectedTab;
        if (selectedTab !== '清晰度' || this.route !== window.location.href) {
            this.cancelIntent();
            this.clear();
            this.route = window.location.href;
            this.video = null;
            return;
        }
        const video = document.querySelector('video');
        if (this.video && video !== this.video) {
            this.cancelIntent();
            this.clear();
        }
        this.video = video;
        if (this.owner) this.ensureOwner();
        if (scope?.closest('[data-fntv-player-outgoing="true"]')) {
            this.setPending(true);
            return;
        }
        const nativeRoot = scope?.querySelector<HTMLElement>('[data-fntv-quality-native-adapter="1"]');
        const activePage = nativeRoot?.querySelector<HTMLElement>('[data-fntv-quality-native-page]:not([hidden])');
        const pageScope = activePage ?? scope;
        const header = selectedTab === '清晰度' ? pageScope?.querySelector<HTMLElement>(HEADER_SELECTOR) : null;
        const title = header?.textContent?.trim() ?? '';
        const advanced = title.startsWith('自定义视频质量');
        if (!scope || !header || (!advanced && !title.startsWith('视频质量'))) {
            this.clearSource();
            this.setPending(true);
            return;
        }
        this.ensureOwner();
        const page: QualityPage = advanced ? 'advanced' : 'routine';
        const canAdvanced = !nativeRoot || nativeRoot.dataset.fntvQualityNativeCanAdvanced === 'true';
        if (this.advanced) this.advanced.hidden = !canAdvanced;
        if (this.desired === null) this.desired = page;
        if (!canAdvanced && this.desired === 'advanced') this.desired = 'routine';
        if (this.waitingForRoutine && page === 'routine') this.waitingForRoutine = false;
        if (this.source !== scope) {
            this.clearSource();
            this.source = scope;
        }
        const previous = new Map(this.marked);
        this.marked.clear();
        this.mark(scope, 'data-fntv-tv-quality', advanced ? 'advanced' : 'routine');
        const frame = header.closest<HTMLElement>('div.flex.flex-col.gap-2.p-2.text-white');
        const scroller = frame?.closest<HTMLElement>('.ms-container');
        if (frame) this.mark(frame, 'data-fntv-quality-list');
        if (scroller) this.mark(scroller, 'data-fntv-quality-scroller');
        if (scroller?.parentElement) this.mark(scroller.parentElement, 'data-fntv-quality-frame');
        this.mark(header, 'data-fntv-quality-header');
        for (const row of Array.from(pageScope?.querySelectorAll<HTMLElement>(ROW_SELECTOR) ?? [])) {
            this.mark(row, 'data-fntv-quality-option');
            this.mark(row, 'data-fntv-quality-selected', String(Boolean(row.querySelector('[class~="font-[600]"]'))));
            const leaves = Array.from(row.querySelectorAll<HTMLElement>('div'))
                .filter(element => element.children.length === 0);
            for (const leaf of leaves) {
                const text = leaf.textContent?.trim() ?? '';
                if (text === '自动') this.mark(row, 'data-fntv-quality-kind', 'auto');
                if (text === '原画' || text === '原始画质') {
                    this.mark(row, 'data-fntv-quality-kind', 'original');
                    this.mark(leaf, 'data-fntv-quality-original-label');
                }
                if (/^\d+p$/i.test(text)) this.mark(leaf, 'data-fntv-quality-resolution-label');
                const bitrate = /^(\d+(?:\.\d+)?\s*[KMG]?bps)\s*-\s*(?:原画|原始画质)$/i.exec(text);
                if (advanced && bitrate) {
                    this.mark(leaf, 'data-fntv-quality-bitrate', bitrate[1].replace(/(\d)([KMG]?bps)$/i, '$1 $2'));
                }
            }
        }
        const columns = advanced ? frame?.querySelector<HTMLElement>(':scope > div.flex.justify-between.gap-2') : null;
        if (columns) this.mark(columns, 'data-fntv-quality-columns');
        this.routine?.setAttribute('aria-selected', String(this.desired === 'routine'));
        this.advanced?.setAttribute('aria-selected', String(this.desired === 'advanced'));
        if (this.owner) this.owner.dataset.fntvTvQuality = this.desired ?? 'routine';
        for (const [element, attributes] of previous) {
            for (const attribute of attributes) {
                if (!this.marked.get(element)?.has(attribute)) element.removeAttribute(attribute);
            }
        }
        for (const element of this.marked.keys()) {
            if (!element.isConnected) this.marked.delete(element);
        }
        this.setPending(this.waitingForRoutine || page !== this.desired
            || nativeRoot?.dataset.fntvQualityNativeAnalyzing === 'true');
        if (nativeRoot) {
            if (page !== this.desired) nativeRoot.dispatchEvent(new CustomEvent('fntv-quality-navigate', { detail: this.desired }));
            return;
        }
        if (this.desired === 'advanced' && page === 'routine' && !this.waitingForRoutine) {
            const delivered = this.deliveredHeader;
            if (!delivered || delivered.intent !== this.intent || delivered.source !== scope || delivered.header !== header) {
                const target = header.querySelector<HTMLElement>(':scope > div.flex.items-center');
                if (target) {
                    this.deliveredHeader = { intent: this.intent, source: scope, header };
                    target.click();
                }
            }
        }
    }

    private mark(element: HTMLElement, attribute: string, value = 'true'): void {
        if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
        const attributes = this.marked.get(element) ?? new Set<string>();
        attributes.add(attribute);
        this.marked.set(element, attributes);
    }

    private addNavigation(scope: HTMLElement): void {
        const navigation = document.createElement('div');
        navigation.dataset.fntvQualityNavigation = 'true';
        const button = (label: string, icon: string, action: () => void): HTMLButtonElement => {
            const element = document.createElement('button');
            element.type = 'button';
            const image = document.createElement('img');
            image.alt = '';
            const file = path.join(__dirname, '../../../resource/tv-web/assets', icon);
            image.src = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
            element.append(image, document.createTextNode(label));
            element.addEventListener('click', event => {
                event.stopPropagation();
                action();
            });
            navigation.appendChild(element);
            return element;
        };
        this.routine = button('常规', 'player_icon_routine.png', () => this.navigate('routine'));
        this.advanced = button('高级', 'player_icon_advanced.png', () => this.navigate('advanced'));
        this.routine.dataset.fntvQualityCategory = 'routine';
        this.advanced.dataset.fntvQualityCategory = 'advanced';
        scope.appendChild(navigation);
        this.navigation = navigation;
    }

    private ensureOwner(): void {
        if (!this.owner) {
            this.owner = document.createElement('div');
            this.owner.id = 'fntv-quality-owner';
            this.owner.dataset.fntvQualityOwner = 'true';
            this.owner.dataset.fntvGamepadUi = 'true';
            this.owner.dataset.fntvTvQuality = this.desired ?? 'routine';
            this.owner.setAttribute('aria-label', '视频质量');
            this.addNavigation(this.owner);
        }
        const host = document.fullscreenElement ? overlayHost()
            : document.querySelector<HTMLElement>('.xgplayer') ?? overlayHost();
        if (this.owner.parentElement !== host) host.appendChild(this.owner);
    }

    private navigate(page: QualityPage): void {
        if (this.disposed || this.selectedTab !== '清晰度' || this.desired === page) return;
        const wasPending = this.pendingValue;
        this.intent += 1;
        this.desired = page;
        this.deliveredHeader = null;
        this.routine?.setAttribute('aria-selected', String(page === 'routine'));
        this.advanced?.setAttribute('aria-selected', String(page === 'advanced'));
        this.setPending(true);
        if (this.owner) this.owner.dataset.fntvTvQuality = page;
        const source = this.source;
        const nativeRoot = source?.querySelector<HTMLElement>('[data-fntv-quality-native-adapter="1"]');
        if (nativeRoot && !source?.closest('[data-fntv-player-outgoing="true"]')) {
            nativeRoot.dispatchEvent(new CustomEvent('fntv-quality-navigate', { detail: page }));
            this.refresh(source, this.selectedTab);
            return;
        }
        if (!wasPending && source?.isConnected && !source.closest('[data-fntv-player-outgoing="true"]')
            && (source.dataset.fntvTvQuality === page || source.dataset.fntvTvQuality === 'routine' && page === 'advanced')) {
            this.refresh(source, this.selectedTab);
            return;
        }
        this.waitingForRoutine = true;
        this.onRoutineReopen?.();
    }

    private setPending(pending: boolean): void {
        this.pendingValue = pending;
        const value = String(pending);
        if (this.source && this.source.dataset.fntvQualityPending !== value) this.source.dataset.fntvQualityPending = value;
        if (this.owner && this.owner.dataset.fntvQualityPending !== value) this.owner.dataset.fntvQualityPending = value;
    }

    private cancelIntent(): void {
        this.intent += 1;
        this.desired = null;
        this.deliveredHeader = null;
        this.waitingForRoutine = false;
        this.setPending(false);
    }

    private clear(): void {
        this.clearSource();
        this.navigation?.remove();
        this.owner?.remove();
        this.owner = null;
        this.navigation = null;
        this.routine = null;
        this.advanced = null;
    }

    private clearSource(): void {
        this.source?.removeAttribute('data-fntv-quality-pending');
        this.source = null;
        for (const [element, attributes] of this.marked) {
            for (const attribute of attributes) element.removeAttribute(attribute);
        }
        this.marked.clear();
    }

    dispose(): void {
        this.disposed = true;
        this.cancelIntent();
        this.clear();
        this.style.remove();
    }
}
