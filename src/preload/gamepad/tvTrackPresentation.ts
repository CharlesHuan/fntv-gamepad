import { TV_TRACK_PRESENTATION_STYLES } from './tvTrackPresentationStyles';
import { originalPlayerPage } from './originalPlayer';
import { overlayHost } from './overlayHost';
import * as fs from 'fs';
import * as path from 'path';

const CONTENT_SELECTOR = '[data-player-popper-content="true"]';
const SUBTITLE_ROW_SELECTOR = 'div.box-border.cursor-pointer.px-3[class~="rounded-[6px]"]';
const AUDIO_ROW_SELECTOR = 'div.group.flex.items-center.justify-between.cursor-pointer';
type TrackCategory = 'select' | 'adjust';
type Adjustment = 'position' | 'size' | 'offset' | 'reset';
type Mark = (element: HTMLElement | null, attribute: string, value?: string) => void;

/** Presents the mounted track controls without replacing their handlers or metadata. */
export class TvTrackPresentation {
    private readonly style = document.createElement('style');
    private marked = new Map<HTMLElement, Map<string, string>>();
    private readonly originals = new Map<HTMLElement, Map<string, string | null>>();
    private owner: HTMLElement | null = null;
    private source: HTMLElement | null = null;
    private nativeRoot: HTMLElement | null = null;
    private category: TrackCategory = 'select';
    private readonly categories = new Map<TrackCategory, HTMLButtonElement>();
    private readonly adjustments = new Map<Adjustment, HTMLButtonElement>();
    private actions: HTMLElement | null = null;
    private unavailable: HTMLElement | null = null;
    private activeAdjustment: Adjustment | null = null;
    private adjustmentGroup: HTMLElement | null = null;
    private resetDialog: HTMLElement | null = null;
    private audio = false;
    private emptyArtwork: string | null = null;
    private disposed = false;

    get scope(): HTMLElement | null { return this.owner ?? (this.audio ? this.source : null); }
    sourceScope(): HTMLElement | null { return this.source; }

    constructor(private readonly onChange?: () => void) {
        this.style.id = 'fntv-tv-track-presentation-style';
        this.style.textContent = TV_TRACK_PRESENTATION_STYLES;
        document.head.appendChild(this.style);
        document.addEventListener('fntv-track-state', this.handleNativeState);
    }

    refresh(scope: HTMLElement | null, tab: string | null = null): void {
        if (this.disposed) return;
        const next = new Map<HTMLElement, Map<string, string>>();
        const content = scope?.closest<HTMLElement>(CONTENT_SELECTOR)
            ?? scope?.querySelector<HTMLElement>(CONTENT_SELECTOR) ?? null;
        const mark = (element: HTMLElement | null, attribute: string, value = 'true'): void => {
            if (!element) return;
            const attributes = next.get(element) ?? new Map<string, string>();
            attributes.set(attribute, value);
            next.set(element, attributes);
        };
        const native = tab === '字幕' ? content?.querySelector<HTMLElement>('[data-fntv-track-native-adapter="1"]') : null;
        if (content && native) {
            this.audio = false;
            this.source = content;
            this.nativeRoot = native;
            this.prepareNativeSubtitle(content, native, mark);
            this.apply(next);
            return;
        }
        this.clearOwner();
        this.source = null;
        this.audio = false;
        const page = content ? originalPlayerPage(content) : null;
        const subtitleTitle = page?.querySelector<HTMLElement>('h3');
        const audioTitle = page?.querySelector<HTMLElement>(
            'div.border-0.border-b.border-solid > div.flex.items-center',
        );
        if (content && subtitleTitle?.textContent?.trim() === '字幕' && tab === '字幕') {
            const header = subtitleTitle.parentElement;
            const layout = header?.parentElement ?? null;
            const actions = subtitleTitle.nextElementSibling;
            const body = header?.nextElementSibling;
            if (header && layout && actions instanceof HTMLElement && body instanceof HTMLElement) {
                mark(content, 'data-fntv-tv-track', 'subtitle');
                mark(layout.parentElement, 'data-fntv-track-frame');
                mark(layout, 'data-fntv-track-layout');
                mark(header, 'data-fntv-track-header');
                mark(subtitleTitle, 'data-fntv-track-heading');
                mark(actions, 'data-fntv-track-actions');
                mark(body, 'data-fntv-track-body');
                for (const button of Array.from(actions.querySelectorAll<HTMLButtonElement>(':scope > button'))) {
                    const label = button.textContent?.trim();
                    if (label === '调整') mark(button, 'data-fntv-track-action', 'adjust');
                    if (label === '添加') mark(button, 'data-fntv-track-action', 'add');
                }
                for (const row of Array.from(body.querySelectorAll<HTMLElement>(SUBTITLE_ROW_SELECTOR))) {
                    mark(row, 'data-fntv-track-row');
                    mark(row, 'data-fntv-track-selected', String(row.classList.contains('bg-[var(--semi-color-fill-0)]')));
                }
                mark(body.querySelector<HTMLImageElement>('img[alt="stream polling tips"]')?.parentElement ?? null,
                    'data-fntv-track-empty');
            }
        } else if (content && audioTitle?.textContent?.trim() === '音频' && tab === '音轨') {
            this.source = content;
            this.audio = true;
            mark(content, 'data-fntv-tv-track', 'audio');
            mark(content.firstElementChild instanceof HTMLElement ? content.firstElementChild : null,
                'data-fntv-track-audio-frame');
            mark(audioTitle.parentElement, 'data-fntv-track-audio-heading');
            for (const row of Array.from(page?.querySelectorAll<HTMLElement>(AUDIO_ROW_SELECTOR) ?? [])) {
                mark(row, 'data-fntv-track-row');
                const selected = Boolean(row.querySelector('[class~="text-[var(--semi-color-primary)]"]'));
                if (selected) {
                    mark(row, 'data-fntv-track-selected');
                }
            }
        }
        this.apply(next);
    }

    handleFocus(element: HTMLElement): void {
        const category = element.dataset.fntvTrackCategory;
        if (category === 'select' || category === 'adjust') this.navigate(category);
    }

    private prepareNativeSubtitle(content: HTMLElement, native: HTMLElement, mark: Mark): void {
        this.ensureOwner();
        const page = native.dataset.fntvTrackPage;
        if (page === 'select' || page === 'adjust') this.category = page;
        mark(content, 'data-fntv-tv-track', 'subtitle');
        mark(content, 'data-fntv-track-native', 'true');
        for (const [category, button] of this.categories) {
            button.setAttribute('aria-selected', String(category === this.category));
        }
        if (this.owner) {
            this.owner.dataset.fntvTrackPage = this.category;
            this.owner.hidden = native.hidden;
        }
        const selection = native.querySelector<HTMLElement>('[data-fntv-track-native-page="select"]');
        const heading = selection?.querySelector<HTMLElement>('h3');
        const header = heading?.parentElement ?? null;
        const layout = header?.parentElement ?? null;
        const sourceActions = heading?.nextElementSibling;
        const body = header?.nextElementSibling;
        mark(layout?.parentElement ?? null, 'data-fntv-track-frame');
        mark(layout, 'data-fntv-track-layout');
        mark(header, 'data-fntv-track-header');
        mark(heading ?? null, 'data-fntv-track-heading');
        if (sourceActions instanceof HTMLElement) {
            mark(sourceActions, 'data-fntv-track-actions');
            for (const button of Array.from(sourceActions.querySelectorAll<HTMLButtonElement>(':scope > button'))) {
                if (button.textContent?.trim() === '调整') mark(button, 'data-fntv-track-action', 'adjust');
                if (button.textContent?.trim() === '添加') mark(button, 'data-fntv-track-action', 'add');
            }
        }
        if (body instanceof HTMLElement) {
            mark(body, 'data-fntv-track-body');
            for (const row of Array.from(body.querySelectorAll<HTMLElement>(SUBTITLE_ROW_SELECTOR))) {
                mark(row, 'data-fntv-track-row');
                mark(row, 'data-fntv-track-selected', String(row.classList.contains('bg-[var(--semi-color-fill-0)]')));
            }
            const emptyImage = body.querySelector<HTMLImageElement>('img[alt="stream polling tips"]');
            mark(emptyImage?.parentElement ?? null, 'data-fntv-track-empty');
            mark(emptyImage, 'src', this.emptyImage());
        }
        const adjustment = native.querySelector<HTMLElement>('[data-fntv-track-native-page="adjust"]');
        mark(adjustment, 'data-fntv-track-adjust-page');
        const groups = Array.from(adjustment?.querySelector<HTMLElement>('.trim-ui__player--slider-group')?.children ?? [])
            .filter((element): element is HTMLElement => element instanceof HTMLElement);
        const sourceGroups = new Map<Adjustment, HTMLElement | undefined>([
            ['position', groups[1]], ['size', groups[2]], ['offset', groups[0]],
        ]);
        const reset = Array.from(adjustment?.querySelectorAll<HTMLButtonElement>('button') ?? [])
            .find(button => button.textContent?.trim() === '重置');
        const sourceAdjust = sourceActions instanceof HTMLElement
            ? Array.from(sourceActions.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.trim() === '调整') : null;
        const adjustable = native.dataset.fntvTrackAdjustable === 'true'
            || native.dataset.fntvTrackAdjustable === undefined && Boolean(sourceAdjust && !sourceAdjust.disabled);
        if (this.actions) this.actions.hidden = this.category !== 'adjust' || !adjustable;
        if (this.unavailable) this.unavailable.hidden = this.category !== 'adjust' || adjustable;
        for (const [key, button] of this.adjustments) {
            const group = sourceGroups.get(key);
            button.disabled = key === 'reset' ? !reset || reset.disabled : !group
                || group.classList.contains('cursor-not-allowed') || group.classList.contains('!cursor-not-allowed')
                || Boolean(group.querySelector('[role="slider"][aria-disabled="true"], input:disabled'));
        }
        if (this.activeAdjustment && (this.category !== 'adjust' || !adjustable)) this.closeAdjustment(false);
        if (this.activeAdjustment && this.activeAdjustment !== 'reset') {
            const group = sourceGroups.get(this.activeAdjustment);
            if (!group?.isConnected || this.adjustments.get(this.activeAdjustment)?.disabled) this.closeAdjustment(false);
            else {
                if (this.adjustmentGroup !== group) this.adjustmentGroup?.removeEventListener('keydown', this.handleAdjustmentKey);
                this.adjustmentGroup = group;
                mark(group, 'data-fntv-track-adjust-open', this.activeAdjustment);
                mark(group, 'role', 'dialog');
                mark(group, 'aria-label', this.adjustments.get(this.activeAdjustment)?.textContent ?? '调整字幕');
                group.addEventListener('keydown', this.handleAdjustmentKey);
            }
        }
    }

    private ensureOwner(): void {
        if (!this.owner) {
            this.owner = document.createElement('div');
            this.owner.dataset.fntvTrackOwner = 'true';
            this.owner.dataset.fntvGamepadUi = 'true';
            this.owner.setAttribute('aria-label', '字幕');
            this.owner.addEventListener('click', event => event.stopPropagation());
            const navigation = document.createElement('div');
            navigation.dataset.fntvTrackNavigation = 'true';
            for (const [category, label] of [['select', '选择字幕'], ['adjust', '调整字幕']] as const) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.dataset.fntvTrackCategory = category;
                button.prepend(this.icon(category === 'select' ? 'sub_focus' : 'info_focus'));
                button.addEventListener('click', () => this.navigate(category));
                this.categories.set(category, button);
                navigation.appendChild(button);
            }
            this.actions = document.createElement('div');
            this.actions.dataset.fntvTrackAdjustmentActions = 'true';
            for (const [key, label] of [['position', '调整位置'], ['size', '调整字号'], ['offset', '调整延迟'], ['reset', '重置']] as const) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.dataset.fntvTrackAdjustment = key;
                button.appendChild(this.icon('arrow_right_focus'));
                button.addEventListener('click', () => this.openAdjustment(key));
                this.adjustments.set(key, button);
                this.actions.appendChild(button);
            }
            this.unavailable = document.createElement('div');
            this.unavailable.dataset.fntvTrackUnavailable = 'true';
            const emptyImage = document.createElement('img');
            emptyImage.alt = '';
            emptyImage.src = this.emptyImage();
            const emptyText = document.createElement('p');
            emptyText.textContent = '当前字幕格式不支持调整';
            this.unavailable.append(emptyImage, emptyText);
            this.owner.append(navigation, this.actions, this.unavailable);
        }
        const host = document.fullscreenElement ? overlayHost() : document.querySelector<HTMLElement>('.xgplayer') ?? overlayHost();
        if (this.owner.parentElement !== host) host.appendChild(this.owner);
    }

    private icon(name: string): HTMLElement {
        const icon = document.createElement('span');
        icon.dataset.fntvTrackIcon = 'true';
        const bytes = fs.readFileSync(path.join(__dirname, '../../../resource/tv-web/assets', `player_icon_${name}.png`));
        icon.style.maskImage = `url("data:image/png;base64,${bytes.toString('base64')}")`;
        return icon;
    }

    private emptyImage(): string {
        if (this.emptyArtwork === null) {
            const bytes = fs.readFileSync(path.join(__dirname, '../../../resource/tv-web/assets/ic_play_error.webp'));
            this.emptyArtwork = `data:image/webp;base64,${bytes.toString('base64')}`;
        }
        return this.emptyArtwork;
    }

    private navigate(category: TrackCategory): void {
        if (!this.nativeRoot?.isConnected || this.category === category) return;
        this.closeAdjustment();
        this.nativeRoot.dispatchEvent(new CustomEvent('fntv-track-navigate', { detail: category }));
        this.onChange?.();
    }

    private openAdjustment(key: Adjustment): void {
        if (!this.nativeRoot?.isConnected || this.category !== 'adjust') return;
        this.closeAdjustment();
        this.activeAdjustment = key;
        if (key === 'reset') this.openResetDialog();
        else {
            this.refresh(this.source, '字幕');
            const focus = this.adjustmentGroup?.querySelector<HTMLElement>('[role="slider"], input:not([type="hidden"])');
            focus?.focus({ preventScroll: true });
        }
        this.onChange?.();
    }

    private openResetDialog(): void {
        const dialog = document.createElement('div');
        dialog.dataset.fntvTrackResetDialog = 'true';
        dialog.dataset.fntvGamepadUi = 'true';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-label', '重置字幕设置');
        const title = document.createElement('p');
        title.textContent = '重置字幕设置';
        const message = document.createElement('p');
        message.textContent = '是否恢复字幕的默认设置？';
        dialog.append(title, message);
        for (const [label, confirm] of [['重置', true], ['取消', false]] as const) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.addEventListener('click', () => {
                if (confirm) {
                    const reset = Array.from(this.nativeRoot?.querySelectorAll<HTMLButtonElement>('[data-fntv-track-native-page="adjust"] button') ?? [])
                        .find(source => source.textContent?.trim() === '重置' && !source.disabled);
                    reset?.click();
                }
                this.closeAdjustment();
            });
            dialog.appendChild(button);
        }
        dialog.addEventListener('click', event => event.stopPropagation());
        dialog.addEventListener('keydown', this.handleAdjustmentKey);
        this.owner?.appendChild(dialog);
        this.resetDialog = dialog;
        dialog.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }

    private readonly handleAdjustmentKey = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        this.closeAdjustment();
    };

    private closeAdjustment(restoreFocus = true): void {
        const previous = this.activeAdjustment;
        this.activeAdjustment = null;
        this.adjustmentGroup?.removeEventListener('keydown', this.handleAdjustmentKey);
        this.adjustmentGroup = null;
        this.resetDialog?.remove();
        this.resetDialog = null;
        if (restoreFocus && previous && this.source?.isConnected && this.owner?.isConnected) {
            this.refresh(this.source, '字幕');
            this.adjustments.get(previous)?.focus({ preventScroll: true });
            this.onChange?.();
        }
    }

    private readonly handleNativeState = (event: Event): void => {
        if (!(event.target instanceof Element) || !this.nativeRoot?.contains(event.target)) return;
        const controls = document.querySelector<HTMLElement>('#fntv-web-player-controls');
        if (!controls || !['tabs', 'original'].includes(controls.dataset.layer ?? '')
            || controls.querySelector<HTMLElement>('[data-web-player-tab][aria-selected="true"]')?.dataset.webPlayerTab !== '字幕') return;
        this.refresh(this.source, '字幕');
        this.onChange?.();
    };

    private clearOwner(): void {
        this.activeAdjustment = null;
        this.adjustmentGroup?.removeEventListener('keydown', this.handleAdjustmentKey);
        this.adjustmentGroup = null;
        this.resetDialog?.remove();
        this.resetDialog = null;
        this.owner?.remove();
        this.owner = null;
        this.nativeRoot = null;
        this.categories.clear();
        this.adjustments.clear();
        this.actions = null;
        this.unavailable = null;
    }

    private apply(next: Map<HTMLElement, Map<string, string>>): void {
        for (const [element, attributes] of this.marked) {
            for (const attribute of attributes.keys()) {
                if (!next.get(element)?.has(attribute)) {
                    const original = this.originals.get(element)?.get(attribute);
                    if (original === null || original === undefined) element.removeAttribute(attribute);
                    else element.setAttribute(attribute, original);
                    this.originals.get(element)?.delete(attribute);
                    if (!this.originals.get(element)?.size) this.originals.delete(element);
                }
            }
        }
        for (const [element, attributes] of next) {
            for (const [attribute, value] of attributes) {
                const originals = this.originals.get(element) ?? new Map<string, string | null>();
                if (!originals.has(attribute)) originals.set(attribute, element.getAttribute(attribute));
                this.originals.set(element, originals);
                if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
            }
        }
        this.marked = next;
    }

    dispose(): void {
        this.disposed = true;
        this.clearOwner();
        document.removeEventListener('fntv-track-state', this.handleNativeState);
        this.apply(new Map());
        this.style.remove();
    }
}
