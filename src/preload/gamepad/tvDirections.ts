import { findDirectionalItem } from './navigation';
import type { Direction } from './navigation';
import { classifyTvTarget, isTvHeaderSearchTarget, tvEpisodeCardRegions, tvTargetGroup } from './tvNavigation';

type FocusMemory = { element: HTMLElement; identity: string };
type Row = { key: string; group: HTMLElement; items: HTMLElement[] };

function identity(element: HTMLElement): string {
    const link = element.matches('a[href]') ? element
        : element.querySelector(':scope > a[href]') ?? element.querySelector('a[href]');
    const item = element.getAttribute('data-item-guid') ?? element.getAttribute('data-item_guid');
    if (element.id || item || link) return [element.tagName, element.id, item, link?.getAttribute('href')].join('|');
    return [element.getAttribute('aria-label'), element.textContent?.trim().slice(0, 100)].join('|');
}

function groupIdentity(element: HTMLElement): string {
    const path: string[] = [];
    for (let node: HTMLElement | null = element; node && node !== document.body; node = node.parentElement) {
        if (node.id) { path.unshift(`#${node.id}`); break; }
        const siblings = node.parentElement ? Array.from(node.parentElement.children).filter(child => child.tagName === node.tagName) : [];
        path.unshift(`${node.tagName}:${siblings.indexOf(node)}`);
    }
    return path.join('/');
}

function matching(memory: FocusMemory | undefined, targets: HTMLElement[]): HTMLElement | null {
    if (!memory) return null;
    return targets.find((target) => target === memory.element)
        ?? targets.find((target) => identity(target) === memory.identity) ?? null;
}

function contentRows(targets: HTMLElement[]): Row[] {
    const rows: Row[] = [];
    const sorted = targets.filter((target) => {
        const role = classifyTvTarget(target);
        return role && role !== 'navigation';
    }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    for (const target of sorted) {
        const rect = target.getBoundingClientRect();
        const group = tvTargetGroup(target);
        const row = rows.find((candidate) => Math.abs(candidate.items[0].getBoundingClientRect().top - rect.top) < 24);
        if (row) row.items.push(target);
        else rows.push({ key: `${groupIdentity(group)}|${rows.filter(candidate => candidate.group === group).length}`, group, items: [target] });
    }
    for (const row of rows) row.items.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    return rows;
}

/** TV rows keep one remembered poster per row, including after a DOM remount. */
export class TvDirectionalNavigation {
    private rows = new Map<string, FocusMemory>();
    private content = new Map<string, FocusMemory>();
    private navigation = new Map<string, FocusMemory>();

    remember(element: HTMLElement, targets: HTMLElement[], route: string): void {
        const role = classifyTvTarget(element);
        if (!role) return;
        const memory = { element, identity: identity(element) };
        if (role === 'navigation') this.navigation.set(route, memory);
        else {
            if (!isTvHeaderSearchTarget(element)) this.content.set(route, memory);
            const row = contentRows(targets).find((item) => item.items.includes(element));
            if (row) this.rows.set(`${route}|${row.key}`, memory);
        }
        if (this.rows.size > 150) this.rows.delete(this.rows.keys().next().value ?? '');
        if (this.content.size > 30) {
            const oldest = this.content.keys().next().value;
            if (oldest) { this.content.delete(oldest); this.navigation.delete(oldest); }
        }
    }

    move(current: HTMLElement, targets: HTMLElement[], direction: Direction, route: string): HTMLElement | null | undefined {
        const role = classifyTvTarget(current);
        if (!role) return undefined;
        this.remember(current, targets, route);
        const episode = tvEpisodeCardRegions(current);
        if (episode) {
            if (direction === 'down' && current === episode.poster && targets.includes(episode.details)) return episode.details;
            if (direction === 'up' && current === episode.details && targets.includes(episode.poster)) return episode.poster;
        }
        const navigation = targets.filter((target) => classifyTvTarget(target) === 'navigation');
        const rows = contentRows(targets);
        const inNavigation = role === 'navigation';
        if (inNavigation) {
            const currentRect = current.getBoundingClientRect();
            const vertical = navigation.length > 1 && navigation.every((target) =>
                Math.abs(target.getBoundingClientRect().left - currentRect.left) < 30);
            const intoContent = vertical ? direction === 'right' : direction === 'down';
            if (intoContent) {
                const content = rows.flatMap((row) => row.items).filter(target => !isTvHeaderSearchTarget(target));
                return matching(this.content.get(route), content) ?? content[0] ?? null;
            }
            return this.nearest(current, navigation, direction);
        }
        const rowIndex = rows.findIndex((row) => row.items.includes(current));
        const row = rows[rowIndex];
        if (!row) return undefined;
        if (direction === 'left' || direction === 'right') {
            const adjacent = row.items[row.items.indexOf(current) + (direction === 'left' ? -1 : 1)];
            if (adjacent) return tvEpisodeCardRegions(adjacent)?.poster ?? adjacent;
            // The web app has a side navigation rail. Enter it only at the left edge.
            if (direction === 'left' && (role === 'card' || role === 'episode')) {
                const toLeft = navigation.filter((target) => target.getBoundingClientRect().right <= current.getBoundingClientRect().left + 12);
                return matching(this.navigation.get(route), toLeft)
                    ?? toLeft.find(target => target.matches('[aria-current="page"], [aria-selected="true"], .trim-mc__sidebar--active-item'))
                    ?? this.nearest(current, toLeft, 'left');
            }
            return null;
        }
        const targetRow = rows[rowIndex + (direction === 'up' ? -1 : 1)];
        if (targetRow) {
            return matching(this.rows.get(`${route}|${targetRow.key}`), targetRow.items)
                ?? this.nearest(current, targetRow.items, direction);
        }
        if (direction === 'up') {
            const above = navigation.filter((target) => target.getBoundingClientRect().bottom <= current.getBoundingClientRect().top + 12);
            return matching(this.navigation.get(route), above)
                ?? above.find((target) => target.matches('[aria-current="page"], [aria-selected="true"], .semi-tabs-tab-active'))
                ?? this.nearest(current, above, 'up');
        }
        return null;
    }

    private nearest(current: HTMLElement, targets: HTMLElement[], direction: Direction): HTMLElement | null {
        return findDirectionalItem(current.getBoundingClientRect(), targets.filter((target) => target !== current)
            .map((target) => ({ value: target, rect: target.getBoundingClientRect() })), direction);
    }

    firstRow(targets: HTMLElement[], route: string): HTMLElement | null {
        const row = contentRows(targets).find(item => item.items.some(target => !isTvHeaderSearchTarget(target)));
        return row ? matching(this.rows.get(`${route}|${row.key}`), row.items) ?? row.items[0] : null;
    }

    isFirstRow(element: HTMLElement, targets: HTMLElement[]): boolean {
        return contentRows(targets).find(item => item.items.some(target => !isTvHeaderSearchTarget(target)))?.items.includes(element) ?? false;
    }

    clear(): void {
        this.rows.clear();
        this.content.clear();
        this.navigation.clear();
    }
}
