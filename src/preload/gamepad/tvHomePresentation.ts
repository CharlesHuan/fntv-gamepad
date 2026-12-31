import { activateTvTarget, HEADER_SELECTOR, tvHeaderSearchButton } from './tvNavigation';
import { TV_HOME_PRESENTATION_STYLES } from './tvHomePresentationStyles';

const HOME_SELECTOR = 'div.relative.flex.flex-col.gap-6.pb-6.pr-4';
const SIDEBAR_SELECTOR = 'div.relative.box-border.flex.h-full.flex-col.px-5.py-7[class~="w-[260px]"]';
const CATEGORY_KEYS = ['all', 'movie', 'tv', 'live', 'other'] as const;
type CategoryKey = typeof CATEGORY_KEYS[number];

export interface TvHomePresentationOptions {
    logo?: string;
    categoryImages?: Partial<Record<CategoryKey, string>>;
}

function pagePath(url: string): string {
    try {
        return new URL(url, document.baseURI).pathname.replace(/^\/v(?=\/|$)/, '').replace(/\/$/, '') || '/';
    } catch {
        return '';
    }
}

function text(element: Element | null): string {
    return element?.textContent?.trim() ?? '';
}

function updateText(element: HTMLElement, value: string): void {
    if (element.textContent !== value) element.textContent = value;
}

/** Skins the actual home components. All actions delegate to the mounted web page. */
export class TvHomePresentation {
    private readonly style = document.createElement('style');
    private readonly owned = new Set<HTMLElement>();
    private readonly marked = new Map<HTMLElement, Set<string>>();
    private readonly categories = new Map<CategoryKey, HTMLAnchorElement>();
    private home: HTMLElement | null = null;
    private header: HTMLElement | null = null;
    private sidebar: HTMLElement | null = null;
    private categoryRow: HTMLElement | null = null;
    private clock: HTMLTimeElement | null = null;
    private menuButton: HTMLButtonElement | null = null;
    private menuRole: string | null = null;
    private menuAriaModal: string | null = null;
    private readonly clockTimer: ReturnType<typeof setInterval>;
    private disposed = false;

    constructor(private readonly options: TvHomePresentationOptions) {
        this.style.id = 'fntv-web-home-style';
        this.style.textContent = TV_HOME_PRESENTATION_STYLES;
        document.head.appendChild(this.style);
        this.clockTimer = setInterval(() => this.updateClock(), 30_000);
    }

    refresh(): void {
        if (this.disposed) return;
        const atHome = pagePath(window.location.href) === '/';
        const home = atHome ? Array.from(document.querySelectorAll<HTMLElement>(HOME_SELECTOR))
            .find(element => element.querySelector('.library-card-root:not(.trim-skeleton)')) ?? null : null;
        const header = atHome ? document.querySelector<HTMLElement>(HEADER_SELECTOR) : null;
        const sidebar = atHome ? document.querySelector<HTMLElement>(SIDEBAR_SELECTOR) : null;
        if (!home || !header || !sidebar) {
            if (this.home) this.clear();
            return;
        }
        if (home !== this.home || header !== this.header || sidebar !== this.sidebar
            || !header.querySelector('[data-fntv-home-navigation="true"]')
            || !home.querySelector('[data-fntv-home-section="categories"]')) {
            this.clear();
            this.home = home;
            home.addEventListener('click', this.handleContinueClick, true);
            this.header = header;
            this.sidebar = sidebar;
            document.documentElement.dataset.fntvWebHome = 'true';
            this.mark(home, 'data-fntv-home-root');
            this.mark(header, 'data-fntv-home-header');
            this.mark(sidebar, 'data-fntv-home-sidebar');
            if (header.parentElement?.classList.contains('h-[80px]')) this.mark(header.parentElement, 'data-fntv-home-header-frame');
            if (sidebar.parentElement?.classList.contains('h-full')) this.mark(sidebar.parentElement, 'data-fntv-home-sidebar-frame');
            this.addNavigation();
            this.addCategories();
            this.addMenuClose();
        }
        const search = tvHeaderSearchButton(header);
        if (search) this.mark(search, 'data-fntv-home-search');
        const librarySection = this.sectionOf(home.querySelector('.library-card-root'));
        const continueSection = this.sectionOf(home.querySelector('.continue-card-root'));
        for (const child of Array.from(home.children)) {
            if (!(child instanceof HTMLElement) || this.owned.has(child)) continue;
            const kind = child === librarySection ? 'libraries' : child === continueSection ? 'continue' : 'extra';
            this.mark(child, 'data-fntv-home-section', kind);
        }
        this.syncCategories();
        this.updateClock();
        for (const element of this.marked.keys()) {
            if (!element.isConnected) this.marked.delete(element);
        }
    }

    private mark(element: HTMLElement, attribute: string, value = 'true'): void {
        if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
        const attributes = this.marked.get(element) ?? new Set<string>();
        attributes.add(attribute);
        this.marked.set(element, attributes);
    }

    private own<T extends HTMLElement>(element: T): T {
        this.owned.add(element);
        element.dataset.fntvHomeOwned = 'true';
        return element;
    }

    private sourceLink(path: string): HTMLAnchorElement | null {
        return Array.from(this.sidebar?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])
            .find(link => !link.closest('[data-fntv-home-owned="true"]') && pagePath(link.href) === path) ?? null;
    }

    private link(path: string, label: string): HTMLAnchorElement | null {
        const source = this.sourceLink(path);
        if (!source) return null;
        const link = document.createElement('a');
        link.href = source.href;
        link.className = 'group h-10';
        link.dataset.fntvHomeTarget = 'true';
        link.textContent = label;
        link.addEventListener('click', event => {
            event.preventDefault();
            const live = this.sourceLink(path);
            this.closeMenu();
            live?.click();
        });
        return link;
    }

    private addNavigation(): void {
        const header = this.header;
        if (!header) return;
        const left = header.firstElementChild;
        const right = header.children[1];
        if (!(left instanceof HTMLElement) || !(right instanceof HTMLElement)) return;
        for (const child of Array.from(left.children)) {
            if (child instanceof HTMLElement) this.mark(child, 'data-fntv-home-original-title');
        }
        const navigation = this.own(document.createElement('nav'));
        navigation.dataset.fntvHomeNavigation = 'true';
        navigation.setAttribute('aria-label', '首页导航');
        const home = this.link('/', '首页');
        if (home) home.setAttribute('aria-current', 'page');
        const favorites = this.link('/favorite', '收藏');
        if (home) navigation.appendChild(home);
        if (favorites) navigation.appendChild(favorites);
        left.appendChild(navigation);
        const tools = this.own(document.createElement('div'));
        tools.dataset.fntvHomeTools = 'true';
        const menu = document.createElement('button');
        menu.type = 'button';
        menu.textContent = '☰';
        menu.dataset.fntvHomeTarget = 'true';
        menu.setAttribute('aria-label', '菜单');
        menu.setAttribute('aria-expanded', 'false');
        menu.addEventListener('click', () => this.openMenu());
        this.menuButton = menu;
        this.clock = document.createElement('time');
        tools.append(menu, this.clock);
        if (this.options.logo) {
            const logo = document.createElement('img');
            logo.src = this.options.logo;
            logo.alt = '飞牛TV';
            logo.dataset.fntvHomeLogo = 'true';
            tools.appendChild(logo);
        }
        right.appendChild(tools);
    }

    private sectionOf(card: Element | null): HTMLElement | null {
        let element = card instanceof HTMLElement ? card : null;
        while (element?.parentElement && element.parentElement !== this.home) element = element.parentElement;
        return element?.parentElement === this.home ? element : null;
    }

    private handleContinueClick = (event: MouseEvent): void => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const target = event.target instanceof Element ? event.target : null;
        const card = target?.closest<HTMLElement>('.continue-card-root');
        const play = card?.querySelector<HTMLElement>('[data-id="play"], .play-mask__btn--play');
        const link = target?.closest('a[href]');
        if (!card || !this.home?.contains(card) || !play || !link || !card.contains(link) || play.contains(target)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        activateTvTarget(card);
    };

    private addCategories(): void {
        if (!this.home) return;
        const section = this.own(document.createElement('section'));
        section.dataset.fntvHomeSection = 'categories';
        section.setAttribute('aria-label', '分类');
        const heading = document.createElement('h2');
        heading.textContent = '分类';
        this.categoryRow = document.createElement('div');
        this.categoryRow.dataset.fntvHomeCategoryRow = 'true';
        section.append(heading, this.categoryRow);
        this.home.appendChild(section);
    }

    private syncCategories(): void {
        if (!this.categoryRow) return;
        for (const key of CATEGORY_KEYS) {
            const source = this.sourceLink(`/list/${key}`);
            const existing = this.categories.get(key);
            if (!source) {
                existing?.remove();
                this.categories.delete(key);
                continue;
            }
            let card = existing;
            if (!card) {
                card = this.link(`/list/${key}`, '') ?? undefined;
                if (!card) continue;
                card.dataset.fntvHomeCategory = key;
                const imageUrl = this.options.categoryImages?.[key];
                const sourceIcon = source.querySelector('svg');
                if (imageUrl) {
                    const image = document.createElement('img');
                    image.src = imageUrl;
                    image.alt = '';
                    card.appendChild(image);
                } else if (sourceIcon) {
                    const icon = sourceIcon.cloneNode(true) as SVGElement;
                    icon.setAttribute('aria-hidden', 'true');
                    card.appendChild(icon);
                }
                const label = document.createElement('span');
                label.dataset.fntvHomeCategoryLabel = 'true';
                const count = document.createElement('span');
                count.dataset.fntvHomeCategoryCount = 'true';
                card.append(label, count);
                this.categories.set(key, card);
                this.categoryRow.appendChild(card);
            }
            const label = card.querySelector<HTMLElement>('[data-fntv-home-category-label]');
            const count = card.querySelector<HTMLElement>('[data-fntv-home-category-count]');
            const sourceLabel = source.querySelector<HTMLElement>(':scope > div:nth-child(2) [title]');
            const name = sourceLabel?.getAttribute('title') || text(sourceLabel) || text(source).replace(/\s*\d+\s*$/, '');
            const sourceCount = source.querySelector<HTMLElement>(':scope > div:last-child > span');
            const value = /^\d+$/.test(text(sourceCount)) ? text(sourceCount) : '';
            if (label) updateText(label, name);
            if (count) {
                updateText(count, value);
                if (count.hidden !== !value) count.hidden = !value;
            }
            if (card.getAttribute('aria-label') !== name) card.setAttribute('aria-label', name);
        }
    }

    private addMenuClose(): void {
        if (!this.sidebar) return;
        const close = this.own(document.createElement('button'));
        close.type = 'button';
        close.textContent = '返回';
        close.setAttribute('aria-label', '关闭');
        close.dataset.fntvHomeTarget = 'true';
        close.dataset.fntvHomeMenuClose = 'true';
        close.addEventListener('click', () => this.closeMenu());
        this.sidebar.prepend(close);
    }

    private openMenu(): void {
        if (!this.sidebar || this.sidebar.hasAttribute('data-fntv-home-menu-open')) return;
        this.menuRole = this.sidebar.getAttribute('role');
        this.menuAriaModal = this.sidebar.getAttribute('aria-modal');
        this.sidebar.dataset.fntvHomeMenuOpen = 'true';
        this.sidebar.setAttribute('role', 'dialog');
        this.sidebar.setAttribute('aria-modal', 'true');
        this.menuButton?.setAttribute('aria-expanded', 'true');
    }

    private closeMenu(): void {
        if (!this.sidebar?.hasAttribute('data-fntv-home-menu-open')) return;
        delete this.sidebar.dataset.fntvHomeMenuOpen;
        if (this.menuRole === null) this.sidebar.removeAttribute('role');
        else this.sidebar.setAttribute('role', this.menuRole);
        if (this.menuAriaModal === null) this.sidebar.removeAttribute('aria-modal');
        else this.sidebar.setAttribute('aria-modal', this.menuAriaModal);
        this.menuButton?.setAttribute('aria-expanded', 'false');
    }

    private updateClock(): void {
        if (!this.clock) return;
        const now = new Date();
        updateText(this.clock, `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    }

    private clear(): void {
        this.closeMenu();
        this.home?.removeEventListener('click', this.handleContinueClick, true);
        for (const element of this.owned) element.remove();
        for (const [element, attributes] of this.marked) {
            for (const attribute of attributes) element.removeAttribute(attribute);
        }
        this.owned.clear();
        this.marked.clear();
        this.categories.clear();
        this.home = null;
        this.header = null;
        this.sidebar = null;
        this.categoryRow = null;
        this.clock = null;
        this.menuButton = null;
        delete document.documentElement.dataset.fntvWebHome;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        clearInterval(this.clockTimer);
        this.clear();
        this.style.remove();
    }
}
