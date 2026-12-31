import { TV_DETAIL_PRESENTATION_STYLES } from './tvDetailPresentationStyles';
import { streamSelectorType } from './tvNavigation';

const DETAIL_ROOT_SELECTOR = 'div.flex.flex-col.gap-3[class~="mb-[46px]"]';
const ACTIONS_SELECTOR = 'div.relative.flex.items-center.gap-2[class~="h-[54px]"]';
const SUMMARY_SELECTOR = 'div.text-justify[class~="text-[15px]"][class~="leading-[23px]"]';
const VERSION_SELECTOR = 'div.mb-10.flex.w-full.flex-wrap.items-center.gap-2[class~="mt-[30px]"]';
const OLD_HERO_SELECTOR = 'div.semi-always-dark.relative.box-border.flex.w-full.justify-between[class~="px-[46px]"]';
const ROOT_ATTRIBUTE = 'data-fntv-tv-detail';
const PART_ATTRIBUTE = 'data-fntv-detail-part';
const FLAT_ATTRIBUTE = 'data-fntv-detail-flat';

type DetailKind = 'movie' | 'tv' | 'season' | 'episode' | 'other';
type DetailPart = 'title' | 'subtitle' | 'metadata' | 'summary' | 'progress' | 'actions' | 'versions' | 'streams' | 'poster' | 'background' | 'shade';
type PresentationAttributes = Map<string, string>;

function detailKind(): DetailKind | null {
    const path = window.location.pathname.replace(/^\/v(?=\/|$)/, '').replace(/\/$/, '');
    if (/^\/tv\/season\/[^/]+$/.test(path)) return 'season';
    if (/^\/tv\/episode\/[^/]+$/.test(path)) return 'episode';
    if (/^\/tv\/[^/]+$/.test(path)) return 'tv';
    if (/^\/movie\/[^/]+$/.test(path)) return 'movie';
    if (/^\/other\/[^/]+$/.test(path)) return 'other';
    return null;
}

function htmlElement(element: Element | null | undefined): HTMLElement | null {
    return element instanceof HTMLElement ? element : null;
}

/** Restyles the original detail DOM without replacing its React content or actions. */
export class TvDetailPresentation {
    private readonly style: HTMLStyleElement;
    private marked = new Map<HTMLElement, PresentationAttributes>();
    private disposed = false;

    constructor() {
        this.style = document.createElement('style');
        this.style.id = 'fntv-tv-detail-presentation-style';
        this.style.textContent = TV_DETAIL_PRESENTATION_STYLES;
        document.head.appendChild(this.style);
    }

    refresh(): void {
        if (this.disposed) return;
        const next = new Map<HTMLElement, PresentationAttributes>();
        const kind = detailKind();
        if (!kind) {
            this.apply(next);
            return;
        }
        const hero = document.querySelector<HTMLElement>('.trim-mc__details--key-version')
            ?? Array.from(document.querySelectorAll<HTMLElement>(OLD_HERO_SELECTOR))
                .find(element => element.querySelector(ACTIONS_SELECTOR)) ?? null;
        const root = hero?.closest<HTMLElement>(DETAIL_ROOT_SELECTOR);
        const actions = root?.querySelector<HTMLElement>(ACTIONS_SELECTOR);
        const title = hero?.querySelector<HTMLElement>('div.flex.w-full.items-end');
        // A source loading/error state does not establish a complete detail layout.
        if (!hero || !root || !actions || !title || root.closest('.trim-skeleton-main')) {
            this.apply(next);
            return;
        }
        const mark = (element: HTMLElement, attribute: string, value: string): void => {
            const attributes = next.get(element) ?? new Map<string, string>();
            attributes.set(attribute, value);
            next.set(element, attributes);
        };
        const part = (element: HTMLElement | null, name: DetailPart): void => {
            if (!element || !root.contains(element)) return;
            mark(element, PART_ATTRIBUTE, name);
            for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
                mark(parent, FLAT_ATTRIBUTE, 'true');
            }
        };
        mark(root, ROOT_ATTRIBUTE, kind);
        part(title, 'title');
        const subtitle = htmlElement(title.nextElementSibling);
        if (subtitle?.matches('div.truncate.text-2xl.leading-2xl')) part(subtitle, 'subtitle');
        part(actions, 'actions');
        part(root.querySelector<HTMLElement>(SUMMARY_SELECTOR), 'summary');
        part(root.querySelector<HTMLElement>(VERSION_SELECTOR), 'versions');
        for (const control of Array.from(root.querySelectorAll<HTMLElement>('div.flex.shrink-0.items-center.gap-1'))) {
            const label = control.querySelector(':scope > span.flex.shrink-0.text-base.leading-base')?.textContent ?? '';
            const type = streamSelectorType(control) ?? (/音频|音轨|audio/i.test(label) ? 'audio' : null);
            if (type) mark(control, 'data-fntv-detail-stream', type);
        }
        const progress = root.querySelector<HTMLElement>('div.w-60:has(.semi-progress)')?.parentElement;
        part(progress ?? null, 'progress');

        const actionGroup = actions.parentElement;
        if (actionGroup?.matches('div.flex.w-full.items-center.justify-between[class~="min-h-[54px]"]')) {
            const metadata = htmlElement(actionGroup.lastElementChild);
            if (metadata && metadata !== actions && metadata !== progress) {
                part(htmlElement(metadata.firstElementChild), 'metadata');
                const streamPart = metadata.children.length > 1 ? htmlElement(metadata.lastElementChild) : null;
                part(streamPart, 'streams');
            }
        }
        const posterRow = hero.querySelector<HTMLElement>('div.flex.w-full.justify-between[class~="z-[1]"][class~="pt-[116px]"]');
        if (posterRow) part(htmlElement(posterRow.firstElementChild), 'poster');
        part(hero.querySelector<HTMLElement>(':scope > div.absolute.left-0.top-0'), 'background');
        for (const shade of Array.from(hero.children)) {
            if (shade.classList.contains('gradient') || shade.classList.contains('gradient-for-full')) {
                part(htmlElement(shade), 'shade');
            }
        }
        this.apply(next);
    }

    private apply(next: Map<HTMLElement, PresentationAttributes>): void {
        for (const [element, attributes] of this.marked) {
            const keep = next.get(element);
            for (const attribute of attributes.keys()) {
                if (!keep?.has(attribute)) element.removeAttribute(attribute);
            }
        }
        for (const [element, attributes] of next) {
            for (const [attribute, value] of attributes) {
                if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
            }
        }
        this.marked = next;
    }

    dispose(): void {
        this.disposed = true;
        this.apply(new Map<HTMLElement, PresentationAttributes>());
        this.style.remove();
    }
}
