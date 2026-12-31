import { ControllerKeyboard, isTextControl, TextControl } from './keyboard';
import { findDirectionalItem, isDirection, Direction } from './navigation';
import { GAMEPAD_STYLES } from './styles';
import {
    activateTvTarget, classifyTvTarget, closeTvTransientScope, collectTvTargets,
    preferredTvTarget, TV_TRANSIENT_SCOPE_SELECTOR, tvContextActions, tvEpisodeCardRegions, tvTargetOpensOnHover,
    HEADER_SELECTOR, TV_HEADER_SEARCH_SCOPE_SELECTOR, isTvHeaderSearchButton,
    tvHeaderSearchButton, tvHeaderSearchInput, tvHeaderSearchScope,
} from './tvNavigation';
import { TvDirectionalNavigation } from './tvDirections';
import { overlayHost } from './overlayHost';
import { WebPlayerControls, WebPlayerTab } from './webPlayer';
import { getSkipTimeTarget, SkipTimeEditor } from './skipTimeEditor';
import type { SkipTimeTarget } from './skipTimeEditor';
import { TvHomePresentation } from './tvHomePresentation';
import { TvDetailPresentation } from './tvDetailPresentation';
import { tvPresentationAssets } from './tvPresentationAssets';
import { TvSettingsPresentation } from './tvSettingsPresentation';
import { TvQualityPresentation } from './tvQualityPresentation';
import { TvTrackPresentation } from './tvTrackPresentation';
import { TvSpeedPresentation } from './tvSpeedPresentation';
import {
    activateOriginalPlayerTarget, deactivateOriginalPlayerTarget, closeOriginalPlayerScope, collectOriginalPlayerTargets,
    ORIGINAL_PLAYER_SCOPE_SELECTOR, originalPlayerControlLabel, originalPlayerOpensOnHover,
    isOpenOriginalPlayerScope, hasOriginalPlayerSourceClosed, keepOriginalPlayerScopeOpen, releaseOriginalPlayerHover, originalPlayerPage,
    horizontalPlayerEpisodeScope, horizontalPlayerEpisodeTargets, prepareHorizontalPlayerEpisodes,
    adjacentPlayerEpisodeGroup, horizontalPlayerEpisodePosition, isPlayerEpisodeGroupSelected,
    playerEpisodeTargets, playerEpisodeHeaderTargets, playerEpisodeNumberTargets, playerEpisodeNumberPosition,
} from './originalPlayer';
import type { GamepadAction } from '../../modules/gamepad-native/actions';

export { GAMEPAD_ACTIONS, isGamepadAction } from '../../modules/gamepad-native/actions';
export type { GamepadAction } from '../../modules/gamepad-native/actions';

export type GamepadCommand = 'fullscreen' | 'quit';

const CONTROL_SELECTOR = [
    'button', 'a[href]', 'input:not([type="hidden"])', 'textarea', 'select',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]',
    '[role="option"]', '[role="checkbox"]', '[role="radio"]', '[role="switch"]',
    '[role="slider"]', '[tabindex]', '.semi-tabs-tab', '.semi-navigation-item',
    '.semi-select-selection', '[data-item-guid]', '[data-item_guid]', '[class*="cursor-pointer"]',
    '.proxy-settings-btn', '.history-item', '.history-delete', '.clear-history',
    'label.switch', 'label.proxy-switch', '[class*="play-mask__btn--play"]',
].join(',');

const MODAL_SELECTOR = [
    '[role="dialog"]', '[role="alertdialog"]', '[aria-modal="true"]',
    '.semi-modal-content', '.semi-sidesheet-inner', '[role="menu"]',
    '.semi-select-option-list', '.semi-dropdown-menu', '.trim-ui__player--dropdown',
    '.custom-message.show .message-dialog', '.custom-confirm.show .confirm-dialog', '.proxy-panel.show',
    '.history-dropdown.show',
    '[data-header-search-overlay]', '[class~="origin-[top_center]"]',
    TV_HEADER_SEARCH_SCOPE_SELECTOR,
    TV_TRANSIENT_SCOPE_SELECTOR,
    ORIGINAL_PLAYER_SCOPE_SELECTOR,
].join(',');

interface SavedFocus {
    element: HTMLElement;
    signature: string;
    scrollPositions: Array<{
        element: HTMLElement;
        selector: string;
        className: string;
        left: number;
        top: number;
    }>;
}

interface PendingEpisodeGroup {
    scope: HTMLElement;
    group: HTMLElement;
    direction: 'left' | 'right' | 'down';
    stage: 'selection' | 'reset' | 'edge';
    deadline: number;
}

interface PendingEpisodeFocus {
    scope: HTMLElement;
    mode: 'cards' | 'numbers';
    index: number;
    deadline: number;
}

interface ControllerOptions {
    sendCommand: (command: GamepadCommand) => void;
}

interface PendingHeaderSearch {
    header: HTMLElement;
    route: string;
    deadline: number;
    closing: boolean;
}

interface PendingOriginalPlayerOpen {
    control: HTMLElement;
    tab: WebPlayerTab;
    route: string;
    video: HTMLVideoElement | null;
    deadline: number;
    activated: boolean;
}

export function isNavigable(element: HTMLElement): boolean {
    if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"], :disabled, [aria-disabled="true"], #custom-titlebar')) return false;
    if (element.matches('input[type="hidden"]')) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return false;
    let visibleLeft = rect.left, visibleRight = rect.right;
    let visibleTop = rect.top, visibleBottom = rect.bottom;
    const viewportOverlay = element.closest<HTMLElement>('.fntv-gamepad-overlay');
    let outsideViewportOverlay = false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const parentStyle = getComputedStyle(parent);
        if (Number(parentStyle.opacity) === 0) return false;
        if (parent === viewportOverlay && parentStyle.position === 'fixed') outsideViewportOverlay = true;
        // The owned fixed dialog escapes its source popup's clipping rectangle.
        if (outsideViewportOverlay) continue;
        // The root viewport can be taller than the document's content box. In
        // particular, fixed dialogs on short pages escape the body's flow box.
        if (parent === document.body || parent === document.documentElement) continue;
        const parentRect = parent.getBoundingClientRect();
        if (parent.dataset.fntvPlayerEpisodeScroller === 'true') {
            // The original vertical scroll axis is presented horizontally by the rail transform.
            visibleLeft = parentRect.left;
            visibleRight = parentRect.right;
            visibleTop = parentRect.top;
            visibleBottom = parentRect.bottom;
        }
        // A scrollable rail can reveal its offscreen children. Test its viewport
        // against outer clipping instead of rejecting those children outright.
        if (parent.scrollWidth > parent.clientWidth && /^(auto|scroll)$/.test(parentStyle.overflowX)) {
            visibleLeft = parentRect.left;
            visibleRight = parentRect.right;
        }
        if (parent.scrollHeight > parent.clientHeight && /^(auto|scroll)$/.test(parentStyle.overflowY)) {
            visibleTop = parentRect.top;
            visibleBottom = parentRect.bottom;
        }
        const clipsX = parentStyle.overflowX === 'clip'
            || (parentStyle.overflowX === 'hidden' && parent.scrollWidth <= parent.clientWidth);
        const clipsY = parentStyle.overflowY === 'clip'
            || (parentStyle.overflowY === 'hidden' && parent.scrollHeight <= parent.clientHeight);
        if (clipsX && (visibleRight <= parentRect.left || visibleLeft >= parentRect.right)) return false;
        if (clipsY && (visibleBottom <= parentRect.top || visibleTop >= parentRect.bottom)) return false;
    }
    return true;
}

function label(element: Element): string {
    return [element.getAttribute('aria-label'), element.getAttribute('title'), element.textContent]
        .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function signature(element: HTMLElement): string {
    const episode = tvEpisodeCardRegions(element);
    if (episode && (element === episode.poster || element === episode.details)) {
        return ['episode', element === episode.poster ? 'poster' : 'details', episode.details.getAttribute('href')].join('|');
    }
    const href = element.getAttribute('href') ?? element.querySelector(':scope > a[href]')?.getAttribute('href');
    const item = element.getAttribute('data-item-guid') ?? element.getAttribute('data-item_guid');
    if (href || item || element.id) return [element.tagName, element.id, href, item].join('|');
    return [element.tagName, element.id, href,
        element.getAttribute('data-item-guid'), element.getAttribute('data-item_guid'),
        element.getAttribute('aria-label'), (element.textContent ?? '').trim().slice(0, 120),
    ].join('|');
}

function scrollSelector(element: HTMLElement): string {
    const path: string[] = [];
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
        const siblings = node.parentElement
            ? Array.from(node.parentElement.children).filter(child => child.tagName === node.tagName) : [node];
        path.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node) + 1})`);
    }
    return path.join(' > ');
}

function rememberScrollPositions(element: HTMLElement): SavedFocus['scrollPositions'] {
    const positions: SavedFocus['scrollPositions'] = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const scrollsX = parent.scrollWidth > parent.clientWidth && /^(auto|scroll|hidden)$/.test(style.overflowX);
        const scrollsY = parent.scrollHeight > parent.clientHeight && /^(auto|scroll|hidden)$/.test(style.overflowY);
        if (scrollsX || scrollsY || parent.scrollLeft || parent.scrollTop) {
            positions.push({
                element: parent,
                selector: scrollSelector(parent),
                className: parent.className,
                left: parent.scrollLeft,
                top: parent.scrollTop,
            });
        }
    }
    return positions;
}

function emitKey(element: EventTarget, key: string): void {
    const keyCodes: Record<string, number> = { Escape: 27, ArrowLeft: 37, ArrowRight: 39 };
    for (const type of ['keydown', 'keyup']) {
        const event = new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true });
        // Semi UI versions that inspect the legacy fields must see the same key.
        Object.defineProperties(event, {
            keyCode: { get: () => keyCodes[key] ?? 0 },
            which: { get: () => keyCodes[key] ?? 0 },
        });
        element.dispatchEvent(event);
    }
}

export class GamepadController {
    private focused: HTMLElement | null = null;
    private activeScope: HTMLElement;
    private scopeHistory: Array<{ scope: HTMLElement; focused: HTMLElement | null }> = [];
    private overlay: HTMLElement | null = null;
    private overlayTrigger: HTMLElement | null = null;
    private keyboard: ControllerKeyboard | null = null;
    private skipTimeEditor: SkipTimeEditor | null = null;
    private hintBar: HTMLElement;
    private status: HTMLElement;
    private statusTimer: ReturnType<typeof setTimeout> | undefined;
    private refreshTimer: ReturnType<typeof setTimeout> | undefined;
    private readonly tvNavigation = new TvDirectionalNavigation();
    private readonly webPlayer: WebPlayerControls;
    private readonly homePresentation: TvHomePresentation;
    private readonly detailPresentation: TvDetailPresentation;
    private readonly settingsPresentation: TvSettingsPresentation;
    private readonly qualityPresentation: TvQualityPresentation;
    private readonly trackPresentation: TvTrackPresentation;
    private readonly speedPresentation: TvSpeedPresentation;
    private hintMode = '';
    private rootBackAt = 0;
    private currentRoute = window.location.href;
    private routeFocus = new Map<string, SavedFocus>();
    private pendingFocus: SavedFocus | null = null;
    private pendingScopeTrigger: HTMLElement | null = null;
    private scopeOpeners = new WeakMap<HTMLElement, HTMLElement>();
    private observer: MutationObserver;
    private disposed = false;
    private lastInput: { action: GamepadAction; source: 'native' | 'keyboard'; time: number } | null = null;
    private pointerPosition: { x: number; y: number } | null = null;
    private originalPlayerOpeningAt: number | null = null;
    private originalPlayerRequest: PendingOriginalPlayerOpen | null = null;
    private originalPlayerRequestTimer: ReturnType<typeof setTimeout> | null = null;
    private openedOriginalPlayerTab: WebPlayerTab | null = null;
    private openedOriginalPlayerControl: HTMLElement | null = null;
    private readonly closingOriginalPlayerScopes = new Set<HTMLElement>();
    private preparingPlayer = false;
    private readonly playerEpisodeFocus = new WeakMap<HTMLElement, string>();
    private readonly playerTabFocus = new Map<WebPlayerTab, { element: HTMLElement; signature: string }>();
    private pendingEpisodeGroup: PendingEpisodeGroup | null = null;
    private pendingEpisodeFocus: PendingEpisodeFocus | null = null;
    private episodeGroupTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly playerEpisodeIndex = new WeakMap<HTMLElement, number>();
    private pendingHeaderSearch: PendingHeaderSearch | null = null;

    constructor(private readonly options: ControllerOptions) {
        this.activeScope = document.body;
        const style = document.createElement('style');
        style.id = 'fntv-gamepad-style';
        style.textContent = GAMEPAD_STYLES;
        document.head.appendChild(style);
        this.hintBar = document.createElement('div');
        this.hintBar.id = 'fntv-gamepad-hints';
        this.hintBar.setAttribute('aria-hidden', 'true');
        for (const [key, text] of [['A', '确定'], ['B', '返回'], ['Y', '搜索'], ['LB / RB', '切页'], ['START', '菜单']]) {
            const hint = document.createElement('span');
            const badge = document.createElement('kbd');
            badge.textContent = key;
            hint.append(badge, document.createTextNode(text));
            this.hintBar.appendChild(hint);
        }
        overlayHost().appendChild(this.hintBar);
        this.status = document.createElement('div');
        this.status.className = 'fntv-gamepad-status';
        this.status.setAttribute('role', 'status');
        this.status.hidden = true;
        overlayHost().appendChild(this.status);
        this.webPlayer = new WebPlayerControls({
            getVideo: () => this.video(),
            getAvailableTabs: () => [...this.originalPlayerControls().keys()],
            getTabLabel: tab => {
                if (tab === '音轨') return '音频';
                if (tab !== '清晰度') return tab;
                const label = this.originalPlayerControls().get(tab)?.textContent?.trim() ?? '';
                return /^(原画|原始画质|自动|\d{3,4}[pP])$/.test(label) ? label.replace('原始画质', '原画') : tab;
            },
            openOriginal: (tab) => this.openOriginalPlayer(tab),
            closeOriginal: () => this.closeOriginalPlayerPanels(),
            changeEpisode: (direction) => !document.dispatchEvent(new CustomEvent('fntv-player-episode-shortcut', {
                detail: direction,
                cancelable: true,
            })),
            exit: () => {
                this.webPlayer.close();
                if (window.history.length > 1) window.history.back();
                else this.showStatus('请使用播放器的返回按钮退出播放');
            },
            status: (message) => this.showStatus(message),
            getTitle: () => document.querySelector<HTMLElement>(
                '.xgplayer .xg-top-bar .plugin-placeholder[data-index="1"] [class~="text-[20px]"] > .inline-block.max-w-full.truncate',
            )?.textContent?.trim() || document.title,
            getSubtitle: () => document.querySelector<HTMLElement>(
                '.xgplayer .xg-top-bar .plugin-placeholder[data-index="1"] div.flex.overflow-hidden span.truncate[title]',
            )?.getAttribute('title')?.trim() ?? '',
        });
        this.observer = new MutationObserver(records => {
            // React portals must be adapted before their first paint. Navigation's
            // slower refresh remains separate from these small visual updates.
            if (records.some(record => (record.type === 'childList' || record.type === 'characterData')
                && !(record.target.parentElement?.closest('[data-fntv-gamepad-ui="true"]')
                    || record.target instanceof Element && record.target.closest('[data-fntv-gamepad-ui="true"]')))) {
                this.refreshPlayerPresentations();
            }
            this.scheduleRefresh();
        });
        this.observer.observe(document.body, {
            childList: true, characterData: true, subtree: true, attributes: true,
            attributeFilter: ['hidden', 'disabled', 'aria-hidden', 'aria-disabled'],
        });
        this.homePresentation = new TvHomePresentation(tvPresentationAssets());
        this.detailPresentation = new TvDetailPresentation();
        const reopenPlayerPanel = () => {
            this.closeOriginalPlayerPanels();
            this.webPlayer.openSelected();
            this.webPlayer.refresh();
            this.scheduleRefresh();
        };
        this.settingsPresentation = new TvSettingsPresentation(target => this.showSkipTimeEditor(target), reopenPlayerPanel);
        this.qualityPresentation = new TvQualityPresentation(reopenPlayerPanel);
        this.trackPresentation = new TvTrackPresentation(() => this.scheduleRefresh());
        this.speedPresentation = new TvSpeedPresentation();
        this.homePresentation.refresh();
        this.detailPresentation.refresh();
        document.addEventListener('mousemove', this.handleMouseMove, true);
        document.addEventListener('mouseover', this.preservePlayerHover, true);
        document.addEventListener('mouseout', this.preservePlayerHover, true);
        document.addEventListener('mouseleave', this.preservePlayerHover, true);
        document.addEventListener('pointerdown', this.handlePointerDown, true);
        document.addEventListener('keydown', this.handleKeyDown, true);
        document.addEventListener('keyup', this.handleKeyUp, true);
        document.addEventListener('fullscreenchange', this.handleFullscreenChange);
        document.addEventListener('fntv-settings-state', this.handleNativeSettingsState);
        document.addEventListener('fntv-quality-state', this.handleNativeSettingsState);
        window.addEventListener('popstate', this.handleRouteChange);
        window.addEventListener('hashchange', this.handleRouteChange);
        window.addEventListener('blur', this.handleBlur);
        window.addEventListener('pagehide', this.dispose);
    }

    handleAction(action: GamepadAction, source: 'native' | 'keyboard' = 'native'): void {
        if (this.disposed) return;
        if (action === 'up' || action === 'back') {
            this.pendingEpisodeGroup = null;
            this.pendingEpisodeFocus = null;
            this.cancelEpisodeGroupTimer();
        }
        if (action === 'seek-cancel') {
            this.pendingHeaderSearch = null;
            this.webPlayer.handleAction(action);
            this.status.hidden = true;
            return;
        }
        const now = performance.now();
        const previous = this.lastInput;
        if (previous && previous.source !== source && previous.action === action && now - previous.time < 90) return;
        this.lastInput = { action, source, time: now };
        if (!action.endsWith('-release')) document.documentElement.dataset.fntvGamepad = 'active';
        const editor = this.skipTimeEditor;
        editor?.refresh();
        if (editor && (this.skipTimeEditor !== editor || editor.handleAction(action))) return;
        if (this.pendingHeaderSearch && action === 'back') {
            this.pendingHeaderSearch.closing = true;
            emitKey(this.pendingHeaderSearch.header, 'Escape');
            this.scheduleRefresh();
            return;
        }
        if (this.pendingHeaderSearch && !this.pendingHeaderSearch.closing
            && action !== 'confirm' && action !== 'search' && !action.endsWith('-release')) this.pendingHeaderSearch = null;
        if (action !== 'back' && !action.endsWith('-release')) this.rootBackAt = 0;
        this.checkRoute();
        this.refreshScope();
        const video = this.video();
        this.webPlayer.refresh();
        this.updateHints(Boolean(video));
        if (video && !this.overlay && ['previous', 'next', 'toggle-pause', 'volume-up', 'volume-down'].includes(action)
            && this.webPlayer.handleAction(action)) return;
        if (this.pendingHeaderSearch && !this.pendingHeaderSearch.closing
            && (action === 'confirm' || action === 'search')) return;
        if (this.pendingEpisodeGroup || this.pendingEpisodeFocus) {
            this.ensureFocus();
            if (this.pendingEpisodeGroup || this.pendingEpisodeFocus) return;
        }
        if (this.pendingFocus && !['left-release', 'right-release', 'seek-cancel'].includes(action)) {
            this.ensureFocus();
            this.pendingFocus = null;
        }
        if (video && !this.overlay && this.activeScope === document.body && this.originalPlayerRequest
            && this.webPlayer.element.dataset.layer === 'original') {
            if (action === 'back') {
                this.webPlayer.close();
                this.refreshPlayerPresentations();
                return;
            }
            if (action === 'left' || action === 'right' || action === 'up') this.webPlayer.restoreFromOriginal();
            else if (action === 'down' || action === 'confirm') return;
        }
        if (video && !this.overlay && this.activeScope === document.body && this.webPlayer.handleAction(action)) {
            this.setFocus(null);
            return;
        }
        if (action === 'left-release' || action === 'right-release') return;
        if (isDirection(action)) {
            this.move(action);
            return;
        }
        const handlers: Record<Exclude<GamepadAction, Direction | 'left-release' | 'right-release' | 'seek-cancel'>, () => void> = {
            confirm: () => this.confirm(),
            back: () => this.back(),
            previous: () => this.changeTab(-1),
            next: () => this.changeTab(1),
            search: () => this.search(),
            menu: () => this.showMenu(),
            help: () => this.showHelp(),
            'toggle-pause': () => this.togglePlayback(),
            'volume-up': () => this.adjustVolume(0.05),
            'volume-down': () => this.adjustVolume(-0.05),
        };
        handlers[action]();
    }

    private candidates(scope = this.activeScope): HTMLElement[] {
        if (scope === this.settingsPresentation.scope || scope === this.qualityPresentation.scope || scope === this.trackPresentation.scope) {
            const source = scope === this.settingsPresentation.scope
                ? this.settingsPresentation.sourceScope() : scope === this.qualityPresentation.scope
                    ? this.qualityPresentation.sourceScope() : this.trackPresentation.sourceScope();
            const sourceTargets = source ? collectOriginalPlayerTargets(source, isNavigable) ?? this.rawCandidates(source) : [];
            return [...new Set([...this.rawCandidates(scope), ...sourceTargets.map(element =>
                element.closest<HTMLElement>('[data-fntv-settings-row]') ?? element)])].filter(isNavigable);
        }
        return (scope !== document.body ? playerEpisodeTargets(scope, isNavigable) : null)
            ?? collectOriginalPlayerTargets(scope, isNavigable)
            ?? collectTvTargets(scope, isNavigable) ?? this.rawCandidates(scope);
    }

    private rawCandidates(scope: HTMLElement): HTMLElement[] {
        const all = Array.from(scope.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)).filter(isNavigable);
        return all.filter((element) => {
            const parentControl = element.parentElement?.closest<HTMLElement>(CONTROL_SELECTOR);
            if (!parentControl || !scope.contains(parentControl)) return true;
            // Nested action buttons are separate targets, while child spans of one link/card are not.
            return element.matches('button, input, textarea, select, [role="button"], [role="menuitem"], [role="option"], .history-delete, .clear-history, [class*="play-mask__btn--play"]')
                || !all.includes(parentControl);
        });
    }

    private topScope(): HTMLElement {
        this.refreshPlayerPresentations();
        if (this.overlay) return this.overlay;
        const scopes = [...new Set(Array.from(document.querySelectorAll<HTMLElement>(MODAL_SELECTOR))
            .map(element => tvHeaderSearchScope(element) ?? element))]
            .filter((element) => isNavigable(element) && element.querySelector(CONTROL_SELECTOR));
        let top: HTMLElement = document.body;
        let topZ = -Infinity;
        for (const scope of scopes) {
            if (scope.matches('[data-fntv-player-speed="true"]') && this.webPlayer.element.dataset.layer !== 'original') continue;
            const inPlayerModal = scope.matches('.trim-ui__player-modal-container')
                || scope.closest('.trim-ui__player-modal-container') !== null;
            const playerPopup = scope.closest<HTMLElement>('[data-player-popper-content="true"]')
                ?? (!inPlayerModal ? scope.querySelector<HTMLElement>('[data-player-popper-content="true"]') : null);
            if (playerPopup && this.video()) {
                if (this.webPlayer.element.dataset.layer !== 'original') continue;
            }
            let zIndex = 0;
            for (let parent: HTMLElement | null = scope; parent; parent = parent.parentElement) {
                zIndex = Math.max(zIndex, Number.parseInt(getComputedStyle(parent).zIndex, 10) || 0);
            }
            if (zIndex >= topZ) {
                top = scope;
                topZ = zIndex;
            }
        }
        const owner = this.settingsPresentation.scope ?? this.qualityPresentation.scope ?? this.trackPresentation.scope;
        if (owner && this.webPlayer.element.dataset.layer === 'original') {
            const source = owner === this.settingsPresentation.scope
                ? this.settingsPresentation.sourceScope() : owner === this.qualityPresentation.scope
                    ? this.qualityPresentation.sourceScope() : this.trackPresentation.sourceScope();
            const nestedModal = top !== document.body && top !== source && top !== owner
                && top.matches('.trim-ui__player-modal-container, .semi-modal-content, [role="dialog"], [role="alertdialog"], [role="menu"], .semi-select-option-list')
                && !top.contains(owner);
            if (!nestedModal) return owner;
        }
        return top;
    }

    private handleNativeSettingsState = (event: Event): void => {
        const source = event.target instanceof Element
            ? event.target.closest<HTMLElement>('[data-player-popper-content="true"]') : null;
        if (!source) return;
        queueMicrotask(() => {
            if (this.disposed || !isOpenOriginalPlayerScope(source)) return;
            this.refreshPlayerPresentations();
            if (!this.overlay && this.webPlayer.element.dataset.layer === 'original'
                && document.documentElement.dataset.fntvGamepad === 'active'
                && this.focused && !isNavigable(this.focused)) {
                const previous = this.focused;
                this.refreshScope();
                const content = this.candidates().filter(target => source.contains(target));
                if (source.contains(previous) && content.length) {
                    this.setFocus(content.find(target => target.getAttribute('aria-selected') === 'true') ?? content[0]);
                } else this.ensureFocus();
            }
            this.scheduleRefresh();
        });
    };

    private refreshPlayerPresentations(): void {
        if (this.preparingPlayer || !this.speedPresentation) return;
        this.preparingPlayer = true;
        try {
            const layer = this.webPlayer.element.dataset.layer;
            const active = layer === 'tabs' || layer === 'original';
            const tab = active ? this.webPlayer.selectedTab : undefined;
            const scopes = this.mountedPlayerScopes();
            const popup = tab ? scopes.find(scope => !scope.hasAttribute('data-fntv-player-outgoing')
                && this.playerScopeMatches(scope, tab)) ?? null : null;
            for (const scope of scopes) {
                if (scope.hasAttribute('data-fntv-player-outgoing')) continue;
                if (scope !== popup) {
                    delete scope.dataset.fntvPlayerReady;
                    continue;
                }
                scope.dataset.fntvPlayerContent = 'true';
                if (tab === '设置') scope.dataset.fntvPlayerSettings = 'true';
                else delete scope.dataset.fntvPlayerSettings;
                if (tab === '选集') prepareHorizontalPlayerEpisodes(scope);
                if (!scope.matches('ul.semi-dropdown-menu')) {
                    const panel = scope.closest<HTMLElement>('.semi-popover-wrapper') ?? scope;
                    panel.dataset.fntvPlayerPanel = 'true';
                    const portal = panel.closest<HTMLElement>('.semi-portal-inner');
                    if (portal) portal.dataset.fntvPlayerPortal = 'true';
                }
            }
            this.speedPresentation.refresh();
            this.qualityPresentation.refresh(popup, tab);
            this.settingsPresentation.refresh(popup, tab);
            this.trackPresentation.refresh(popup, tab ?? null);
            if (active && !this.originalPlayerRequest && !scopes.some(scope =>
                !scope.hasAttribute('data-fntv-player-outgoing'))
                && (this.settingsPresentation.scope || this.qualityPresentation.scope)) {
                // A source option or click-away may close its own portal. Keep
                // navigation only while a requested replacement is in flight.
                this.settingsPresentation.refresh(null, undefined);
                this.qualityPresentation.refresh(null, undefined);
                this.webPlayer.restoreFromOriginal();
            }
            if (popup) {
                const pending = tab === '倍速' ? !this.speedPresentation.isReady(popup)
                    : tab === '设置' && this.settingsPresentation.scope ? this.settingsPresentation.pending
                    : tab === '清晰度' && this.qualityPresentation.scope ? this.qualityPresentation.pending
                    : tab === '音轨' && this.playerScopeKind(popup) === '设置'
                        && Boolean(popup.querySelector('div.flex.flex-col.gap-2.p-2.text-white'));
                if (pending && popup.dataset.fntvPlayerNativeSource !== '1'
                    || popup.hasAttribute('data-fntv-player-outgoing')) delete popup.dataset.fntvPlayerReady;
                else {
                    popup.dataset.fntvPlayerReady = 'true';
                    if (this.originalPlayerRequest?.activated && this.originalPlayerRequest.tab === tab) {
                        this.cancelOriginalPlayerOpen();
                    }
                }
            }
        } finally {
            this.preparingPlayer = false;
        }
    }

    private mountedPlayerScopes(includeLoadingSpeed = false): HTMLElement[] {
        return Array.from(document.querySelectorAll<HTMLElement>(
            '[data-player-popper-content="true"], ul.semi-dropdown-menu[role="menu"]',
        )).filter(scope => {
            if (scope.matches('ul')) {
                const rows = Array.from(scope.querySelectorAll(':scope > li'));
                if (!rows.length && !includeLoadingSpeed
                    || !rows.every(row => /^\d+(?:\.\d+)?\s*[x×]$/i.test(row.textContent?.trim() ?? ''))) return false;
            }
            return scope.isConnected && !scope.closest('[hidden], [inert], [aria-hidden="true"]')
                && (includeLoadingSpeed || isOpenOriginalPlayerScope(scope))
                && scope.getBoundingClientRect().width > 1;
        });
    }

    private playerScopeKind(scope: HTMLElement): WebPlayerTab | null {
        if (scope.matches('ul.semi-dropdown-menu')) return '倍速';
        const nativeKind: Readonly<Record<string, WebPlayerTab>> = { '3': '设置', '4': '字幕', '5': '清晰度', '6': '选集' };
        if (scope.dataset.fntvPlayerNativeKind) return nativeKind[scope.dataset.fntvPlayerNativeKind] ?? null;
        const page = originalPlayerPage(scope);
        const heading = page.querySelector('h3, div.border-0.border-b.border-solid')?.textContent?.trim() ?? '';
        if (/^(自定义)?视频质量/.test(heading)) return '清晰度';
        if (heading.startsWith('字幕')) return '字幕';
        if (heading.startsWith('音频')) return '音轨';
        if (/^(设置|播放设置|高级设置|画面比例|跳过片头)/.test(heading)
            || scope.querySelector('input[type="time"]')) return '设置';
        if (scope.querySelector('[title="切换为卡片视图"], [title="切换为列表视图"], [data-fntv-player-episode]')) return '选集';
        if (scope.querySelector('div.flex.w-full.justify-between.gap-3.box-border.px-4.py-2[class~="h-[108px]"]')) return '选集';
        if (scope.querySelector('div.box-border.cursor-pointer.px-3[class~="rounded-[6px]"]')) return '字幕';
        const choices = Array.from(scope.querySelectorAll<HTMLElement>('[class~="cursor-pointer"], button'));
        if (choices.some(choice => /^(原画|原始画质|自动|\d+[pP])$/.test(choice.textContent?.trim() ?? ''))) return '清晰度';
        if (choices.some(choice => /^(国语|粤语|英语|日语|韩语)$/.test(choice.textContent?.trim() ?? ''))) return '音轨';
        if (this.pendingEpisodeGroup?.scope === scope && scope.dataset.fntvPlayerEpisodes === 'true') return '选集';
        return null;
    }

    private playerScopeMatches(scope: HTMLElement, tab: WebPlayerTab): boolean {
        if ((tab === '设置' || tab === '音轨') && scope.querySelector('[data-fntv-settings-native-adapter="1"]')) return true;
        if (tab === '字幕' && scope.querySelector('[data-fntv-track-native-adapter="1"]')) return true;
        if (tab === '清晰度' && scope.querySelector('[data-fntv-quality-native-adapter="1"]')) return true;
        const kind = this.playerScopeKind(scope);
        if (kind === tab) return true;
        return tab === '音轨' && kind === '设置'
            || tab === '设置' && kind === '音轨'
                && (this.settingsPresentation.scope !== null || scope.dataset.fntvPlayerSettings === 'true');
    }

    private refreshScope(): void {
        this.homePresentation.refresh();
        this.detailPresentation.refresh();
        const scope = this.topScope();
        if (scope === this.activeScope) {
            if (scope === document.body && this.webPlayer.element.dataset.layer === 'original'
                && this.originalPlayerOpeningAt !== null) {
                if (!this.originalPlayerRequest && performance.now() - this.originalPlayerOpeningAt >= 500) {
                    this.originalPlayerOpeningAt = null;
                    this.webPlayer.restoreFromOriginal();
                } else this.scheduleRefresh();
            }
            return;
        }
        if (!this.originalPlayerRequest) this.originalPlayerOpeningAt = null;
        const previous = this.activeScope;
        this.activeScope = scope;
        if (scope === document.body && this.video() && !this.overlay) {
            if (!this.originalPlayerRequest) this.webPlayer.restoreFromOriginal();
            this.scopeHistory = [];
            this.setFocus(null);
            return;
        }
        const restoreIndex = this.scopeHistory.map((entry) => entry.scope).lastIndexOf(scope);
        if (restoreIndex >= 0) {
            const restore = this.scopeHistory[restoreIndex].focused;
            this.scopeHistory.splice(restoreIndex);
            this.setFocus(restore && isNavigable(restore) ? restore : null);
            return;
        }
        if (this.pendingScopeTrigger) this.scopeOpeners.set(scope, this.pendingScopeTrigger);
        this.scopeHistory.push({ scope: previous, focused: this.focused });
        this.pendingScopeTrigger = null;
        if (this.scopeHistory.length > 20) this.scopeHistory.shift();
        const targets = this.candidates();
        const episodes = horizontalPlayerEpisodeScope(scope);
        const remembered = episodes ? this.playerEpisodeFocus.get(episodes) : undefined;
        const tab = this.webPlayer.selectedTab;
        const saved = tab ? this.playerTabFocus.get(tab) : undefined;
        const previousFocus = saved ? targets.find(target => target === saved.element)
            ?? targets.find(target => signature(target) === saved.signature) : null;
        const selected = (episodes ? targets.find(element => remembered && signature(element) === remembered)
            ?? targets.find(element => element.dataset.fntvEpisodeCurrent === 'true' || element.classList.contains('cursor-default')) : null)
            ?? previousFocus ?? (scope === this.trackPresentation.scope
            ? targets.find(element => element.hasAttribute('data-fntv-track-row')
                || element.hasAttribute('data-fntv-track-adjustment') || element.dataset.fntvTrackAction === 'add') : null)
            ?? (scope.matches('[data-fntv-player-speed="true"]')
            ? [...targets].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] : null)
            ?? targets.find(element => remembered && signature(element) === remembered)
            ?? targets.find(element => element.matches('[aria-selected="true"], [aria-checked="true"]')
                || (episodes && (element.classList.contains('cursor-default') || element.dataset.fntvEpisodeCurrent === 'true')));
        this.setFocus(selected ?? targets[0] ?? null);
    }

    private ensureFocus(): HTMLElement | null {
        if (this.pendingEpisodeGroup) return this.restoreEpisodeGroupFocus();
        if (this.pendingEpisodeFocus) return this.restoreEpisodeContentFocus();
        if (this.pendingFocus) {
            const saved = this.pendingFocus;
            for (const position of saved.scrollPositions) {
                const scroller = position.element.isConnected ? position.element
                    : document.querySelector<HTMLElement>(position.selector);
                if (!scroller || scroller.className !== position.className) continue;
                if (Math.abs(scroller.scrollLeft - position.left) > 1 || Math.abs(scroller.scrollTop - position.top) > 1) {
                    scroller.scrollTo({ left: position.left, top: position.top, behavior: 'instant' });
                    this.scheduleRefresh();
                }
            }
            const candidates = this.candidates();
            const restored = candidates.find((element) => element === saved.element || signature(element) === saved.signature);
            if (restored) {
                this.pendingFocus = null;
                this.setFocus(restored);
                return restored;
            }
            // The saved item may not exist until its virtualized viewport has
            // rendered. A fallback focus would scroll that viewport away again.
            return null;
        }
        const candidates = this.candidates();
        const episodes = horizontalPlayerEpisodeScope(this.activeScope);
        if (episodes) {
            if (this.focused && isNavigable(this.focused) && candidates.includes(this.focused)) return this.focused;
            const remembered = this.playerEpisodeFocus.get(episodes);
            const preferred = candidates.find(element => remembered && signature(element) === remembered)
                ?? candidates.find(element => element.classList.contains('cursor-default') || element.dataset.fntvEpisodeCurrent === 'true');
            if (preferred) {
                this.setFocus(preferred);
                return preferred;
            }
        }
        if (this.focused && isNavigable(this.focused) && candidates.includes(this.focused)) return this.focused;
        const tab = this.webPlayer.selectedTab;
        const saved = tab && this.webPlayer.element.dataset.layer === 'original' ? this.playerTabFocus.get(tab) : undefined;
        const remembered = saved ? candidates.find(element => element === saved.element)
            ?? candidates.find(element => signature(element) === saved.signature) : null;
        if (remembered) {
            this.setFocus(remembered);
            return remembered;
        }
        const active = document.activeElement;
        const previous = this.focused;
        const replaced = previous
            ? candidates.find((element) => signature(element) === signature(previous))
            : undefined;
        const visible = candidates.filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
        });
        const semantic = this.activeScope === document.body && collectTvTargets(document.body, isNavigable) !== null;
        const preferred = (semantic ? preferredTvTarget(candidates) : null)
            ?? visible.find((element) => isTextControl(element))
            ?? visible.find((element) => element.matches('[aria-selected="true"], [data-item-guid], [data-item_guid]'));
        const candidate = active instanceof HTMLElement && candidates.includes(active)
            ? active
            : replaced ?? preferred ?? visible[0] ?? candidates[0];
        this.setFocus(candidate ?? null);
        return this.focused;
    }

    private setFocus(element: HTMLElement | null): void {
        // Virtualized lists may clone a focused node including its data attributes.
        for (const marked of Array.from(document.querySelectorAll<HTMLElement>('[data-fntv-gamepad-focus="true"]'))) {
            if (marked !== element) marked.removeAttribute('data-fntv-gamepad-focus');
        }
        if (this.focused === element) return;
        this.cancelEpisodeGroupTimer();
        const previous = this.focused;
        previous?.removeAttribute('data-fntv-gamepad-focus');
        const owner = this.settingsPresentation.scope ?? this.qualityPresentation.scope;
        const settingsTransition = owner && this.activeScope === owner;
        if (!settingsTransition && previous !== this.scopeOpeners.get(this.activeScope)) {
            previous?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: element }));
            previous?.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: element }));
        }
        this.focused = element;
        if (!element) return;
        const tab = this.webPlayer.selectedTab;
        if (tab && this.webPlayer.element.dataset.layer === 'original'
            && (this.activeScope === this.settingsPresentation.scope || this.activeScope === this.qualityPresentation.scope
                || this.activeScope === this.trackPresentation.scope
                || this.activeScope.matches('[data-player-popper-content="true"], [data-fntv-player-speed="true"]'))) {
            this.playerTabFocus.set(tab, { element, signature: signature(element) });
        }
        const episodes = horizontalPlayerEpisodeScope(this.activeScope);
        if (episodes && element.matches('[data-fntv-player-episode="true"], [data-fntv-episode-number="true"]')) {
            this.playerEpisodeFocus.set(episodes, signature(element));
            const position = horizontalPlayerEpisodePosition(element) ?? playerEpisodeNumberPosition(element);
            if (position) this.playerEpisodeIndex.set(episodes, position.index);
        }
        element.dataset.fntvGamepadFocus = 'true';
        element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        if (!element.hasAttribute('tabindex') && !element.matches('a, button, input, textarea, select')) element.tabIndex = -1;
        element.focus({ preventScroll: true });
        const rect = element.getBoundingClientRect();
        const init: MouseEventInit = { bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
        if (!settingsTransition && !tvTargetOpensOnHover(element) && !originalPlayerOpensOnHover(element)) {
            element.dispatchEvent(new MouseEvent('mouseover', { ...init, relatedTarget: previous }));
            element.dispatchEvent(new MouseEvent('mouseenter', { ...init, bubbles: false, relatedTarget: previous }));
            element.dispatchEvent(new MouseEvent('mousemove', init));
        }
        if (this.activeScope === document.body) {
            this.rememberFocus();
            this.tvNavigation.remember(element, this.candidates(), this.currentRoute);
        }
        this.settingsPresentation.handleFocus(element);
        this.qualityPresentation.handleFocus(element);
        this.trackPresentation.handleFocus(element);
        if (episodes && element.matches('[data-fntv-episode-group="true"]') && !isPlayerEpisodeGroupSelected(element)) {
            const route = this.currentRoute;
            this.episodeGroupTimer = setTimeout(() => {
                this.episodeGroupTimer = null;
                if (this.disposed || this.currentRoute !== route || this.focused !== element || !isNavigable(element)
                    || horizontalPlayerEpisodeScope(this.activeScope) !== episodes || isPlayerEpisodeGroupSelected(element)) return;
                element.click();
                this.scheduleRefresh();
            }, 150);
        }
    }

    private moveQuality(focused: HTMLElement, direction: Direction): void {
        const targets = this.candidates();
        const categories = targets.filter(target => target.matches('[data-fntv-quality-category]'));
        const navigation = focused.closest('[data-fntv-quality-navigation]');
        const source = this.qualityPresentation.sourceScope();
        const columns = Array.from(source?.querySelector('[data-fntv-quality-columns]')?.children ?? []);
        const options = this.qualityPresentation.pending ? [] : [...new Set(targets
            .map(target => target.closest<HTMLElement>('[data-fntv-quality-option]'))
            .filter((target): target is HTMLElement => target !== null))]
            .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top);
        const groups = columns.length ? columns.map(column => options.filter(option => column.contains(option))) : [options];
        const current = focused.closest<HTMLElement>('[data-fntv-quality-option]') ?? focused;
        const columnIndex = groups.findIndex(group => group.includes(current));
        const group = navigation ? categories : groups[columnIndex] ?? [];
        const preferred = (items: HTMLElement[]): HTMLElement =>
            items.find(item => item.dataset.fntvQualitySelected === 'true') ?? items[0] ?? focused;
        if (direction === 'up' || direction === 'down') {
            const index = group.indexOf(current);
            const next = group[index + (direction === 'up' ? -1 : 1)];
            if (next) this.setFocus(next);
            else if (direction === 'up' && index === 0) {
                this.webPlayer.restoreFromOriginal();
                this.setFocus(null);
                this.refreshScope();
            }
            return;
        }
        if (direction === 'left') {
            if (!navigation) {
                const previous = columnIndex > 0 ? preferred(groups[columnIndex - 1])
                    : categories.find(category => category.getAttribute('aria-selected') === 'true') ?? categories[0];
                this.setFocus(previous ?? focused);
            }
            return;
        }
        const next = navigation ? groups[0] : groups[columnIndex + 1];
        if (next?.length) this.setFocus(preferred(next));
    }

    private moveTracks(focused: HTMLElement | null, direction: Direction): void {
        const scope = this.trackPresentation.scope;
        if (!scope) return;
        const leave = (): void => {
            this.webPlayer.restoreFromOriginal();
            this.setFocus(null);
            this.refreshScope();
        };
        const targets = this.candidates();
        const categories = targets.filter(target => target.matches('[data-fntv-track-category]'));
        const navigation = focused?.closest('[data-fntv-track-navigation]');
        if (navigation) {
            const index = focused ? categories.indexOf(focused) : -1;
            if (direction === 'up' || direction === 'down') {
                const next = categories[index + (direction === 'up' ? -1 : 1)];
                if (next) this.setFocus(next);
                else if (direction === 'up' && index === 0) leave();
            } else if (direction === 'right') {
                const adjusting = focused?.dataset.fntvTrackCategory === 'adjust';
                const content = targets.filter(target => adjusting
                    ? target.hasAttribute('data-fntv-track-adjustment')
                    : target.hasAttribute('data-fntv-track-row') || target.dataset.fntvTrackAction === 'add');
                this.setFocus(content.find(target => target.dataset.fntvTrackSelected === 'true') ?? content[0] ?? focused);
            }
            return;
        }
        const row = focused?.closest<HTMLElement>('[data-fntv-track-row]') ?? focused;
        const list = targets.filter(target => target.hasAttribute('data-fntv-track-row')
            || target.hasAttribute('data-fntv-track-adjustment') || target.dataset.fntvTrackAction === 'add')
            .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top);
        if (direction === 'left' && categories.length) {
            if (focused && row !== focused) this.setFocus(row);
            else this.setFocus(categories.find(target => target.getAttribute('aria-selected') === 'true') ?? categories[0]);
        } else if (direction === 'right' && row && categories.length) {
            const actions = targets.filter(target => target !== row && row.contains(target));
            if (actions[0]) this.setFocus(actions[0]);
        } else if (direction === 'up' || direction === 'down') {
            const index = row ? list.indexOf(row) : -1;
            const next = list[index + (direction === 'up' ? -1 : 1)];
            if (next) this.setFocus(next);
            else if (direction === 'up' && index <= 0) leave();
        }
    }

    private move(direction: Direction): void {
        const focused = this.ensureFocus();
        if (this.activeScope === this.trackPresentation.scope) {
            this.moveTracks(focused, direction);
            return;
        }
        if (!focused) return;
        if (this.activeScope.matches('[data-fntv-player-speed="true"]')) {
            if (direction === 'left' || direction === 'right') return;
            const rows = this.candidates().sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
            const index = rows.indexOf(focused);
            const next = rows[index + (direction === 'up' ? -1 : 1)];
            if (next) this.setFocus(next);
            else if (direction === 'up' && index === 0) {
                this.webPlayer.restoreFromOriginal();
                this.setFocus(null);
                this.refreshScope();
            }
            return;
        }
        if (this.activeScope === this.qualityPresentation.scope) {
            this.moveQuality(focused, direction);
            return;
        }
        if (this.activeScope === this.settingsPresentation.scope) {
            const navigation = focused.closest('[data-fntv-settings-navigation]');
            if (direction === 'up' || direction === 'down') {
                const targets = this.candidates();
                const categories = targets.filter(element => element.matches('[data-fntv-settings-category]'));
                if (navigation) {
                    const index = categories.indexOf(focused);
                    const next = categories[index + (direction === 'up' ? -1 : 1)];
                    if (next) this.setFocus(next);
                    else if (direction === 'up' && index === 0) {
                        this.webPlayer.restoreFromOriginal();
                        this.setFocus(null);
                        this.refreshScope();
                    }
                } else {
                    const autoplay = direction === 'up' && focused.dataset.fntvSettingsTime === '0'
                        ? this.settingsPresentation.autoplayFocusTarget() : null;
                    if (autoplay && isNavigable(autoplay)) {
                        this.setFocus(autoplay);
                        return;
                    }
                    const next = findDirectionalItem(focused.getBoundingClientRect(), targets
                        .filter(element => element !== focused && !element.closest('[data-fntv-settings-navigation]'))
                        .map(element => ({ value: element, rect: element.getBoundingClientRect() })), direction);
                    if (next) this.setFocus(next);
                    else if (direction === 'up') {
                        this.webPlayer.restoreFromOriginal();
                        this.setFocus(null);
                        this.refreshScope();
                    }
                }
                return;
            }
            if (direction === 'left' && !navigation) {
                this.setFocus(this.activeScope.querySelector<HTMLElement>('[data-fntv-settings-category][aria-selected="true"]'));
                return;
            }
            if (direction === 'right' && navigation) {
                const content = this.candidates().filter(element => !this.activeScope.contains(element)
                    || !element.closest('[data-fntv-settings-navigation]'));
                const selected = content.find(element => element.matches('[aria-selected="true"], [aria-checked="true"], [data-fntv-settings-selected="true"]'));
                this.setFocus(selected ?? content[0] ?? focused);
                return;
            }
        }
        const episodeScope = horizontalPlayerEpisodeScope(this.activeScope);
        if (episodeScope) {
            this.moveEpisodes(episodeScope, focused, direction);
            return;
        }
        if (focused.matches('[role="slider"], input[type="range"]') && (direction === 'left' || direction === 'right')) {
            if (focused instanceof HTMLInputElement) {
                const delta = Number(focused.step) || 1;
                const next = Number(focused.value) + (direction === 'left' ? -delta : delta);
                focused.value = String(Math.max(Number(focused.min) || 0, Math.min(Number(focused.max) || 100, next)));
                focused.dispatchEvent(new Event('input', { bubbles: true }));
                focused.dispatchEvent(new Event('change', { bubbles: true }));
            } else emitKey(focused, direction === 'left' ? 'ArrowLeft' : 'ArrowRight');
            return;
        }
        const targets = this.candidates();
        const tvNext = this.activeScope === document.body
            ? this.tvNavigation.move(focused, targets, direction, this.currentRoute) : undefined;
        if (tvNext !== undefined) {
            if (tvNext) this.setFocus(tvNext);
            return;
        }
        const next = findDirectionalItem(focused.getBoundingClientRect(), targets
            .filter((element) => element !== focused)
            .map((element) => ({ value: element, rect: element.getBoundingClientRect() })), direction);
        if (next) this.setFocus(next);
    }

    private confirm(): void {
        const focused = this.ensureFocus();
        if (!focused) return;
        const skipTime = getSkipTimeTarget(focused);
        if (skipTime) {
            this.showSkipTimeEditor(skipTime);
            return;
        }
        if (isTvHeaderSearchButton(focused)) {
            this.openHeaderSearch(focused);
            return;
        }
        if (isTextControl(focused)) {
            this.showKeyboard(focused);
            return;
        }
        if (focused instanceof HTMLSelectElement) {
            this.showSelect(focused);
            return;
        }
        this.rememberFocus();
        this.pendingScopeTrigger = focused;
        if (!activateOriginalPlayerTarget(focused) && !activateTvTarget(focused)) focused.click();
        this.scheduleRefresh();
    }

    private cancelEpisodeGroupTimer(): void {
        if (this.episodeGroupTimer) clearTimeout(this.episodeGroupTimer);
        this.episodeGroupTimer = null;
    }

    private focusEpisodeHeader(scope: HTMLElement, focused: HTMLElement): void {
        const targets = playerEpisodeHeaderTargets(scope, isNavigable);
        if (!targets.length) {
            this.webPlayer.restoreFromOriginal();
            this.setFocus(null);
            this.refreshScope();
            return;
        }
        const groups = targets.filter(target => target.matches('[data-fntv-episode-group="true"]'));
        const center = (element: HTMLElement): number => {
            const rect = element.getBoundingClientRect();
            return rect.left + rect.width / 2;
        };
        const preferred = groups.length
            ? [...targets].sort((left, right) => Math.abs(center(left) - center(focused)) - Math.abs(center(right) - center(focused)))[0]
            : targets.find(target => target.getAttribute('aria-selected') === 'true') ?? targets[0];
        this.setFocus(preferred);
    }

    private moveEpisodes(scope: HTMLElement, focused: HTMLElement, direction: Direction): void {
        const headers = playerEpisodeHeaderTargets(scope, isNavigable);
        if (headers.includes(focused)) {
            if (direction === 'up') {
                this.webPlayer.restoreFromOriginal();
                this.setFocus(null);
                this.refreshScope();
            } else if (direction === 'down') {
                if (focused.matches('[data-fntv-episode-group="true"]')) {
                    this.cancelEpisodeGroupTimer();
                    this.pendingEpisodeGroup = { scope, group: focused, direction: 'down', stage: 'selection', deadline: performance.now() + 3000 };
                    if (!isPlayerEpisodeGroupSelected(focused)) focused.click();
                    this.scheduleRefresh();
                } else this.focusEpisodeContent(scope);
            } else {
                const ordered = [...headers].sort((left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left);
                const next = ordered[ordered.indexOf(focused) + (direction === 'left' ? -1 : 1)];
                if (next) this.setFocus(next);
            }
            return;
        }
        const numeric = scope.dataset.fntvEpisodeView === 'numbers';
        const numberPosition = numeric ? playerEpisodeNumberPosition(focused) : null;
        const position = numberPosition ?? horizontalPlayerEpisodePosition(focused);
        if (direction === 'up' && (!numeric || position && position.index < (numberPosition?.columns ?? 1))) {
            this.focusEpisodeHeader(scope, focused);
            return;
        }
        if (!position || !numeric && direction === 'down') return;
        if (direction === 'left' || direction === 'right') {
            const atBoundary = direction === 'left' ? position.index === 0 : position.index === position.count - 1;
            const group = atBoundary ? adjacentPlayerEpisodeGroup(scope, direction) : null;
            if (group) {
                this.pendingEpisodeGroup = { scope, group, direction, stage: 'selection', deadline: performance.now() + 3000 };
                this.setFocus(null);
                group.click();
                this.scheduleRefresh();
                return;
            }
        }
        const columns = numberPosition?.columns ?? 1;
        const delta = direction === 'left' ? -1 : direction === 'right' ? 1 : direction === 'up' ? -columns : columns;
        const index = Math.min(position.count - 1, Math.max(0, position.index + delta));
        if (index === position.index) return;
        this.focusEpisodeContent(scope, index);
    }

    private focusEpisodeContent(scope: HTMLElement, requestedIndex?: number): void {
        const numeric = scope.dataset.fntvEpisodeView === 'numbers';
        const content = numeric ? playerEpisodeNumberTargets(scope, isNavigable) : horizontalPlayerEpisodeTargets(scope, isNavigable) ?? [];
        const remembered = this.playerEpisodeFocus.get(scope);
        const preferred = content.find(target => remembered && signature(target) === remembered)
            ?? content.find(target => target.dataset.fntvEpisodeCurrent === 'true' || target.classList.contains('cursor-default'));
        const position = preferred ? numeric ? playerEpisodeNumberPosition(preferred) : horizontalPlayerEpisodePosition(preferred) : null;
        const index = requestedIndex ?? position?.index ?? this.playerEpisodeIndex.get(scope) ?? 0;
        this.pendingEpisodeFocus = { scope, mode: numeric ? 'numbers' : 'cards', index, deadline: performance.now() + 3000 };
        this.restoreEpisodeContentFocus();
    }

    private restoreEpisodeContentFocus(): HTMLElement | null {
        const pending = this.pendingEpisodeFocus;
        if (!pending) return null;
        if (!pending.scope.isConnected || horizontalPlayerEpisodeScope(this.activeScope) !== pending.scope
            || pending.scope.dataset.fntvEpisodeView !== pending.mode || performance.now() > pending.deadline) {
            this.pendingEpisodeFocus = null;
            return null;
        }
        const numeric = pending.mode === 'numbers';
        const content = numeric ? playerEpisodeNumberTargets(pending.scope, isNavigable)
            : horizontalPlayerEpisodeTargets(pending.scope, isNavigable) ?? [];
        const positions = content.map(element => ({ element, position: numeric ? playerEpisodeNumberPosition(element) : horizontalPlayerEpisodePosition(element) }));
        const referenceItem = positions.find(item => item.position);
        const reference = referenceItem?.position;
        if (!reference || !referenceItem) {
            this.scheduleRefresh();
            return null;
        }
        pending.index = Math.min(reference.count - 1, Math.max(0, pending.index));
        const target = positions.find(item => item.position?.index === pending.index)?.element;
        if (target) {
            this.pendingEpisodeFocus = null;
            this.setFocus(target);
            return target;
        }
        const grid = numeric ? playerEpisodeNumberPosition(referenceItem.element) : null;
        const top = grid ? Math.floor(pending.index / grid.columns) * grid.rowHeight : pending.index * 108;
        reference.scroller.scrollTo({ top, behavior: 'instant' });
        this.scheduleRefresh();
        return null;
    }

    private restoreEpisodeGroupFocus(): HTMLElement | null {
        const pending = this.pendingEpisodeGroup;
        if (!pending) return null;
        if (!pending.scope.isConnected || !pending.group.isConnected
            || horizontalPlayerEpisodeScope(this.activeScope) !== pending.scope) {
            this.pendingEpisodeGroup = null;
            return null;
        }
        if (performance.now() > pending.deadline) {
            this.pendingEpisodeGroup = null;
            this.showStatus('选集分组尚未就绪，请重试');
            return null;
        }
        if (!isPlayerEpisodeGroupSelected(pending.group)) {
            this.scheduleRefresh();
            return null;
        }
        if (pending.stage === 'selection') {
            // Let the source commit the new group and run its scrollTo(0, 0) effect.
            pending.stage = 'reset';
            this.scheduleRefresh();
            return null;
        }
        if (pending.direction === 'down') {
            this.pendingEpisodeGroup = null;
            const content = pending.scope.dataset.fntvEpisodeView === 'numbers'
                ? playerEpisodeNumberTargets(pending.scope, isNavigable) : horizontalPlayerEpisodeTargets(pending.scope, isNavigable) ?? [];
            const current = content.find(target => target.dataset.fntvEpisodeCurrent === 'true' || target.classList.contains('cursor-default'));
            const position = current ? horizontalPlayerEpisodePosition(current) ?? playerEpisodeNumberPosition(current) : null;
            this.focusEpisodeContent(pending.scope, position?.index ?? 0);
            return this.focused;
        }
        const cards = horizontalPlayerEpisodeTargets(pending.scope, isNavigable) ?? playerEpisodeNumberTargets(pending.scope, isNavigable);
        const first = cards[0];
        const position = first ? horizontalPlayerEpisodePosition(first) ?? playerEpisodeNumberPosition(first) : null;
        if (!position) {
            this.scheduleRefresh();
            return null;
        }
        if (pending.stage === 'reset') {
            if (position.scroller.scrollTop > 1) {
                this.scheduleRefresh();
                return null;
            }
            pending.stage = 'edge';
        }
        const targetIndex = pending.direction === 'left' ? position.count - 1 : 0;
        const target = cards.find(card => (horizontalPlayerEpisodePosition(card) ?? playerEpisodeNumberPosition(card))?.index === targetIndex);
        if (!target) {
            position.scroller.scrollTo({ top: pending.direction === 'left' ? position.scroller.scrollHeight : 0, behavior: 'instant' });
            this.scheduleRefresh();
            return null;
        }
        this.pendingEpisodeGroup = null;
        this.setFocus(target);
        return target;
    }

    private back(): void {
        if (this.overlay) {
            this.closeOverlay();
            return;
        }
        const playerPanel = this.activeScope === this.settingsPresentation.scope
            || this.activeScope === this.qualityPresentation.scope
            || this.activeScope.matches('[data-fntv-track-owner], [data-player-popper-content="true"], [data-fntv-player-speed="true"]');
        if (playerPanel && this.video() && this.webPlayer.element.dataset.layer === 'original') {
            this.webPlayer.close();
            this.refreshPlayerPresentations();
            this.scopeHistory = [];
            this.setFocus(null);
            this.refreshScope();
            return;
        }
        if (this.activeScope !== document.body) {
            const scope = this.activeScope;
            if (closeTvTransientScope(scope)) {
                setTimeout(() => this.scheduleRefresh(), 160);
                return;
            }
            const close = this.candidates(scope).find((element) =>
                /^(关闭|取消|返回|收起筛选|收起|close|cancel|back|collapse)(?:\s|$)/i.test(label(element))
                || /关闭|取消|close|dismiss/i.test(element.getAttribute('aria-label') ?? '')
                || element.matches('.semi-modal-close, .semi-sidesheet-close, [class*="close-button"], [class*="close-btn"]'));
            if (close) close.click();
            else {
                emitKey(this.focused ?? scope, 'Escape');
                const opener = this.scopeOpeners.get(scope);
                const previous = this.scopeHistory.at(-1)?.focused;
                const trigger = opener ?? (previous?.matches('button, [aria-haspopup], .semi-select-selection') ? previous : null);
                setTimeout(() => {
                    if (!this.disposed && isNavigable(scope) && trigger?.isConnected && !scope.contains(trigger)) trigger.click();
                }, 60);
            }
            this.scheduleRefresh();
            return;
        }
        if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => this.showStatus('网页全屏尚未退出，请通过播放菜单返回'));
            return;
        }
        const focused = this.focused;
        if (focused && document.activeElement === focused && isTextControl(focused)) focused.blur();
        const path = window.location.pathname.replace(/\/$/, '');
        const hash = window.location.hash.replace(/^#\/?/, '');
        const root = ['', '/', '/v', '/v/home', '/v/login'].includes(path)
            && ['', 'home', 'login', '/'].includes(hash);
        if (!root && window.history.length > 1) {
            this.rememberFocus();
            window.history.back();
            return;
        }
        const backButton = this.candidates(document.body).find((element) =>
            /^(返回|返回上一级|back)$/i.test(label(element)));
        if (!root && backButton) {
            backButton.click();
            return;
        }
        const targets = this.candidates();
        const first = this.tvNavigation.firstRow(targets, this.currentRoute);
        if (first && this.focused && !this.tvNavigation.isFirstRow(this.focused, targets)) {
            this.setFocus(first);
            this.rootBackAt = 0;
            return;
        }
        const now = performance.now();
        if (root && first) {
            if (this.rootBackAt && now - this.rootBackAt < 2000) this.options.sendCommand('quit');
            else {
                this.rootBackAt = now;
                this.showStatus('再按一次 B 退出客户端');
            }
        } else this.showExitConfirmation();
    }

    private changeTab(offset: number): void {
        const tabs = this.candidates().filter((element) => classifyTvTarget(element) === 'tab');
        if (!tabs.length) return;
        let index = tabs.findIndex((element) => element.getAttribute('aria-selected') === 'true'
            || element.matches('.semi-tabs-tab-active'));
        if (index < 0) index = tabs.indexOf(this.focused ?? tabs[0]);
        const next = tabs[(Math.max(index, 0) + offset + tabs.length) % tabs.length];
        this.setFocus(next);
        if (!activateTvTarget(next)) next.click();
    }

    private search(): void {
        if (this.keyboard) return;
        const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input')).filter(isNavigable);
        const input = inputs.find((element) => isTextControl(element)
            && (element.type === 'search' || /搜索|search/i.test([element.placeholder, label(element)].join(' '))));
        if (input) {
            this.showKeyboard(input);
            return;
        }
        const headerSearch = tvHeaderSearchButton(document.body);
        if (headerSearch && isNavigable(headerSearch)) {
            this.setFocus(headerSearch);
            this.openHeaderSearch(headerSearch);
            return;
        }
        const searchAction = tvContextActions(document.body, this.focused, isNavigable)
            .find((action) => /^(搜索|search)$/i.test(action.label));
        const button = this.rawCandidates(document.body).find((element) => /搜索|search/i.test(label(element)))
            ?? searchAction?.element;
        if (button) {
            this.setFocus(button);
            button.click();
            this.scheduleRefresh();
        } else this.showStatus('当前页面没有可用的搜索入口');
    }

    private openHeaderSearch(trigger: HTMLElement): void {
        const header = trigger.closest<HTMLElement>(HEADER_SELECTOR);
        if (!header) return;
        this.pendingHeaderSearch = { header, route: window.location.href, deadline: performance.now() + 1500, closing: false };
        this.pendingScopeTrigger = trigger;
        trigger.click();
        this.scheduleRefresh();
    }

    private refreshHeaderSearch(): boolean {
        const pending = this.pendingHeaderSearch;
        if (!pending) return false;
        if (!pending.header.isConnected || window.location.href !== pending.route || this.overlay
            || performance.now() > pending.deadline) {
            this.pendingHeaderSearch = null;
            return false;
        }
        const input = tvHeaderSearchInput(pending.header, isNavigable);
        if (input) {
            this.pendingHeaderSearch = null;
            if (pending.closing) {
                emitKey(input, 'Escape');
                this.scheduleRefresh();
                return false;
            }
            this.setFocus(input);
            this.showKeyboard(input);
            return true;
        }
        this.scheduleRefresh();
        return false;
    }

    private createOverlay(title: string, host = overlayHost()): HTMLElement {
        if (this.overlay) this.closeOverlay();
        this.overlayTrigger = this.focused;
        const overlay = document.createElement('div');
        overlay.className = 'fntv-gamepad-overlay';
        overlay.id = 'fntv-gamepad-dialog';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', title);
        const panel = document.createElement('div');
        panel.className = 'fntv-gamepad-panel';
        overlay.appendChild(panel);
        this.overlay = overlay;
        host.appendChild(overlay);
        this.activeScope = overlay;
        return panel;
    }

    private closeOverlay(): void {
        this.skipTimeEditor?.dispose();
        this.skipTimeEditor = null;
        this.keyboard?.dispose();
        this.keyboard = null;
        this.overlay?.remove();
        this.overlay = null;
        this.activeScope = this.topScope();
        const restore = this.overlayTrigger;
        this.overlayTrigger = null;
        this.setFocus(restore && isNavigable(restore) ? restore : null);
        this.ensureFocus();
    }

    private showSkipTimeEditor(target: SkipTimeTarget): void {
        const panel = this.createOverlay('跳过片头片尾', target.host);
        this.overlay?.setAttribute('data-fntv-gamepad-ui', 'true');
        this.skipTimeEditor = new SkipTimeEditor(target, panel,
            restore => {
                this.overlayTrigger = restore ? this.settingsPresentation.targetForInput(restore) ?? restore : null;
                this.closeOverlay();
                if (!restore) {
                    closeOriginalPlayerScope(target.host);
                    this.webPlayer.restoreFromOriginal();
                    this.setFocus(null);
                    this.scheduleRefresh();
                }
            }, element => this.setFocus(element));
    }

    private menuButton(panel: HTMLElement, text: string, action: () => void): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', action);
        panel.appendChild(button);
        return button;
    }

    private titledPanel(title: string): HTMLElement {
        const panel = this.createOverlay(title);
        const heading = document.createElement('h2');
        heading.textContent = title;
        panel.appendChild(heading);
        return panel;
    }

    private showMenu(): void {
        if (this.video()) {
            if (this.overlay) this.closeOverlay();
            this.webPlayer.handleAction('menu');
            return;
        }
        const previous = this.focused;
        const actions = tvContextActions(document.body, previous, isNavigable);
        const panel = this.titledPanel('手柄菜单');
        const buttons = document.createElement('div');
        buttons.className = 'fntv-gamepad-menu';
        panel.appendChild(buttons);
        for (const action of actions) {
            this.menuButton(buttons, action.label, () => {
                this.closeOverlay();
                this.pendingScopeTrigger = action.element;
                if (!activateTvTarget(action.element)) action.element.click();
                this.scheduleRefresh();
            });
        }
        this.menuButton(buttons, '全屏 / 窗口', () => {
            this.options.sendCommand('fullscreen');
            this.closeOverlay();
        });
        if (isTextControl(previous)) this.menuButton(buttons, '屏幕键盘', () => this.showKeyboard(previous));
        this.menuButton(buttons, '按键说明', () => this.showHelp());
        this.menuButton(buttons, '退出客户端', () => this.showExitConfirmation());
        this.setFocus(this.candidates()[0] ?? null);
    }

    private showHelp(): void {
        const panel = this.titledPanel('手柄操作');
        const text = document.createElement('p');
        text.className = 'fntv-gamepad-help';
        text.textContent = '方向键 / 左摇杆　横向选片，纵向换行\nA　打开当前项目 / 确认\nB　关闭弹层 / 返回上一页\nY　搜索\nLB / RB　切换分类，播放时上一集 / 下一集\nSTART　当前影片操作 / 筛选与排序\n\n播放时向下显示进度，再向下进入功能标签。A 暂停 / 继续，左右预览进度，松开方向后跳转。\n播放控制保留原有字幕、音轨、清晰度、倍速和选集入口。\n右摇杆上下调节音量，也可使用 RT + 上下。\n中文键盘可逐字拼音选字，字母 v 对应 ü。\n键鼠随时可用，Home 键由 Steam 处理。';
        panel.appendChild(text);
        this.setFocus(this.menuButton(panel, '返回', () => this.closeOverlay()));
    }

    private showExitConfirmation(): void {
        const panel = this.titledPanel('退出客户端？');
        const description = document.createElement('p');
        description.textContent = '退出后可继续在 Steam 大屏选择游戏或应用。';
        panel.appendChild(description);
        const buttons = document.createElement('div');
        buttons.className = 'fntv-gamepad-menu';
        panel.appendChild(buttons);
        this.setFocus(this.menuButton(buttons, '继续使用', () => this.closeOverlay()));
        this.menuButton(buttons, '退出', () => this.options.sendCommand('quit'));
    }

    private showKeyboard(target: TextControl): void {
        const panel = this.createOverlay('屏幕键盘');
        const boundary = panel.parentElement;
        if (boundary) {
            boundary.dataset.fntvGamepadUi = 'true';
            for (const type of ['click', 'pointerdown', 'pointerup']) {
                boundary.addEventListener(type, event => event.stopPropagation());
            }
        }
        this.overlayTrigger = target;
        this.keyboard = new ControllerKeyboard(target, panel, () => this.closeOverlay(), (element) => this.setFocus(element));
    }

    private showSelect(target: HTMLSelectElement): void {
        const panel = this.titledPanel(target.getAttribute('aria-label') ?? '选择');
        for (const option of Array.from(target.options)) {
            if (option.disabled || option.hidden) continue;
            const button = this.menuButton(panel, option.text, () => {
                target.value = option.value;
                target.dispatchEvent(new Event('change', { bubbles: true }));
                this.closeOverlay();
            });
            if (option.selected) this.setFocus(button);
        }
        this.ensureFocus();
    }

    private video(): HTMLVideoElement | null {
        return Array.from(document.querySelectorAll('video')).find((video) => {
            if (!isNavigable(video)) return false;
            const rect = video.getBoundingClientRect();
            return rect.width > window.innerWidth * 0.4 && rect.height > 120;
        }) ?? null;
    }

    private originalPlayerControls(): Map<WebPlayerTab, HTMLElement> {
        const available: WebPlayerTab[] = ['选集', '清晰度', '字幕', '音轨', '倍速', '设置'];
        // Original controls keep their layout while the player auto-hides them.
        // Their original handlers can still open the React portal from that state.
        const mounted = (element: HTMLElement): boolean => {
            if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"], :disabled, [aria-disabled="true"]')) return false;
            const rect = element.getBoundingClientRect();
            return rect.width > 1 && rect.height > 1;
        };
        const candidates = collectOriginalPlayerTargets(document.body, mounted) ?? this.rawCandidates(document.body);
        const result = new Map<WebPlayerTab, HTMLElement>();
        for (const tab of available) {
            const control = candidates.find((element) => {
                if (element.closest('[data-fntv-gamepad-ui="true"], #fntv-gamepad-dialog, [data-player-popper-content="true"]')) return false;
                const name = originalPlayerControlLabel(element) ?? label(element);
                return name === tab || tab === '设置' && name === '播放设置';
            });
            if (control) result.set(tab, control);
        }
        const settings = result.get('设置');
        if (settings && !result.has('音轨')) result.set('音轨', settings);
        return new Map(available.filter(tab => result.has(tab)).map(tab => [tab, result.get(tab) as HTMLElement]));
    }

    private openOriginalPlayer(tab: WebPlayerTab): boolean {
        const control = this.originalPlayerControls().get(tab);
        if (!control) return false;
        if (this.originalPlayerRequest?.tab === tab) {
            this.scheduleRefresh();
            return true;
        }
        const mounted = this.mountedPlayerScopes().find(scope => this.playerScopeMatches(scope, tab));
        if (this.openedOriginalPlayerTab === tab && mounted
            && (tab !== '倍速' || this.speedPresentation.isReady(mounted))) {
            keepOriginalPlayerScopeOpen(mounted);
            this.scheduleRefresh();
            return true;
        }
        this.cancelOriginalPlayerOpen();
        const request: PendingOriginalPlayerOpen = {
            control, tab, route: window.location.href, video: this.video(), deadline: performance.now() + 2400,
            activated: false,
        };
        this.originalPlayerRequest = request;
        this.originalPlayerOpeningAt = null;
        this.deliverOriginalPlayerOpen(request);
        return true;
    }

    private deliverOriginalPlayerOpen(request: PendingOriginalPlayerOpen): void {
        if (this.originalPlayerRequest !== request) return;
        this.originalPlayerRequestTimer = null;
        if (this.disposed || window.location.href !== request.route
            || this.video() !== request.video || this.webPlayer.selectedTab !== request.tab) {
            this.cancelOriginalPlayerOpen();
            return;
        }
        for (const scope of this.closingOriginalPlayerScopes) {
            const controlled = scope.dataset.fntvPlayerNativeSource === '1'
                || scope.matches('ul.semi-dropdown-menu') && document.querySelector('[data-fntv-speed-native-adapter="1"]') !== null;
            if (controlled ? !isOpenOriginalPlayerScope(scope) : hasOriginalPlayerSourceClosed(scope)) this.closingOriginalPlayerScopes.delete(scope);
        }
        if (performance.now() >= request.deadline) {
            this.webPlayer.close();
            this.refreshPlayerPresentations();
            this.showStatus('播放菜单未能打开，请重新打开');
            return;
        }
        if (!request.control.isConnected) {
            this.refreshPlayerPresentations();
            if (this.originalPlayerRequest !== request) return;
            const control = this.originalPlayerControls().get(request.tab);
            if (control) {
                if (request.tab === '倍速') releaseOriginalPlayerHover();
                request.control = control;
                request.activated = false;
            }
        }
        if (!request.activated && request.control.isConnected && this.closingOriginalPlayerScopes.size === 0) {
            request.activated = true;
            this.pendingScopeTrigger = request.control;
            this.originalPlayerOpeningAt = performance.now();
            this.openedOriginalPlayerTab = request.tab;
            this.openedOriginalPlayerControl = request.control;
            if (request.tab === '音轨') this.settingsPresentation.requestAudio();
            if (!activateOriginalPlayerTarget(request.control)) request.control.click();
        }
        this.refreshPlayerPresentations();
        if (this.originalPlayerRequest === request) {
            this.originalPlayerRequestTimer = setTimeout(() => this.deliverOriginalPlayerOpen(request), 25);
        }
        this.scheduleRefresh();
    }

    private cancelOriginalPlayerOpen(): void {
        if (this.originalPlayerRequestTimer) clearTimeout(this.originalPlayerRequestTimer);
        this.originalPlayerRequestTimer = null;
        this.originalPlayerRequest = null;
    }

    private closeOriginalPlayerPanels(): void {
        this.pendingEpisodeGroup = null;
        this.pendingEpisodeFocus = null;
        this.cancelEpisodeGroupTimer();
        this.cancelOriginalPlayerOpen();
        this.openedOriginalPlayerTab = null;
        for (const scope of this.mountedPlayerScopes(true)) {
            if (scope.matches('ul')) scope.dataset.fntvPlayerSpeed = 'true';
            if (scope.hasAttribute('data-fntv-player-outgoing')) continue;
            this.closingOriginalPlayerScopes.add(scope);
            closeOriginalPlayerScope(scope);
            if (this.focused && scope.contains(this.focused)) this.setFocus(null);
        }
        if (this.openedOriginalPlayerControl) deactivateOriginalPlayerTarget(this.openedOriginalPlayerControl);
        this.openedOriginalPlayerControl = null;
    }

    private updateHints(playing: boolean): void {
        const mode = playing ? 'player' : 'browse';
        if (this.hintMode === mode) return;
        this.hintMode = mode;
        this.hintBar.hidden = playing;
        const hints = playing
            ? [['A', '确认 / 播放控制'], ['← / →', '预览进度'], ['X', '暂停 / 播放'], ['B', '取消 / 返回']]
            : [['A', '确定'], ['B', '返回'], ['Y', '搜索'], ['LB / RB', '分类'], ['START', '影片操作 / 筛选']];
        this.hintBar.replaceChildren();
        for (const [key, text] of hints) {
            const hint = document.createElement('span');
            const badge = document.createElement('kbd');
            badge.textContent = key;
            hint.append(badge, document.createTextNode(text));
            this.hintBar.appendChild(hint);
        }
    }

    private togglePlayback(): void {
        const video = this.video();
        if (!video) return;
        if (video.paused) video.play().catch(() => this.showStatus('播放未启动，请确认片源和网页播放器状态'));
        else video.pause();
    }

    private adjustVolume(delta: number): void {
        const video = this.video();
        if (!video) return;
        video.volume = Math.max(0, Math.min(1, video.volume + delta));
        if (delta > 0) video.muted = false;
        this.showStatus(`音量 ${Math.round(video.volume * 100)}%`);
    }

    private showStatus(text: string, autoHide = true): void {
        clearTimeout(this.statusTimer);
        this.status.textContent = text;
        this.status.hidden = false;
        if (autoHide) this.statusTimer = setTimeout(() => { this.status.hidden = true; }, 2200);
    }

    private rememberFocus(): void {
        const element = this.focused;
        if (!element || !element.isConnected || this.overlay) return;
        this.routeFocus.set(this.currentRoute, {
            element,
            signature: signature(element),
            scrollPositions: rememberScrollPositions(element),
        });
        if (this.routeFocus.size > 30) {
            const first = this.routeFocus.keys().next().value;
            if (first) this.routeFocus.delete(first);
        }
    }

    private checkRoute(): void {
        if (window.location.href === this.currentRoute) return;
        if (this.skipTimeEditor) this.closeOverlay();
        this.pendingHeaderSearch = null;
        this.pendingEpisodeGroup = null;
        this.pendingEpisodeFocus = null;
        this.cancelEpisodeGroupTimer();
        this.currentRoute = window.location.href;
        this.playerTabFocus.clear();
        this.pendingScopeTrigger = null;
        this.webPlayer.close();
        const saved = this.routeFocus.get(this.currentRoute);
        this.pendingFocus = saved ?? null;
        this.setFocus(null);
    }

    private scheduleRefresh(): void {
        if (this.disposed || this.refreshTimer) return;
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = undefined;
            this.skipTimeEditor?.refresh();
            this.checkRoute();
            this.homePresentation.refresh();
            this.detailPresentation.refresh();
            this.webPlayer.refresh();
            this.refreshPlayerPresentations();
            if (document.documentElement.dataset.fntvGamepad !== 'active') return;
            this.refreshScope();
            if (this.refreshHeaderSearch()) return;
            if (this.video() && !this.overlay && this.activeScope === document.body) return;
            if (this.pendingEpisodeGroup || this.pendingEpisodeFocus || this.pendingFocus || !this.focused || !isNavigable(this.focused)) this.ensureFocus();
        }, 80);
    }

    private handleRouteChange = (): void => { this.scheduleRefresh(); };

    private handleFullscreenChange = (): void => {
        const host = overlayHost();
        host.append(this.hintBar, this.status);
        this.webPlayer.refresh();
        if (this.overlay && !this.skipTimeEditor) host.appendChild(this.overlay);
    };

    private preservePlayerHover = (event: MouseEvent): void => {
        if (!event.isTrusted || document.documentElement.dataset.fntvGamepad !== 'active') return;
        const layer = this.webPlayer.element.dataset.layer;
        if (!this.skipTimeEditor && layer !== 'tabs' && layer !== 'original') return;
        const destination = event.type === 'mouseout' ? event.relatedTarget : event.target;
        const owned = destination instanceof Element && destination.closest('[data-fntv-gamepad-ui="true"]');
        const nativeHover = document.documentElement.dataset.fntvNativePlayerHover === 'true';
        const enteringSpeedTrigger = this.webPlayer.selectedTab === '倍速' && destination instanceof Element
            && destination.closest('[data-fntv-speed-native-trigger="true"]');
        if (owned || nativeHover && !enteringSpeedTrigger) {
            const tab = this.webPlayer.selectedTab;
            const source = tab ? this.mountedPlayerScopes().find(scope => this.playerScopeMatches(scope, tab)) : null;
            if (source) keepOriginalPlayerScopeOpen(source);
            event.stopImmediatePropagation();
            return;
        }
        if (!document.querySelector('[data-fntv-player-content="true"], [data-fntv-player-speed="true"]')) return;
        const owner = this.settingsPresentation.scope ?? this.qualityPresentation.scope;
        const source = this.settingsPresentation.sourceScope() ?? this.qualityPresentation.sourceScope();
        if (owner && event.target instanceof Node && (
            event.type === 'mouseover' && owner.contains(event.target)
            || event.type === 'mouseout' && source?.contains(event.target)
                && event.relatedTarget instanceof Node && owner.contains(event.relatedTarget)
        )) {
            event.stopImmediatePropagation();
            return;
        }
        if (destination instanceof Element && destination.closest(
            '[data-fntv-gamepad-ui="true"], [data-fntv-player-content="true"], [data-fntv-player-speed="true"], [data-fntv-speed-native-trigger="true"]',
        )) return;
        // Removing a modal can retarget a stationary native pointer to the video.
        // Outside clicks explicitly close an expanded menu in handlePointerDown.
        event.stopImmediatePropagation();
    };

    private handleMouseMove = (event: MouseEvent): void => {
        if (document.documentElement.dataset.fntvNativePlayerHover === 'true') return;
        if (!event.isTrusted) return;
        if (event.target instanceof Element && event.target.closest('[data-fntv-gamepad-ui="true"], [data-fntv-player-content="true"], [data-fntv-player-speed="true"]')) return;
        const previous = this.pointerPosition;
        this.pointerPosition = { x: event.clientX, y: event.clientY };
        const layer = this.webPlayer.element.dataset.layer;
        if (layer === 'tabs' || layer === 'original') return;
        if (previous && Math.hypot(previous.x - event.clientX, previous.y - event.clientY) > 3) {
            this.pendingHeaderSearch = null;
            this.pendingEpisodeGroup = null;
            this.pendingEpisodeFocus = null;
            this.cancelEpisodeGroupTimer();
            this.webPlayer.pointerActivity();
            delete document.documentElement.dataset.fntvGamepad;
        }
    };

    private handlePointerDown = (event: PointerEvent): void => {
        if (!event.isTrusted) return;
        const settingsTarget = event.target instanceof Element ? event.target.closest<HTMLElement>(
            '[data-fntv-settings-category], [data-fntv-settings-row], [data-fntv-settings-auto], [data-fntv-settings-time], [data-fntv-quality-category], [data-fntv-quality-option]',
        ) : null;
        if (settingsTarget && (this.settingsPresentation.scope || this.qualityPresentation.scope)) {
            this.setFocus(settingsTarget);
            return;
        }
        const skipTime = event.target instanceof HTMLElement ? getSkipTimeTarget(event.target) : null;
        if (skipTime && !this.skipTimeEditor) {
            event.preventDefault();
            event.stopImmediatePropagation();
            this.setFocus(skipTime.input);
            document.documentElement.dataset.fntvGamepad = 'active';
            this.showSkipTimeEditor(skipTime);
            return;
        }
        if (event.target instanceof Element && event.target.closest('[data-fntv-gamepad-ui="true"], [data-fntv-player-content="true"], [data-fntv-player-speed="true"]')) return;
        this.pendingHeaderSearch = null;
        this.pendingEpisodeGroup = null;
        this.pendingEpisodeFocus = null;
        this.cancelEpisodeGroupTimer();
        this.webPlayer.close();
        delete document.documentElement.dataset.fntvGamepad;
        if (event.target instanceof HTMLElement && event.target.matches(CONTROL_SELECTOR)) {
            this.setFocus(event.target);
        }
    };

    private handleKeyDown = (event: KeyboardEvent): void => {
        if (!event.isTrusted) return;
        if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
        if (this.keyboard?.handleKey(event)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        const keyActions: Record<string, GamepadAction> = {
            ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm', Escape: 'back',
        };
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (target && event.key === 'Enter' && getSkipTimeTarget(target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            this.setFocus(target);
            this.handleAction('confirm', 'keyboard');
            return;
        }
        if (!this.keyboard && target && (target.matches('input, textarea') || target.isContentEditable)) {
            this.pendingHeaderSearch = null;
            delete document.documentElement.dataset.fntvGamepad;
            return;
        }
        if (event.shiftKey) return;
        const action = keyActions[event.key];
        if (action && (this.overlay || this.video() || document.documentElement.dataset.fntvGamepad === 'active'
            || isDirection(action) || action === 'confirm')) {
            if (action === 'confirm' && target) {
                this.refreshScope();
                const actual = this.candidates().find(candidate => candidate === target || candidate.contains(target));
                if (actual) this.setFocus(actual);
                else if (target.closest('button, a[href], select, [role="button"]')) {
                    delete document.documentElement.dataset.fntvGamepad;
                    return;
                }
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            this.handleAction(action, 'keyboard');
        } else {
            delete document.documentElement.dataset.fntvGamepad;
        }
    };

    private handleBlur = (): void => {
        this.pendingHeaderSearch = null;
        this.pendingEpisodeGroup = null;
        this.pendingEpisodeFocus = null;
        this.cancelEpisodeGroupTimer();
        this.webPlayer.handleAction('seek-cancel');
        delete document.documentElement.dataset.fntvGamepad;
    };

    private handleKeyUp = (event: KeyboardEvent): void => {
        if (!event.isTrusted || !this.video() || document.documentElement.dataset.fntvGamepad !== 'active') return;
        const action = event.key === 'ArrowLeft' ? 'left-release' : event.key === 'ArrowRight' ? 'right-release' : null;
        if (!action) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.handleAction(action, 'keyboard');
    };

    dispose = (): void => {
        if (this.disposed) return;
        this.disposed = true;
        this.pendingHeaderSearch = null;
        this.pendingEpisodeGroup = null;
        this.pendingEpisodeFocus = null;
        this.cancelEpisodeGroupTimer();
        this.observer.disconnect();
        clearTimeout(this.refreshTimer);
        clearTimeout(this.statusTimer);
        this.keyboard?.dispose();
        this.skipTimeEditor?.dispose();
        this.webPlayer.dispose();
        this.closingOriginalPlayerScopes.clear();
        this.homePresentation.dispose();
        this.detailPresentation.dispose();
        this.settingsPresentation.dispose();
        this.qualityPresentation.dispose();
        this.trackPresentation.dispose();
        this.speedPresentation.dispose();
        this.overlay?.remove();
        this.hintBar.remove();
        this.status.remove();
        this.focused?.removeAttribute('data-fntv-gamepad-focus');
        document.getElementById('fntv-gamepad-style')?.remove();
        delete document.documentElement.dataset.fntvGamepad;
        document.removeEventListener('mousemove', this.handleMouseMove, true);
        document.removeEventListener('mouseover', this.preservePlayerHover, true);
        document.removeEventListener('mouseout', this.preservePlayerHover, true);
        document.removeEventListener('mouseleave', this.preservePlayerHover, true);
        document.removeEventListener('pointerdown', this.handlePointerDown, true);
        document.removeEventListener('keydown', this.handleKeyDown, true);
        document.removeEventListener('keyup', this.handleKeyUp, true);
        document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
        document.removeEventListener('fntv-settings-state', this.handleNativeSettingsState);
        document.removeEventListener('fntv-quality-state', this.handleNativeSettingsState);
        window.removeEventListener('popstate', this.handleRouteChange);
        window.removeEventListener('hashchange', this.handleRouteChange);
        window.removeEventListener('blur', this.handleBlur);
        window.removeEventListener('pagehide', this.dispose);
        this.routeFocus.clear();
        this.playerTabFocus.clear();
        this.tvNavigation.clear();
        this.scopeHistory = [];
    };
}
