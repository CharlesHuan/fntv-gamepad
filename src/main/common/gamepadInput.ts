import type { GamepadAction } from '../../modules/gamepad-native/actions';

export interface ControllerState {
    index: number;
    buttons: number;
    leftTrigger: number;
    rightTrigger: number;
    leftX: number;
    leftY: number;
    rightY?: number;
}

export interface ControllerSnapshot {
    foregroundPid: number;
    controllers: ControllerState[];
}

const BUTTON_ACTIONS: ReadonlyArray<readonly [number, GamepadAction]> = [
    [0x1000, 'confirm'], [0x2000, 'back'], [0x4000, 'toggle-pause'],
    [0x8000, 'search'], [0x0100, 'previous'], [0x0200, 'next'],
    [0x0010, 'menu'], [0x0020, 'help'],
];
const REPEATING_ACTIONS = new Set<GamepadAction>([
    'up', 'down', 'left', 'right', 'volume-up', 'volume-down',
]);
const REPEAT_DELAY_MS = 380;
const REPEAT_INTERVAL_MS = 110;
const STICK_DEAD_ZONE = 15000;

export function parseControllerSnapshot(value: unknown): ControllerSnapshot | null {
    if (!value || typeof value !== 'object') return null;
    const snapshot = value as Partial<ControllerSnapshot>;
    if (!Number.isInteger(snapshot.foregroundPid) || Number(snapshot.foregroundPid) < 0
        || !Array.isArray(snapshot.controllers) || snapshot.controllers.length > 4) return null;

    const indices = new Set<number>();
    for (const pad of snapshot.controllers) {
        if (!pad || typeof pad !== 'object'
            || !Number.isInteger(pad.index) || pad.index < 0 || pad.index > 3 || indices.has(pad.index)
            || !Number.isInteger(pad.buttons) || pad.buttons < 0 || pad.buttons > 65535
            || !Number.isInteger(pad.leftTrigger) || pad.leftTrigger < 0 || pad.leftTrigger > 255
            || !Number.isInteger(pad.rightTrigger) || pad.rightTrigger < 0 || pad.rightTrigger > 255
            || !Number.isInteger(pad.leftX) || Math.abs(pad.leftX) > 32768
            || !Number.isInteger(pad.leftY) || Math.abs(pad.leftY) > 32768
            || pad.rightY !== undefined && (!Number.isInteger(pad.rightY) || pad.rightY < -32768 || pad.rightY > 32767)) return null;
        indices.add(pad.index);
    }
    return snapshot as ControllerSnapshot;
}

function getHeldActions(pad: ControllerState): Set<GamepadAction> {
    const actions = new Set<GamepadAction>();
    for (const [mask, action] of BUTTON_ACTIONS) {
        if ((pad.buttons & mask) !== 0) actions.add(action);
    }

    const vertical = ((pad.buttons & 0x0001) !== 0 || pad.leftY > STICK_DEAD_ZONE ? 1 : 0)
        - ((pad.buttons & 0x0002) !== 0 || pad.leftY < -STICK_DEAD_ZONE ? 1 : 0);
    const horizontal = ((pad.buttons & 0x0008) !== 0 || pad.leftX > STICK_DEAD_ZONE ? 1 : 0)
        - ((pad.buttons & 0x0004) !== 0 || pad.leftX < -STICK_DEAD_ZONE ? 1 : 0);
    const volumeModifier = pad.rightTrigger > 100;
    if (vertical !== 0) {
        if (!volumeModifier) actions.add(vertical > 0 ? 'up' : 'down');
    } else if (horizontal !== 0) {
        actions.add(horizontal > 0 ? 'right' : 'left');
    }
    const rightY = pad.rightY ?? 0;
    const rightVertical = (rightY > STICK_DEAD_ZONE ? 1 : 0) - (rightY < -STICK_DEAD_ZONE ? 1 : 0);
    const volumeDirection = rightVertical + (volumeModifier ? vertical : 0);
    if (volumeDirection !== 0) actions.add(volumeDirection > 0 ? 'volume-up' : 'volume-down');
    return actions;
}

/** Edge-triggered input, scoped to one foreground target and one active controller. */
export class GamepadInput {
    private target: string | null = null;
    private activeIndex: number | null = null;
    private previous = new Set<GamepadAction>();
    private nextRepeat = new Map<GamepadAction, number>();
    private lastSampleAt = 0;
    private seekDirection: 'left' | 'right' | null = null;

    update(snapshot: ControllerSnapshot, target: string | null, now: number): GamepadAction[] {
        const pads = snapshot.controllers;
        const current = pads.find((pad) => pad.index === this.activeIndex);
        const selected = current && getHeldActions(current).size > 0
            ? current
            : pads.find((pad) => getHeldActions(pad).size > 0) ?? current ?? pads[0];
        const held = selected ? getHeldActions(selected) : new Set<GamepadAction>();
        const changedController = selected?.index !== this.activeIndex;
        const lostContinuity = this.lastSampleAt > 0 && now - this.lastSampleAt > 1000;
        this.lastSampleAt = now;
        this.activeIndex = selected?.index ?? null;

        if (target !== this.target || lostContinuity || changedController) {
            const cancelled = this.seekDirection !== null;
            this.seekDirection = null;
            this.target = target;
            this.previous = held;
            this.nextRepeat.clear();
            return cancelled ? ['seek-cancel'] : [];
        }
        if (!target) {
            this.previous = held;
            this.nextRepeat.clear();
            return [];
        }
        const actions: GamepadAction[] = [];
        if (this.seekDirection && !held.has(this.seekDirection)) {
            actions.push(this.seekDirection === 'left' ? 'left-release' : 'right-release');
            this.seekDirection = null;
        }
        for (const action of held) {
            if (!this.previous.has(action)) {
                actions.push(action);
                if (action === 'left' || action === 'right') this.seekDirection = action;
                this.nextRepeat.set(action, now + REPEAT_DELAY_MS);
            } else if (REPEATING_ACTIONS.has(action) && now >= (this.nextRepeat.get(action) ?? Infinity)) {
                actions.push(action);
                this.nextRepeat.set(action, now + REPEAT_INTERVAL_MS);
            }
        }
        for (const action of this.previous) {
            if (!held.has(action)) this.nextRepeat.delete(action);
        }
        this.previous = held;
        return actions;
    }

    reset(): void {
        this.target = null;
        this.activeIndex = null;
        this.previous.clear();
        this.nextRepeat.clear();
        this.lastSampleAt = 0;
        this.seekDirection = null;
    }
}
