import { ipcRenderer } from 'electron';

type Navigable = (element: HTMLElement) => boolean;
let hoverSequence = 0;
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
let nativeHover: { trigger: HTMLElement; token: string; sent: boolean; ended: boolean } | null = null;

const PLAYER_ROOT_SELECTOR = '.trim-mc__video-player--root, .xgplayer';
const POPPER_SELECTOR = '[data-player-popper-content="true"]';
export const ORIGINAL_PLAYER_SCOPE_SELECTOR = `${POPPER_SELECTOR}, [data-fntv-player-speed="true"], .trim-ui__player-modal-container`;

/** A persistent source keeps inactive settings pages mounted but hidden. */
export function originalPlayerPage(scope: HTMLElement): HTMLElement {
    return scope.querySelector<HTMLElement>(
        '[data-fntv-settings-native-page]:not([hidden]), [data-fntv-quality-native-page]:not([hidden]), [data-fntv-track-native-page]:not([hidden])',
    ) ?? scope;
}
const EPISODE_CARD_SELECTOR = 'div.flex.w-full.justify-between.gap-3.box-border.px-4.py-2[class~="h-[108px]"]';
const SUBTITLE_ROW_SELECTOR = 'div.box-border.cursor-pointer.px-3[class~="rounded-[6px]"]';
const ITEM_HEADER_SELECTOR = 'div.border-0.border-b.border-solid.cursor-pointer[class~="pb-3.5"][class~="pl-1.5"].pr-2[class~="pt-1.5"]';
const HOVER_WRAPPER_SELECTOR = [
    'div.flex.h-full.items-center.justify-center',
    'xg-right-grid .plugin-placeholder[data-index="7"] div.flex.h-full.items-center[aria-haspopup="true"][data-popupid]',
].join(',');
const EPISODE_GROUP_SELECTOR = 'div.flex.items-center.justify-center.cursor-pointer.rounded.px-1[class~="h-[22px]"]';
const EPISODE_GROUP_SELECTED = '!text-[var(--semi-color-primary)]';
const EPISODE_VIEW_SWITCH_SELECTOR = '[title="切换为卡片视图"] .cursor-pointer, [title="切换为序号视图"] .cursor-pointer, [title="切换为列表视图"] .cursor-pointer';
const PLUGIN_LABELS: Readonly<Record<string, string>> = {
    '3': '设置', '4': '字幕', '5': '清晰度', '6': '选集', '7': '倍速',
};
const CONTROL_SELECTOR = [
    'button', 'a[href]', 'input:not([type="hidden"])', 'textarea', 'select',
    '[role="button"]', '[role="tab"]', '[role="menuitem"]', '[role="option"]',
    '[role="checkbox"]', '[role="radio"]', '[role="switch"]', '[role="slider"]',
    '[tabindex]', '[class*="cursor-pointer"]', EPISODE_CARD_SELECTOR,
].join(',');
const POPOVER_LABEL = /^(?:选集|字幕|音轨|音频|清晰度|倍速|设置|播放设置|playlist|subtitles?|audio|quality|speed|settings|\d+(?:\.\d+)?\s*[x×])$/i;

function prepareEpisodeCount(header: HTMLElement, count: number | undefined, grouped: boolean): void {
    let total = header.querySelector<HTMLElement>('[data-fntv-episode-count]');
    if (!total) {
        total = document.createElement('span');
        total.dataset.fntvEpisodeCount = 'true';
        header.prepend(total);
    }
    total.hidden = grouped || count === undefined;
    const value = count === undefined ? '' : `共 ${count}`;
    if (total.textContent !== value) total.textContent = value;
}

function prepareEpisodeViewChoices(scope: HTMLElement, header: HTMLElement, nativeSwitch: HTMLElement): void {
    const nativeContainer = nativeSwitch.parentElement;
    if (nativeContainer) nativeContainer.dataset.fntvEpisodeNativeSwitch = 'true';
    let choices = header.querySelector<HTMLElement>('[data-fntv-episode-view-choices]');
    if (!choices) {
        choices = document.createElement('div');
        choices.dataset.fntvEpisodeViewChoices = 'true';
        choices.dataset.fntvGamepadUi = 'true';
        const icons = nativeSwitch.querySelectorAll('svg');
        for (const [index, mode] of ['cards', 'numbers'].entries()) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.fntvEpisodeViewSwitch = 'true';
            button.dataset.fntvEpisodeViewChoice = mode;
            button.setAttribute('aria-label', mode === 'cards' ? '卡片视图' : '序号视图');
            if (icons[index]) button.appendChild(icons[index].cloneNode(true));
            else button.textContent = mode === 'cards' ? '卡片' : '序号';
            button.addEventListener('click', event => {
                event.stopPropagation();
                const live = scope.querySelector<HTMLElement>(EPISODE_VIEW_SWITCH_SELECTOR);
                const currentMode = live?.closest('[title="切换为卡片视图"]') ? 'numbers' : 'cards';
                if (live && currentMode !== mode) live.click();
            });
            choices.appendChild(button);
        }
        header.appendChild(choices);
    }
    for (const button of Array.from(choices.querySelectorAll<HTMLElement>('[data-fntv-episode-view-choice]'))) {
        button.setAttribute('aria-selected', String(button.dataset.fntvEpisodeViewChoice === scope.dataset.fntvEpisodeView));
    }
}

/** Keep the source's vertical virtualizer, presenting its real cards as a horizontal rail. */
export function prepareHorizontalPlayerEpisodes(scope: HTMLElement): void {
    const viewSwitch = scope.querySelector<HTMLElement>(EPISODE_VIEW_SWITCH_SELECTOR);
    const cardsToggle = viewSwitch?.closest('[title="切换为卡片视图"]');
    const firstVisit = !scope.hasAttribute('data-fntv-episode-initialized');
    if (viewSwitch && firstVisit) {
        scope.dataset.fntvEpisodeInitialized = 'true';
    }
    if (viewSwitch && cardsToggle && firstVisit) {
        viewSwitch.dataset.fntvEpisodeSwitching = 'true';
        scope.dataset.fntvPlayerEpisodes = 'true';
        scope.dataset.fntvEpisodeView = 'cards';
        viewSwitch.click();
        return;
    }
    const header = scope.querySelector<HTMLElement>('div.flex.items-center.justify-between.gap-4[class~="h-[50px]"]');
    if (header) {
        header.dataset.fntvEpisodeHeader = 'true';
        const title = header.querySelector<HTMLElement>('.semi-typography');
        if (title) title.dataset.fntvEpisodeSourceTitle = 'true';
    }
    const groups = Array.from(scope.querySelectorAll<HTMLElement>(EPISODE_GROUP_SELECTOR))
        .filter(element => element.classList.contains('min-w-[78px]') || element.classList.contains('min-w-[100px]'));
    if (header) header.dataset.fntvEpisodeGrouped = String(groups.length > 1);
    for (const group of groups) {
        group.dataset.fntvEpisodeGroup = 'true';
        group.setAttribute('aria-selected', String(isPlayerEpisodeGroupSelected(group)));
    }
    const groupRail = groups[0]?.parentElement;
    if (groupRail) {
        groupRail.dataset.fntvEpisodeGroups = 'true';
        const frame = groupRail.closest<HTMLElement>('div.box-border');
        if (frame && frame !== scope && !frame.contains(header)) frame.dataset.fntvEpisodeGroupFrame = 'true';
    }
    const numbers = Array.from(scope.querySelectorAll<HTMLElement>('button[class~="!size-[52px]"]'));
    for (const number of numbers) {
        number.dataset.fntvEpisodeNumber = 'true';
        number.dataset.fntvEpisodeCurrent = String(number.parentElement?.dataset.fntvEpisodeCurrent === 'true'
            || Boolean(number.querySelector('[class*="text-[var(--semi-color-primary)]"]')));
        const position = playerEpisodeNumberPosition(number);
        if (position) position.scroller.dataset.fntvPlayerEpisodeScroller = 'true';
    }
    const numeric = Boolean(cardsToggle) && scope.dataset.fntvEpisodeInitialized === 'true';
    scope.dataset.fntvEpisodeView = numeric ? 'numbers' : 'cards';
    if (header && viewSwitch) prepareEpisodeViewChoices(scope, header, viewSwitch);
    if (numeric) {
        scope.dataset.fntvPlayerEpisodes = 'true';
        if (header) prepareEpisodeCount(header, numbers[0] ? playerEpisodeNumberPosition(numbers[0])?.count : undefined, groups.length > 1);
        return;
    }
    const cards = Array.from(scope.querySelectorAll<HTMLElement>(EPISODE_CARD_SELECTOR));
    if (!cards.length) return;
    scope.dataset.fntvEpisodeInitialized = 'true';
    for (const toggle of Array.from(scope.querySelectorAll<HTMLElement>('[data-fntv-episode-switching]'))) {
        delete toggle.dataset.fntvEpisodeSwitching;
    }
    scope.dataset.fntvPlayerEpisodes = 'true';
    for (const card of cards) {
        card.dataset.fntvPlayerEpisode = 'true';
        card.dataset.fntvEpisodeCurrent = String(card.classList.contains('cursor-default'));
        const scroller = card.parentElement?.parentElement?.parentElement;
        if (scroller?.classList.contains('ms-container')) scroller.dataset.fntvPlayerEpisodeScroller = 'true';
    }
    if (header) {
        const count = horizontalPlayerEpisodePosition(cards[0])?.count;
        prepareEpisodeCount(header, count, groups.length > 1);
    }
}

export function horizontalPlayerEpisodeScope(scope: HTMLElement): HTMLElement | null {
    return scope.matches('[data-fntv-player-episodes="true"]')
        ? scope : scope.querySelector<HTMLElement>('[data-fntv-player-episodes="true"]');
}

export function horizontalPlayerEpisodeTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] | null {
    const episodes = horizontalPlayerEpisodeScope(scope);
    return episodes && episodes.dataset.fntvEpisodeView !== 'numbers'
        ? Array.from(episodes.querySelectorAll<HTMLElement>(EPISODE_CARD_SELECTOR)).filter(isNavigable) : null;
}

export function playerEpisodeHeaderTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] {
    const episodes = horizontalPlayerEpisodeScope(scope);
    if (!episodes) return [];
    const targets = Array.from(episodes.querySelectorAll<HTMLElement>([
        '[data-fntv-episode-group="true"]', '[data-fntv-episode-view-switch="true"]',
        '[data-fntv-episode-header="true"] button', '[data-fntv-episode-header="true"] [class*="cursor-pointer"]',
    ].join(','))).filter(element => !element.closest('[data-fntv-episode-native-switch="true"]') && isNavigable(element));
    return targets.filter(element => !targets.some(parent => parent !== element && parent.contains(element)));
}

export function playerEpisodeNumberTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] {
    const episodes = horizontalPlayerEpisodeScope(scope);
    return episodes?.dataset.fntvEpisodeView === 'numbers'
        ? Array.from(episodes.querySelectorAll<HTMLElement>('[data-fntv-episode-number="true"]')).filter(isNavigable) : [];
}

export function playerEpisodeTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] | null {
    if (!horizontalPlayerEpisodeScope(scope)) return null;
    const content = horizontalPlayerEpisodeTargets(scope, isNavigable) ?? playerEpisodeNumberTargets(scope, isNavigable);
    return [...content, ...playerEpisodeHeaderTargets(scope, isNavigable)];
}

export interface PlayerEpisodeNumberPosition {
    index: number;
    count: number;
    exactCount: boolean;
    columns: number;
    rowHeight: number;
    scroller: HTMLElement;
}

/** Read the real source rows, including the legacy six-column layout. */
export function playerEpisodeNumberPosition(number: HTMLElement): PlayerEpisodeNumberPosition | null {
    const wrapper = number.parentElement;
    const row = wrapper?.parentElement;
    const canvas = row?.parentElement;
    const scroller = canvas?.parentElement;
    const offset = /translateY\(\s*(-?[\d.]+)px\s*\)/.exec(row?.style.transform ?? '');
    if (!wrapper || !row || !canvas || !offset || !scroller?.classList.contains('ms-container')) return null;
    const rows = Array.from(canvas.children).filter((element): element is HTMLElement => element instanceof HTMLElement);
    const sourceColumns = Number(canvas.dataset.fntvEpisodeGridColumns);
    const observedColumns = Math.max(...rows.map(element => element.children.length), 1);
    const columns = sourceColumns > 0 ? sourceColumns : observedColumns;
    const rowHeight = Number(canvas.dataset.fntvEpisodeGridRowHeight) || Number.parseFloat(row.style.height);
    const rowIndex = Math.round(Number(offset[1]) / rowHeight);
    const explicitIndex = wrapper.dataset.fntvEpisodeIndex;
    const index = explicitIndex === undefined ? rowIndex * columns + Array.from(row.children).indexOf(wrapper) : Number(explicitIndex);
    const sourceCount = Number(canvas.dataset.fntvEpisodeGridCount);
    const totalRows = Math.round(Number.parseFloat(canvas.style.height) / rowHeight);
    const lastRow = rows.find(element => {
        const position = /translateY\(\s*(-?[\d.]+)px\s*\)/.exec(element.style.transform);
        return position && Math.round(Number(position[1]) / rowHeight) === totalRows - 1;
    });
    const count = sourceCount > 0 ? sourceCount : lastRow
        ? (totalRows - 1) * columns + lastRow.children.length : totalRows * columns;
    return Number.isFinite(index) && index >= 0 && index < count && rowHeight > 0 && columns > 0
        ? { index, count, exactCount: sourceCount > 0 || Boolean(lastRow), columns, rowHeight, scroller } : null;
}

/** The source virtualizer always uses 108px logical rows, including rotated rails. */
export function horizontalPlayerEpisodePosition(card: HTMLElement): { index: number; count: number; scroller: HTMLElement } | null {
    const row = card.parentElement;
    const canvas = row?.parentElement;
    const scroller = canvas?.parentElement;
    const offset = /translateY\(\s*(-?[\d.]+)px\s*\)/.exec(row?.style.transform ?? '');
    if (!offset || !canvas || !scroller?.classList.contains('ms-container')) return null;
    const index = Math.round(Number(offset[1]) / 108);
    const count = Math.round(Number.parseFloat(canvas.style.height) / 108);
    return Number.isFinite(index) && Number.isFinite(count) && count > 0 && index >= 0 && index < count
        ? { index, count, scroller } : null;
}

export function adjacentPlayerEpisodeGroup(scope: HTMLElement, direction: 'left' | 'right'): HTMLElement | null {
    const episodes = horizontalPlayerEpisodeScope(scope);
    if (!episodes) return null;
    const groups = Array.from(episodes.querySelectorAll<HTMLElement>(EPISODE_GROUP_SELECTOR))
        .filter(element => element.classList.contains('min-w-[78px]') || element.classList.contains('min-w-[100px]'));
    const selected = groups.find(element => element.classList.contains(EPISODE_GROUP_SELECTED));
    if (!selected) return null;
    const siblings = groups.filter(element => element.parentElement === selected.parentElement);
    return siblings[siblings.indexOf(selected) + (direction === 'left' ? -1 : 1)] ?? null;
}

export function isPlayerEpisodeGroupSelected(group: HTMLElement): boolean {
    return group.classList.contains(EPISODE_GROUP_SELECTED);
}

function label(element: Element): string {
    return (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '').trim();
}

function hasPresentation(element: HTMLElement): boolean {
    if (element.closest('[aria-hidden="true"]')) return false;
    const available = (candidate: Element): boolean => {
        if (candidate.closest('[hidden], [inert], [aria-disabled="true"], :disabled, .cursor-not-allowed')) return false;
        const bounds = candidate.getBoundingClientRect();
        return bounds.width > 1 && bounds.height > 1;
    };
    if (!available(element)) return false;
    const explicit = element.getAttribute('aria-label') || element.getAttribute('title');
    if (explicit?.trim()) return true;
    const controls = 'button, input, textarea, select, [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"]';
    if (element.matches(controls)) return true;
    if (Array.from(element.querySelectorAll(`${controls}, svg, img, canvas, [role="img"]`)).some(available)) return true;
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = text.nextNode(); node; node = text.nextNode()) {
        if (node.textContent?.trim() && node.parentElement && available(node.parentElement)) return true;
    }
    return [element, ...Array.from(element.querySelectorAll('*'))].some(candidate => {
        if (!available(candidate)) return false;
        const style = getComputedStyle(candidate);
        return /url\(/i.test(`${style.backgroundImage} ${style.maskImage}`);
    });
}

function isHoverWrapper(element: HTMLElement): boolean {
    if (!element.matches(HOVER_WRAPPER_SELECTOR) || element.closest(POPPER_SELECTOR) || !hasPresentation(element)) return false;
    if (originalPlayerControlLabel(element)) return true;
    return Array.from(element.querySelectorAll('span, button')).some(child => POPOVER_LABEL.test(label(child)));
}

/** Original XG controls use stable plugin positions even when their icons have no label. */
export function originalPlayerControlLabel(element: HTMLElement): string | null {
    if (!element.closest('.xgplayer')) return null;
    const plugin = element.closest<HTMLElement>('xg-right-grid .plugin-placeholder[data-index]');
    return plugin && hasPresentation(element) ? PLUGIN_LABELS[plugin.dataset.index ?? ''] ?? null : null;
}

function hoverWrapper(element: HTMLElement): HTMLElement | null {
    const wrapper = element.closest<HTMLElement>(HOVER_WRAPPER_SELECTOR);
    return wrapper && isHoverWrapper(wrapper) ? wrapper : null;
}

function hoverTarget(wrapper: HTMLElement): HTMLElement {
    return wrapper.querySelector<HTMLElement>('button[aria-label], button[title]') ?? wrapper;
}

/** Keep the original player's controls and popovers, adding only controller targets. */
export function collectOriginalPlayerTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] | null {
    const root = scope.matches(ORIGINAL_PLAYER_SCOPE_SELECTOR)
        ? scope
        : scope.querySelector<HTMLElement>(PLAYER_ROOT_SELECTOR);
    if (!root || !isNavigable(root)) return null;
    const controls = Array.from(root.querySelectorAll<HTMLElement>(CONTROL_SELECTOR));
    controls.push(...Array.from(root.querySelectorAll<HTMLElement>(HOVER_WRAPPER_SELECTOR))
        .filter(isHoverWrapper).map(hoverTarget));
    const targets = controls.map(element => {
        const episode = element.closest<HTMLElement>(EPISODE_CARD_SELECTOR);
        if (episode && root.contains(episode)) return episode;
        const wrapper = hoverWrapper(element);
        return wrapper && root.contains(wrapper) ? hoverTarget(wrapper) : element;
    }).filter(element => isNavigable(element) && hasPresentation(element));
    const unique = [...new Set(targets)];
    return unique.filter(element => !unique.some(parent => parent !== element && parent.contains(element)
        && !element.matches('button, input, textarea, select, [role="button"], [role="menuitem"], [role="option"]')));
}

export function originalPlayerOpensOnHover(element: HTMLElement): boolean {
    return hoverWrapper(element) !== null;
}

/** Pending portals are intentionally transparent until their source controls are prepared. */
export function isOpenOriginalPlayerScope(scope: HTMLElement): boolean {
    if (!scope.isConnected || scope.closest('[hidden], [inert], [aria-hidden="true"], [data-fntv-player-outgoing="true"], [data-fntv-speed-closing="true"], .semi-dropdown-wrapper-hide, .semi-tooltip-animation-hide, .semi-popover-animation-hide')) return false;
    for (let element: HTMLElement | null = scope; element; element = element.parentElement) {
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
}

/** Source-owned hiding confirms a legacy close independently of our outgoing mask. */
export function hasOriginalPlayerSourceClosed(scope: HTMLElement): boolean {
    if (!scope.isConnected || scope.closest('[hidden], [inert], [aria-hidden="true"], .semi-dropdown-wrapper-hide, .semi-tooltip-animation-hide, .semi-popover-animation-hide')) return true;
    for (let element: HTMLElement | null = scope; element; element = element.parentElement) {
        if (getComputedStyle(element).display === 'none' || element.style.visibility === 'hidden') return true;
    }
    return false;
}

export function getOriginalPlayerHoverToken(): string | null {
    return nativeHover?.token ?? null;
}

function markNativeHover(): void {
    document.documentElement.dataset.fntvNativePlayerHover = 'true';
    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
        delete document.documentElement.dataset.fntvNativePlayerHover;
        hoverTimer = null;
    }, 500);
}

export function parkOriginalPlayerHover(token: string): void {
    if (!nativeHover || nativeHover.token !== token || !nativeHover.sent || nativeHover.ended) return;
    nativeHover.ended = true;
    markNativeHover();
    ipcRenderer.send('gamepad-player-hover-end', token);
}

export function releaseOriginalPlayerHover(token?: string): void {
    const hover = nativeHover;
    if (!hover || token !== undefined && hover.token !== token) return;
    parkOriginalPlayerHover(hover.token);
    if (hover.trigger.dataset.fntvSpeedHoverToken === hover.token) {
        hover.trigger.removeAttribute('data-fntv-speed-native-trigger');
        hover.trigger.removeAttribute('data-fntv-speed-hover-token');
    }
    nativeHover = null;
}

/** Refreshes only the source hover lifetime, without invoking a media action. */
export function keepOriginalPlayerScopeOpen(scope: HTMLElement): void {
    if (!isOpenOriginalPlayerScope(scope)) return;
    const target = scope.matches('[data-fntv-player-speed="true"]')
        ? scope.closest<HTMLElement>('.semi-dropdown-wrapper') ?? scope : scope;
    target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: null }));
    target.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, relatedTarget: null }));
}

/** Cancel the source trigger even when its delayed portal has not mounted yet. */
export function deactivateOriginalPlayerTarget(element: HTMLElement): void {
    const controlled = element.closest<HTMLElement>('[data-fntv-player-native-adapter="1"]');
    if (controlled) {
        controlled.dispatchEvent(new CustomEvent('fntv-player-visibility', { detail: false }));
        return;
    }
    const controlledSpeed = element.closest<HTMLElement>('[data-fntv-speed-native-adapter="1"]');
    if (controlledSpeed) {
        controlledSpeed.dispatchEvent(new CustomEvent('fntv-speed-visibility', { detail: false }));
        return;
    }
    const wrapper = hoverWrapper(element);
    if (!wrapper) return;
    if (nativeHover?.trigger === wrapper) releaseOriginalPlayerHover(nativeHover.token);
    wrapper.removeAttribute('data-fntv-speed-native-trigger');
    wrapper.removeAttribute('data-fntv-speed-hover-token');
    const outside = wrapper.ownerDocument.body;
    wrapper.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: outside }));
    wrapper.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: outside }));
}

export function activateOriginalPlayerTarget(element: HTMLElement): boolean {
    const controlled = element.closest<HTMLElement>('[data-fntv-player-native-adapter="1"]');
    if (controlled) {
        controlled.dispatchEvent(new CustomEvent('fntv-player-visibility', { detail: true }));
        return true;
    }
    const controlledSpeed = element.closest<HTMLElement>('[data-fntv-speed-native-adapter="1"]');
    if (controlledSpeed) {
        controlledSpeed.dispatchEvent(new CustomEvent('fntv-speed-visibility', { detail: true }));
        return true;
    }
    if (element.closest(POPPER_SELECTOR)) {
        const inner = element.matches(SUBTITLE_ROW_SELECTOR)
            ? element.querySelector<HTMLElement>(':scope > div.flex.size-full.items-center')
            : element.matches(ITEM_HEADER_SELECTOR)
                ? element.querySelector<HTMLElement>(':scope > div.flex.items-center') : null;
        if (inner) {
            inner.click();
            return true;
        }
    }
    const wrapper = hoverWrapper(element);
    if (!wrapper) return false;
    const rect = wrapper.getBoundingClientRect();
    const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    if (wrapper.closest('xg-right-grid .plugin-placeholder[data-index="7"]')) {
        const existing = Array.from(document.querySelectorAll<HTMLElement>('[data-fntv-player-speed="true"]'))
            .find(isOpenOriginalPlayerScope);
        if (existing) { keepOriginalPlayerScopeOpen(existing); return true; }
        releaseOriginalPlayerHover();
        const token = `${Date.now()}-${++hoverSequence}`;
        const route = window.location.href;
        const video = document.querySelector('video');
        const deadline = performance.now() + 700;
        wrapper.dataset.fntvSpeedNativeTrigger = 'true';
        wrapper.dataset.fntvSpeedHoverToken = token;
        nativeHover = { trigger: wrapper, token, sent: false, ended: false };
        // Semi's dropdown checks native hover state, which DOM dispatch does not set.
        const requestHover = (): void => {
            const selected = document.querySelector<HTMLElement>('#fntv-web-player-controls [data-web-player-tab][aria-selected="true"]');
            if (!wrapper.isConnected || nativeHover?.token !== token || wrapper.dataset.fntvSpeedHoverToken !== token
                || window.location.href !== route || document.querySelector('video') !== video
                || selected?.dataset.webPlayerTab !== '倍速') return;
            const hit = document.elementFromPoint(point.clientX, point.clientY);
            if (!hit || !wrapper.contains(hit)) {
                if (performance.now() < deadline) requestAnimationFrame(requestHover);
                return;
            }
            nativeHover.sent = true;
            markNativeHover();
            ipcRenderer.send('gamepad-player-hover', {
                x: Math.round(point.clientX), y: Math.round(point.clientY), token,
            });
        };
        requestAnimationFrame(requestHover);
        setTimeout(() => {
            if (wrapper.dataset.fntvSpeedHoverToken === token
                && !Array.from(document.querySelectorAll<HTMLElement>('[data-fntv-player-speed="true"]')).some(isOpenOriginalPlayerScope)) {
                releaseOriginalPlayerHover(token);
            }
        }, 1500);
        return true;
    }
    wrapper.dispatchEvent(new MouseEvent('mouseover', { ...point, bubbles: true, relatedTarget: null }));
    wrapper.dispatchEvent(new MouseEvent('mouseenter', { ...point, relatedTarget: null }));
    return true;
}

export function closeOriginalPlayerScope(scope: HTMLElement): boolean {
    if (!scope.matches(`${POPPER_SELECTOR}, [data-fntv-player-speed="true"]`)) return false;
    scope.dataset.fntvPlayerOutgoing = 'true';
    delete scope.dataset.fntvPlayerReady;
    if (scope.dataset.fntvPlayerNativeSource === '1') {
        scope.dispatchEvent(new CustomEvent('fntv-player-visibility', { detail: false }));
        return true;
    }
    const outside = scope.ownerDocument.body;
    outside.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: scope }));
    if (scope.matches('[data-fntv-player-speed="true"]')) {
        scope.dataset.fntvSpeedClosing = 'true';
        const wrapper = scope.closest<HTMLElement>('.semi-dropdown-wrapper') ?? scope;
        wrapper.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: outside }));
        wrapper.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: outside }));
        // Semi configurations with click-away enabled also listen on window mousedown.
        outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
        outside.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
    }
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
}
