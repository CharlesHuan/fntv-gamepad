export type Direction = 'up' | 'down' | 'left' | 'right';

export interface NavigationRect {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
}

export interface PositionedItem<T> {
    value: T;
    rect: NavigationRect;
}

/** Prefer an overlapping row/column before moving diagonally to another group. */
export function findDirectionalItem<T>(
    origin: NavigationRect,
    candidates: PositionedItem<T>[],
    direction: Direction,
): T | null {
    const horizontal = direction === 'left' || direction === 'right';
    const sign = direction === 'left' || direction === 'up' ? -1 : 1;
    const originMain = horizontal ? (origin.left + origin.right) / 2 : (origin.top + origin.bottom) / 2;
    const originCrossStart = horizontal ? origin.top : origin.left;
    const originCrossEnd = horizontal ? origin.bottom : origin.right;
    let nearest: T | null = null;
    let nearestScore = Infinity;

    for (const candidate of candidates) {
        const rect = candidate.rect;
        const main = horizontal ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2;
        const distance = (main - originMain) * sign;
        if (distance <= 2) continue;

        const crossStart = horizontal ? rect.top : rect.left;
        const crossEnd = horizontal ? rect.bottom : rect.right;
        const crossDistance = Math.abs((crossStart + crossEnd - originCrossStart - originCrossEnd) / 2);
        const overlaps = crossStart < originCrossEnd - 2 && crossEnd > originCrossStart + 2;
        const score = distance + crossDistance * 3 + (overlaps ? 0 : 10000);
        if (score < nearestScore) {
            nearest = candidate.value;
            nearestScore = score;
        }
    }
    return nearest;
}

export function isDirection(action: string): action is Direction {
    return action === 'up' || action === 'down' || action === 'left' || action === 'right';
}
