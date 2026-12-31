import {
    getOriginalPlayerHoverToken, isOpenOriginalPlayerScope,
    parkOriginalPlayerHover, releaseOriginalPlayerHover,
} from './originalPlayer';

const MENU_SELECTOR = 'ul.semi-dropdown-menu[role="menu"]';
const ROW_SELECTOR = ':scope > li[role="menuitem"]';
const RATE_PATTERN = /^\d+(?:\.\d+)?\s*[x×]$/i;

const STYLES = `
[data-fntv-speed-native-trigger="true"] {
    visibility: visible !important; pointer-events: auto !important;
}
[data-fntv-speed-closing="true"] { visibility: hidden !important; pointer-events: none !important; }
html[data-fntv-web-player-active="true"] .trim-ui__player-shared-mount-point-wrapper:has([data-fntv-player-speed="true"]) {
    z-index: 2147483643 !important; pointer-events: none;
}
.semi-portal-inner:has([data-fntv-player-speed="true"]) {
    position: fixed !important; inset: 0 !important; width: 100vw !important;
    height: 100vh !important; transform: none !important; pointer-events: none;
    z-index: 2147483643 !important;
}
[data-fntv-speed-flat="true"] { display: contents !important; }
[data-fntv-speed-wrapper="true"] {
    position: static !important; transform: none !important;
    width: auto !important; max-width: none !important;
    background: transparent !important; border: 0 !important; box-shadow: none !important;
}
[data-fntv-player-speed="true"] {
    --speed-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: fixed !important; left: 50% !important; right: auto !important;
    top: 55.83vh !important; bottom: 0 !important;
    width: calc(1200 * var(--speed-unit)) !important; height: auto !important;
    max-width: 95vw !important; max-height: none !important;
    transform: translateX(-50%) !important; box-sizing: border-box;
    display: flex !important; flex-direction: column;
    align-items: stretch !important; gap: calc(8 * var(--speed-unit));
    overflow: auto; scrollbar-width: none;
    padding: calc(40 * var(--speed-unit)) calc(25 * var(--speed-unit)) !important;
    margin: 0 !important; border: 0 !important; border-radius: 0 !important;
    background: transparent !important; box-shadow: none !important;
    pointer-events: auto; z-index: 2147483644 !important;
}
[data-fntv-player-speed="true"]::-webkit-scrollbar { display: none; }
[data-fntv-player-speed="true"] > li[role="menuitem"] {
    display: flex !important; flex: none; align-items: center;
    position: relative; box-sizing: border-box; height: calc(80 * var(--speed-unit)) !important;
    min-height: calc(80 * var(--speed-unit)) !important;
    width: 100% !important; max-width: none !important;
    padding: calc(16 * var(--speed-unit)) calc(88 * var(--speed-unit)) !important;
    margin: 0 !important; border-radius: calc(6 * var(--speed-unit)) !important;
    color: #ffffffcc !important; background: #ffffff14 !important;
    font: calc(28 * var(--speed-unit))/1.3 'Microsoft YaHei', sans-serif;
}
[data-fntv-player-speed="true"] > li[role="menuitem"] * {
    font-size: inherit !important; line-height: inherit !important;
    font-weight: 400 !important; color: inherit !important;
}
[data-fntv-player-speed="true"] > li[aria-selected="true"] { color: #fff !important; }
[data-fntv-player-speed="true"] > li svg {
    position: absolute; left: calc(36 * var(--speed-unit));
    width: calc(30 * var(--speed-unit)); height: calc(30 * var(--speed-unit));
}
html[data-fntv-gamepad="active"] [data-fntv-player-speed="true"] > li[data-fntv-gamepad-focus="true"] {
    outline: none !important; box-shadow: none !important;
    background: #fff !important; color: #101114 !important;
    transform: scale(1.04); transform-origin: center;
}
`;

/** Styles the original speed dropdown, retaining its values and selection handlers. */
export class TvSpeedPresentation {
    private readonly style = document.createElement('style');
    private readonly marked = new Map<HTMLElement, Map<string, string | null>>();
    private readonly orders = new Map<HTMLElement, string>();
    private menu: HTMLElement | null = null;
    private menuHoverToken: string | null = null;

    constructor() {
        this.style.id = 'fntv-tv-speed-style';
        this.style.textContent = STYLES;
        document.head.appendChild(this.style);
        document.addEventListener('mouseout', this.keepOpen, true);
        document.addEventListener('mouseleave', this.keepOpen, true);
    }

    refresh(): void {
        const controls = document.querySelector<HTMLElement>('#fntv-web-player-controls');
        const active = controls?.dataset.layer === 'tabs' || controls?.dataset.layer === 'original';
        const tab = controls?.querySelector<HTMLElement>('[data-web-player-tab][aria-selected="true"]');
        if (!active || tab?.dataset.webPlayerTab !== '倍速') {
            releaseOriginalPlayerHover();
            this.clear(true);
            return;
        }
        const menu = active && tab?.dataset.webPlayerTab === '倍速'
            ? Array.from(document.querySelectorAll<HTMLElement>(MENU_SELECTOR)).find(element => {
                if (!isOpenOriginalPlayerScope(element)) return false;
                const rows = Array.from(element.querySelectorAll<HTMLElement>(ROW_SELECTOR));
                return rows.length > 0 && rows.every(row => RATE_PATTERN.test(row.textContent?.trim() ?? ''));
            }) ?? null : null;
        if (menu !== this.menu) {
            this.clear(menu !== null);
            this.menu = menu;
            this.menuHoverToken = menu ? getOriginalPlayerHoverToken() : null;
        }
        if (!menu || !this.isReady(menu)) return;
        this.mark(menu, 'data-fntv-player-speed', 'true');
        const portal = menu.closest<HTMLElement>('.semi-portal-inner');
        if (portal) {
            for (let parent = menu.parentElement; parent && parent !== portal; parent = parent.parentElement) {
                this.mark(parent, parent.matches('.semi-dropdown-wrapper')
                    ? 'data-fntv-speed-wrapper' : 'data-fntv-speed-flat', 'true');
            }
        }
        for (const row of Array.from(menu.querySelectorAll<HTMLElement>(ROW_SELECTOR))) {
            const selected = row.querySelector('svg') !== null;
            this.mark(row, 'aria-selected', String(selected));
            if (!this.orders.has(row)) this.orders.set(row, row.style.order);
            const order = String(Math.round(Number.parseFloat(row.textContent ?? '') * 100));
            if (row.style.order !== order) row.style.order = order;
        }
        if (this.isReady(menu) && this.menuHoverToken) {
            // Semi verifies :hover while inserting its portal. Leave only after it is shown.
            parkOriginalPlayerHover(this.menuHoverToken);
        }
    }

    isReady(scope: HTMLElement): boolean {
        if (scope !== this.menu || !isOpenOriginalPlayerScope(scope)) return false;
        const wrapper = scope.closest('.semi-dropdown-wrapper');
        const rows = Array.from(scope.querySelectorAll<HTMLElement>(ROW_SELECTOR));
        return (!wrapper || wrapper.classList.contains('semi-dropdown-wrapper-show'))
            && rows.length > 0 && rows.every(row => RATE_PATTERN.test(row.textContent?.trim() ?? ''));
    }

    private keepOpen = (event: MouseEvent): void => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const selected = document.querySelector<HTMLElement>('#fntv-web-player-controls [data-web-player-tab][aria-selected="true"]');
        if (selected?.dataset.webPlayerTab !== '倍速') return;
        if (target.closest('[data-fntv-player-outgoing="true"], [data-fntv-speed-closing="true"]')) return;
        const wrapper = this.menu?.closest('.semi-dropdown-wrapper');
        if (target.closest('[data-fntv-speed-native-trigger="true"]')
            || this.menu && isOpenOriginalPlayerScope(this.menu)
                && (this.menu.contains(target) || wrapper?.contains(target))) {
            event.stopPropagation();
        }
    };

    private mark(element: HTMLElement, name: string, value: string): void {
        const saved = this.marked.get(element) ?? new Map<string, string | null>();
        if (!saved.has(name)) saved.set(name, element.getAttribute(name));
        this.marked.set(element, saved);
        if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    }

    private clear(preserveTrigger = false): void {
        if (!preserveTrigger && this.menuHoverToken) releaseOriginalPlayerHover(this.menuHoverToken);
        this.menuHoverToken = null;
        for (const [element, attributes] of this.marked) {
            for (const [name, original] of attributes) {
                if (original === null) element.removeAttribute(name);
                else element.setAttribute(name, original);
            }
        }
        this.marked.clear();
        for (const [row, order] of this.orders) row.style.order = order;
        this.orders.clear();
        this.menu = null;
    }

    dispose(): void {
        document.removeEventListener('mouseout', this.keepOpen, true);
        document.removeEventListener('mouseleave', this.keepOpen, true);
        releaseOriginalPlayerHover();
        this.clear(true);
        this.style.remove();
    }
}
