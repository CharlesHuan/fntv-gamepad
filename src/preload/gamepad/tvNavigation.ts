import { getPlayButtonConfig, sendPlayEvent } from '../core/playback';
import { extractItemGuidFromUrl } from '../core/playTarget';

export type TvTargetKind = 'card' | 'navigation' | 'tab' | 'primary' | 'episode' | 'action';

export interface TvContextAction {
    element: HTMLElement;
    label: string;
}

type Navigable = (element: HTMLElement) => boolean;

// These roots and data ids come from the served FNTV web components. Large
// season episode cards retain the TV client's separate poster and detail areas.
const ACTOR_CARD_SELECTOR = 'div.group[class~="w-[120px]"][class~="h-[145px]"]';
const SEARCH_CARD_SELECTOR = '[data-header-search-overlay] div.flex.cursor-pointer.gap-3[class~="rounded-[12px]"].p-1';
const CARD_SELECTOR = [
    '.card-root', '.continue-card-root', '.library-card-root', '[data-id="details"]',
    ACTOR_CARD_SELECTOR, SEARCH_CARD_SELECTOR,
].join(',');
const SYNOPSIS_SELECTOR = 'div.text-justify[class~="text-[15px]"][class~="leading-[23px]"]';
const EMPTY_SELECTOR = '.trim-ui__empty--root';
const EMPTY_ACTION_SELECTOR = 'button, a[href], [role="button"], .cursor-pointer';
const TAB_SELECTOR = '[role="tab"], .semi-tabs-tab';
const DIALOG_SELECTOR = [
    '[role="dialog"]', '[role="alertdialog"]', '[aria-modal="true"]',
    '.semi-modal-content', '.semi-sidesheet-inner', '[role="menu"]',
    '.semi-dropdown-menu', '.semi-select-option-list',
    '[class~="origin-[top_center]"]',
    '#fntv-gamepad-overlay',
].join(',');
const FILTER_OPTION_SELECTOR = '.cursor-pointer.px-3.text-sm.leading-sm';
const VERSION_GROUP_SELECTOR = 'div.mb-10.flex.w-full.flex-wrap.items-center.gap-2[class~="mt-[30px]"]';
const STREAM_TRIGGER_SELECTOR = 'div.flex.shrink-0.items-center.justify-center.gap-1';
const SEASON_TOOLBAR_SELECTOR = 'div.box-border.flex.w-full.items-start.justify-between.gap-7.px-11';
const EPISODE_RANGE_SELECTOR = 'div.flex.flex-1.flex-wrap.gap-3.overflow-hidden[class~="mt-1.5"] > div.cursor-pointer.text-base.leading-base[class~="h-[22px]"]';
const DETAIL_ACTIONBAR_SELECTOR = 'div.relative.flex.items-center.gap-2[class~="h-[54px]"]';
export const HEADER_SELECTOR = 'div.relative.z-20.flex.items-center.justify-between.px-11.py-5';
export const TV_HEADER_SEARCH_SCOPE_SELECTOR = `${HEADER_SELECTOR} div.relative.h-10[class~="max-w-[475px]"]`;
const HEADER_SEARCH_ICON_SELECTOR = 'svg path[d^="M11 4a7 7"]';
export const TV_TRANSIENT_SCOPE_SELECTOR = 'div.fixed.cursor-default.p-2[class~="max-h-[360px]"][class~="w-[360px]"]';
const SUBTITLE_ROW_SELECTOR = 'div.box-border.cursor-pointer.px-3[class~="rounded-[6px]"]';
const DETAIL_ACTION_PATTERN = /收藏|已看|未看|favorite|watched/i;
const PLAY_PATTERN = /^(?:播放|继续播放|立即播放|从头播放|play|continue\s*play|resume)(?:\s|$)/i;

function text(element: Element): string {
    return (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '')
        .replace(/\s+/g, ' ').trim();
}

function pathname(element: Element): string {
    const href = element.getAttribute('href');
    if (!href) return '';
    try {
        const url = new URL(href, element.ownerDocument.baseURI);
        return url.pathname.replace(/^\/v(?=\/|$)/, '') || '/';
    } catch {
        return '';
    }
}

function isEpisodeLink(element: Element): boolean {
    return /^\/tv\/episode\/[^/]+\/?$/.test(pathname(element));
}

function cardLink(element: HTMLElement): HTMLElement | null {
    // The overlay contains a play handler. The direct caption link contains
    // FNTV's item-existence check and its normal detail navigation handler.
    return Array.from(element.children).find((child): child is HTMLElement =>
        child instanceof HTMLElement && child.matches('a[href]')) ?? null;
}

function cardRoot(element: HTMLElement): HTMLElement | null {
    return element.closest<HTMLElement>(CARD_SELECTOR);
}

function isUnavailable(element: HTMLElement): boolean {
    return element.matches(':disabled, [aria-disabled="true"], .cursor-not-allowed')
        || element.classList.contains('!cursor-not-allowed')
        || Boolean(element.closest('[hidden], [inert], [aria-hidden="true"], .trim-skeleton, .trim-skeleton-main'));
}

function isCard(element: HTMLElement): boolean {
    if (!element.matches(CARD_SELECTOR) || isUnavailable(element)) return false;
    const link = cardLink(element);
    return element.matches(`.library-card-root, ${SEARCH_CARD_SELECTOR}`)
        || Boolean(link && !isUnavailable(link));
}

export function tvEpisodeCardRegions(element: HTMLElement): { poster: HTMLElement; details: HTMLElement } | null {
    const card = cardRoot(element);
    if (!card?.matches('[data-id="details"]') || !isCard(card)) return null;
    const details = cardLink(card);
    if (!details || !isEpisodeLink(details)) return null;
    const poster = card.querySelector<HTMLElement>(':scope > div.relative.flex[class~="h-[146px]"]');
    return poster ? { poster, details } : null;
}

function isEpisodePoster(element: HTMLElement): boolean {
    return tvEpisodeCardRegions(element)?.poster === element && !isUnavailable(element);
}

function synopsisAction(element: HTMLElement): HTMLElement | null {
    if (!element.matches(SYNOPSIS_SELECTOR)) return null;
    return element.querySelector<HTMLElement>('[data-testid="more-button"] .cursor-pointer');
}

function isNavigation(element: HTMLElement): boolean {
    if (!element.matches('a[href], [role="tab"], .semi-navigation-item')) return false;
    const path = pathname(element);
    const route = path === '/' || path === '/favorite'
        || /^\/library\/[^/]+\/?$/.test(path)
        || /^\/list\/(?:all|movie|tv|live|other)\/?$/.test(path);
    return route && (element.matches('a.group.h-10, .trim-mc__sidebar--active-item, .semi-navigation-item')
        || Boolean(element.closest('nav, [role="navigation"]')));
}

function isPrimary(element: HTMLElement): boolean {
    if (!element.matches('button, [role="button"]') || cardRoot(element)) return false;
    return element.matches('.semi-button-primary')
        && (element.classList.contains('!min-w-[150px]') || PLAY_PATTERN.test(text(element)));
}

function isDetailAction(element: HTMLElement): boolean {
    return !cardRoot(element) && DETAIL_ACTION_PATTERN.test(text(element))
        && element.matches('button, [role="button"], div.cursor-pointer.rounded-full[title]');
}

function isEpisodeButton(element: HTMLElement): boolean {
    return element.matches('button') && Array.from(element.querySelectorAll('a[href]')).some(isEpisodeLink);
}

function isEmptyAction(element: HTMLElement): boolean {
    const empty = element.closest(EMPTY_SELECTOR);
    if (!empty || !element.matches(EMPTY_ACTION_SELECTOR)) return false;
    const parentAction = element.parentElement?.closest(EMPTY_ACTION_SELECTOR);
    return !parentAction || !empty.contains(parentAction);
}

function isVersionButton(element: HTMLElement): boolean {
    return element.matches('button') && element.classList.contains('!box-border')
        && element.classList.contains('!h-9') && element.classList.contains('!px-6')
        && Boolean(element.parentElement?.matches(VERSION_GROUP_SELECTOR));
}

export function streamSelectorType(element: HTMLElement): 'subtitle' | 'audio' | null {
    if (!element.matches(STREAM_TRIGGER_SELECTOR) || cardRoot(element)) return null;
    const label = element.querySelector<HTMLElement>(':scope > span.flex.shrink-0.text-base.leading-base');
    if (!label || !element.querySelector(':scope > svg')) return null;
    if (/字幕|subtitles?/i.test(text(label))) return 'subtitle';
    if (/音轨|音频|audio/i.test(text(label))) return 'audio';
    return null;
}

function isSubtitleRow(element: HTMLElement): boolean {
    return element.matches(SUBTITLE_ROW_SELECTOR) && Boolean(element.closest(TV_TRANSIENT_SCOPE_SELECTOR));
}

function isSeasonOpener(element: HTMLElement): boolean {
    return element.matches('button') && element.classList.contains('!rounded-full')
        && Boolean(element.closest(SEASON_TOOLBAR_SELECTOR))
        && Boolean(element.querySelector('div.flex.items-center > span'))
        && Boolean(element.querySelector('svg[class~="-rotate-90"]'));
}

function supportedPage(scope: HTMLElement): boolean {
    const path = scope.ownerDocument.location?.pathname.replace(/^\/v(?=\/|$)/, '') || '/';
    return path === '/' || /^\/(?:favorite|library\/[^/]+|list\/(?:all|movie|tv|live|other)|(?:movie|other|person|folder)\/[^/]+|tv(?:\/(?:season|episode))?\/[^/]+)\/?$/.test(path);
}

export function isTvHeaderSearchButton(element: HTMLElement): boolean {
    return element.matches('button') && element.closest(HEADER_SELECTOR) !== null
        && element.querySelector(HEADER_SEARCH_ICON_SELECTOR) !== null;
}

export function isTvHeaderSearchInput(element: HTMLElement): element is HTMLInputElement {
    return element instanceof HTMLInputElement && ['text', 'search'].includes(element.type)
        && !element.disabled && !element.readOnly && element.closest(TV_HEADER_SEARCH_SCOPE_SELECTOR) !== null;
}

export function isTvHeaderSearchTarget(element: HTMLElement): boolean {
    return isTvHeaderSearchButton(element) || isTvHeaderSearchInput(element);
}

export function tvHeaderSearchButton(scope: HTMLElement): HTMLElement | null {
    return Array.from(scope.querySelectorAll<HTMLElement>(`${HEADER_SELECTOR} button`)).find(isTvHeaderSearchButton) ?? null;
}

export function tvHeaderSearchScope(element: HTMLElement): HTMLElement | null {
    const scope = element.closest<HTMLElement>(TV_HEADER_SEARCH_SCOPE_SELECTOR);
    return scope?.querySelector('input') ? scope : null;
}

export function tvHeaderSearchInput(header: HTMLElement, isNavigable: Navigable): HTMLInputElement | null {
    return Array.from(header.querySelectorAll<HTMLElement>('input')).find((element): element is HTMLInputElement =>
        isTvHeaderSearchInput(element) && isNavigable(element)) ?? null;
}

export function classifyTvTarget(element: HTMLElement): TvTargetKind | null {
    if (element.matches('[data-fntv-home-category]')) return 'card';
    if (element.matches('[data-fntv-home-target="true"]')) return 'navigation';
    if (isTvHeaderSearchTarget(element)) return 'action';
    if (isCard(element)) return isEpisodeLink(cardLink(element) ?? element) ? 'episode' : 'card';
    if (isEpisodePoster(element)) return 'episode';
    if (isNavigation(element)) return 'navigation';
    if (isPrimary(element)) return 'primary';
    if (isEpisodeButton(element) || (element.matches('a[href]') && isEpisodeLink(element))) return 'episode';
    if (element.matches(TAB_SELECTOR) || element.matches(EPISODE_RANGE_SELECTOR)) return 'tab';
    if (isDetailAction(element)) return 'action';
    if (synopsisAction(element)) return 'action';
    if (isEmptyAction(element)) return 'action';
    if (isVersionButton(element) || streamSelectorType(element) || isSubtitleRow(element) || isSeasonOpener(element)) return 'action';
    return null;
}

/** Return null for login, settings and dialogs so their normal controls remain usable. */
export function collectTvTargets(scope: HTMLElement, isNavigable: Navigable): HTMLElement[] | null {
    if (scope.matches(TV_TRANSIENT_SCOPE_SELECTOR)) {
        const rows = Array.from(scope.querySelectorAll<HTMLElement>(SUBTITLE_ROW_SELECTOR));
        const buttons = Array.from(scope.querySelectorAll<HTMLElement>('button, [role="button"]'))
            .filter(element => !element.closest(SUBTITLE_ROW_SELECTOR));
        return [...buttons, ...rows].filter(element => !isUnavailable(element) && isNavigable(element));
    }
    if (scope.matches(DIALOG_SELECTOR) || scope.closest(DIALOG_SELECTOR) || !supportedPage(scope)) return null;
    const cards = Array.from(scope.querySelectorAll<HTMLElement>(CARD_SELECTOR))
        .filter(isCard)
        .flatMap(card => {
            const regions = tvEpisodeCardRegions(card);
            return regions ? [regions.poster, regions.details] : [card];
        })
        .filter(element => !isUnavailable(element) && isNavigable(element));
    const controls = Array.from(scope.querySelectorAll<HTMLElement>(
        `a[href], button, [role="button"], ${TAB_SELECTOR}, .semi-navigation-item, div.cursor-pointer.rounded-full[title], ${SYNOPSIS_SELECTOR}, ${EMPTY_SELECTOR} .cursor-pointer, ${STREAM_TRIGGER_SELECTOR}, ${EPISODE_RANGE_SELECTOR}`,
    )).filter(element => !cardRoot(element) && !isUnavailable(element) && isNavigable(element));
    const targets = controls.filter(element => classifyTvTarget(element) !== null);
    targets.push(...Array.from(scope.querySelectorAll<HTMLElement>('input')).filter(element =>
        isTvHeaderSearchInput(element) && isNavigable(element)));
    if (scope.matches('[data-header-search-overlay]') || tvHeaderSearchScope(scope) === scope) {
        targets.push(...Array.from(scope.querySelectorAll<HTMLElement>('input, textarea, button, [role="button"]'))
            .filter(element => !cardRoot(element) && !isUnavailable(element) && isNavigable(element)));
    }
    // A normal FNTV detail page can also contain numbered episode buttons. Its
    // child anchor is one control with the outer button, keeping the whole hitbox.
    const episodeButtons = targets.filter(isEpisodeButton);
    const unique = [...cards, ...targets].filter((element, index, all) =>
        all.indexOf(element) === index
        && !episodeButtons.some(button => button !== element && button.contains(element)));
    // A recognized empty page keeps its semantic scope while content is loading.
    return unique.sort((left, right) => left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
}

export function preferredTvTarget(targets: HTMLElement[]): HTMLElement | null {
    return targets.find(isPrimary)
        ?? targets.find(element => isCard(element) || isEpisodePoster(element))
        ?? targets.find(isEmptyAction)
        ?? targets.find(element => (isSubtitleRow(element) || element.matches('.semi-dropdown-item, [role="menuitem"]'))
            && element.classList.contains('bg-[var(--semi-color-fill-0)]'))
        ?? targets.find(isSubtitleRow)
        ?? targets.find(element => element.matches('[aria-selected="true"], .semi-tabs-tab-active'))
        ?? targets.find(element => element.matches('.trim-mc__sidebar--active-item, [aria-current="page"]'))
        ?? targets[0] ?? null;
}

function playEpisodeLink(link: HTMLElement): boolean {
    const itemGuid = extractItemGuidFromUrl(link.getAttribute('href') ?? '');
    if (!itemGuid) return false;
    // Numeric episode cells have no play overlay. Reuse the application's
    // configured playback entry with the selected episode's original GUID.
    void getPlayButtonConfig().then(config => {
        if (config.hideOriginalPlayButton) sendPlayEvent(itemGuid);
        else link.click();
    }).catch(() => link.click());
    return true;
}

/** Let FNTV retain its own routing, data loading and play interception. */
export function activateTvTarget(element: HTMLElement): boolean {
    const card = cardRoot(element);
    if (card?.matches('.continue-card-root') && isCard(card)) {
        // Continue cards link to their season's details, while this original
        // handler retains the actual episode, selected source and saved position.
        const play = card.querySelector<HTMLElement>('[data-id="play"], .play-mask__btn--play');
        if (play && !isUnavailable(play)) play.click();
        return true;
    }
    if (card && (isEpisodePoster(element) || isCard(element) && isEpisodeLink(cardLink(card) ?? card))) {
        const play = card.querySelector<HTMLElement>('[data-id="play"], .play-mask__btn--play');
        if (play) {
            if (!isUnavailable(play)) play.click();
            return true;
        }
        const link = cardLink(card);
        return link ? playEpisodeLink(link) : false;
    }
    if (isCard(element)) {
        (cardLink(element) ?? element).click();
        return true;
    }
    if (isEpisodeButton(element)) {
        const link = Array.from(element.querySelectorAll<HTMLElement>('a[href]')).find(isEpisodeLink);
        return link ? playEpisodeLink(link) : false;
    }
    const synopsis = synopsisAction(element);
    if (synopsis) {
        synopsis.click();
        return true;
    }
    if (streamSelectorType(element)) {
        const rect = element.getBoundingClientRect();
        const coordinates = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
        element.dispatchEvent(new PointerEvent('pointerover', { ...coordinates, bubbles: true, pointerType: 'mouse' }));
        element.dispatchEvent(new MouseEvent('mouseover', { ...coordinates, bubbles: true, relatedTarget: null }));
        element.dispatchEvent(new MouseEvent('mouseenter', { ...coordinates, relatedTarget: null }));
        return true;
    }
    if (isSubtitleRow(element)) {
        element.querySelector<HTMLElement>(':scope > div.flex.size-full.items-center')?.click();
        return true;
    }
    return false;
}

/** These original web controls use hover to open their selection panel. */
export function tvTargetOpensOnHover(element: HTMLElement): boolean {
    return streamSelectorType(element) !== null;
}

/** Invoke the subtitle panel's original delayed mouse-leave close handler. */
export function closeTvTransientScope(scope: HTMLElement): boolean {
    if (!scope.matches(TV_TRANSIENT_SCOPE_SELECTOR)) return false;
    // Move the source component's synthetic hover point outside its bridge so
    // its existing leave handler can close even after physical mouse movement.
    scope.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: -10000, clientY: -10000 }));
    scope.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: scope.ownerDocument.body }));
    scope.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: scope.ownerDocument.body }));
    return true;
}

/** Group each media rail or grid for controller row memory. */
export function tvTargetGroup(element: HTMLElement): HTMLElement {
    if (element.matches(`${FILTER_OPTION_SELECTOR}, ${EPISODE_RANGE_SELECTOR}`)) return element.parentElement ?? element;
    const root = cardRoot(element);
    if (!root) return element.parentElement ?? element;
    let parent = root.parentElement;
    for (let depth = 0; parent && depth < 5; depth += 1, parent = parent.parentElement) {
        if (parent.matches('.swiper-wrapper, [role="list"], [class~="w-max"], .grid, .flex-wrap')) return parent;
        if (parent.querySelectorAll(CARD_SELECTOR).length > 1) return parent;
    }
    return root.parentElement ?? root;
}

function actionElement(element: HTMLElement): HTMLElement {
    return element.matches('button, a[href], [role="button"], .cursor-pointer') ? element
        : element.querySelector<HTMLElement>('button, a[href], [role="button"], .cursor-pointer') ?? element;
}

function contextualControls(scope: HTMLElement): TvContextAction[] {
    const actions: TvContextAction[] = [];
    const labelled = Array.from(scope.querySelectorAll<HTMLElement>('button, [role="button"], div[title], [aria-label]'));
    for (const element of labelled) {
        if (cardRoot(element)) continue;
        const name = text(element);
        if (/^(筛选|filter)$/i.test(name)) actions.push({ element: actionElement(element), label: name });
        else if (/排序|sort|切换.*(?:视图|海报)|switch.*view|更多|more/i.test(name)) {
            actions.push({ element: actionElement(element), label: name });
        }
    }
    // The real list filter trigger is a div and its arrow is a second nested
    // cursor target. Select the single click handler around the label.
    for (const element of Array.from(scope.querySelectorAll<HTMLElement>('div.whitespace-nowrap.text-base.leading-base'))) {
        if (/^(筛选|filter)$/i.test(text(element)) && element.parentElement) {
            actions.push({ element: element.parentElement, label: text(element) });
        }
    }
    // Both sort and view selectors use FNTV's rounded dropdown-trigger component.
    for (const element of Array.from(scope.querySelectorAll<HTMLElement>('div.relative.h-9.w-max.cursor-pointer.rounded-full.pl-4.pr-3'))) {
        const name = text(element);
        if (name) actions.push({ element, label: element.querySelector('div.relative.flex.h-full') ? `排序 · ${name}` : name });
    }
    for (const element of Array.from(scope.querySelectorAll<HTMLElement>(`${DETAIL_ACTIONBAR_SELECTOR} div.cursor-pointer.rounded-full[title=""]`))) {
        if (element.classList.contains('size-[54px]') && !cardRoot(element)) {
            actions.push({ element, label: '更多操作' });
        }
    }
    for (const element of Array.from(scope.querySelectorAll<HTMLElement>(`${SEASON_TOOLBAR_SELECTOR} > div[title]`))) {
        const control = element.querySelector<HTMLElement>('.cursor-pointer[class~="!w-[68px]"][class~="!h-[36px]"]');
        if (control) actions.push({ element: control, label: text(element) });
    }
    const headerEntries = [
        { path: 'M11 4a7 7', label: '搜索' },
        { path: 'M11.9 14.164', label: '账户' },
        { path: 'M17.292 2.402', label: '设置' },
    ];
    // The current header's icon-only buttons have no labels. Their original
    // SVG paths distinguish search, user account and server settings controls.
    for (const header of Array.from(scope.querySelectorAll<HTMLElement>(HEADER_SELECTOR))) {
        for (const entry of headerEntries) {
            const icon = header.querySelector(`button svg path[d^="${entry.path}"]`);
            const button = icon?.closest<HTMLElement>('button');
            if (button) actions.push({ element: button, label: entry.label });
        }
    }
    return actions;
}

export function tvContextActions(
    scope: HTMLElement,
    focused: HTMLElement | null,
    isNavigable: Navigable,
): TvContextAction[] {
    const actions: TvContextAction[] = [];
    const card = focused && cardRoot(focused);
    if (card && isNavigable(card)) {
        const play = card.querySelector<HTMLElement>('[data-id="play"], .play-mask__btn--play');
        if (play && !isUnavailable(play)) actions.push({ element: play, label: '播放' });
        const details = cardLink(card);
        if (details && isEpisodeLink(details) && !isUnavailable(details)) {
            actions.push({ element: details, label: '剧集详情' });
        }
        for (const element of Array.from(card.querySelectorAll<HTMLElement>('[title], [aria-label]'))) {
            const name = text(element);
            if (DETAIL_ACTION_PATTERN.test(name)
                && element.querySelector('[class~="group/icon-box"].cursor-pointer')) {
                const control = actionElement(element);
                if (!isUnavailable(control)) actions.push({ element: control, label: name });
            }
        }
        const menu = card.querySelector<HTMLElement>('[data-id="dropdown"], [aria-haspopup="menu"]');
        if (menu && !isUnavailable(menu)) actions.push({ element: actionElement(menu), label: '更多操作' });
        const icons = Array.from(card.querySelectorAll<HTMLElement>('[class~="group/icon-box"].cursor-pointer'));
        const more = icons.find(element => !element.closest('[title], [aria-label]'));
        if (more && !menu && !isUnavailable(more)) actions.push({ element: more, label: '更多操作' });
    }
    if (focused && isEpisodeButton(focused)) {
        const details = Array.from(focused.querySelectorAll<HTMLElement>('a[href]')).find(isEpisodeLink);
        if (details && !isUnavailable(details)) actions.push({ element: details, label: '剧集详情' });
    }
    actions.push(...contextualControls(scope).filter(action => isNavigable(action.element)));
    return actions.filter((action, index, all) => all.findIndex(other =>
        other.element === action.element || other.label === action.label && other.element.contains(action.element)) === index);
}
