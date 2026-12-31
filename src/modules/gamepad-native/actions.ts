export const GAMEPAD_BUTTON_ACTIONS = [
    'up', 'down', 'left', 'right', 'confirm', 'back', 'previous', 'next',
    'search', 'menu', 'help', 'toggle-pause', 'volume-up', 'volume-down',
] as const;

export const GAMEPAD_ACTIONS = [
    ...GAMEPAD_BUTTON_ACTIONS, 'left-release', 'right-release', 'seek-cancel',
] as const;

export type GamepadAction = typeof GAMEPAD_ACTIONS[number];

export function isGamepadAction(value: unknown): value is GamepadAction {
    return typeof value === 'string'
        && GAMEPAD_ACTIONS.some((action) => action === value);
}
