import type { GamepadAction } from '../../modules/gamepad-native/actions';
import { overlayHost } from './overlayHost';

interface ScreenControllerOptions {
    handleAction: (action: GamepadAction) => void;
    toggleFullscreen: () => void;
}

interface HeldControl {
    action: GamepadAction;
    button: HTMLButtonElement;
    pointerId: number;
}

const REPEATING_ACTIONS = new Set<GamepadAction>([
    'up', 'down', 'left', 'right', 'volume-up', 'volume-down',
]);

const PANEL_STYLES = `
    :host {
        all: initial;
        position: fixed;
        top: 12px;
        right: 12px;
        bottom: auto;
        left: auto;
        margin: 0;
        padding: 0;
        border: 0;
        width: min(320px, calc(100vw - 24px));
        max-height: calc(100vh - 24px);
        overflow: visible;
        background: transparent;
        color: #f4f5f7;
        font-family: "Segoe UI", "Microsoft YaHei", sans-serif;
        font-size: 13px;
        line-height: 1.4;
        cursor: default;
        z-index: 2147483647;
        color-scheme: dark;
    }
    :host::backdrop { background: transparent; pointer-events: none; }
    * { box-sizing: border-box; }
    .panel {
        max-height: calc(100vh - 24px);
        overflow: auto;
        padding: 12px;
        border: 1px solid #555f73;
        border-radius: 14px;
        background: rgba(21, 26, 36, 0.96);
        box-shadow: 0 8px 28px #0008;
    }
    header { display: flex; align-items: center; gap: 8px; }
    strong { flex: 1; font-size: 14px; font-weight: 600; }
    button {
        appearance: none;
        min-height: 38px;
        border: 1px solid #657084;
        border-radius: 8px;
        background: #30394a;
        color: inherit;
        font: inherit;
        text-align: center;
        cursor: pointer;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
    }
    button:hover { background: #46536a; }
    button[data-held="true"] { background: #b9d7ff; color: #10243d; }
    header button { padding: 5px 10px; }
    .controls { display: grid; gap: 10px; margin-top: 12px; }
    .controls[hidden] { display: none; }
    .row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .directions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
    .directions button { min-height: 42px; font-size: 20px; }
    .directions [data-screen-action="up"] { grid-column: 2; }
    .directions [data-screen-action="left"] { grid-column: 1; grid-row: 2; }
    .directions [data-screen-action="down"] { grid-column: 2; grid-row: 2; }
    .directions [data-screen-action="right"] { grid-column: 3; grid-row: 2; }
    .face { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .face button { min-height: 42px; }
    [data-screen-action="confirm"] { border-color: #77c88b; }
    [data-screen-action="back"] { border-color: #e58c91; }
    [data-screen-action="toggle-pause"] { border-color: #8db6ed; }
    [data-screen-action="search"] { border-color: #e3c77b; }
    @media (max-height: 520px) {
        .panel { padding: 8px; }
        .controls { gap: 6px; margin-top: 8px; }
        button, .directions button, .face button { min-height: 32px; }
    }
`;

/** Pointer controls share the ordinary controller action and seek lifecycle. */
export class ScreenControllerPanel {
    readonly element = document.createElement('div');
    private readonly controls = document.createElement('div');
    private readonly toggle = document.createElement('button');
    private held: HeldControl | undefined;
    private repeatTimer: ReturnType<typeof setTimeout> | undefined;
    private disposed = false;

    constructor(private readonly options: ScreenControllerOptions) {
        this.element.id = 'fntv-screen-controller';
        this.element.dataset.fntvGamepadUi = 'true';
        this.element.dataset.collapsed = 'false';
        const shadow = this.element.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = PANEL_STYLES;
        const panel = document.createElement('section');
        panel.className = 'panel';
        panel.setAttribute('aria-label', '屏内手柄');
        const header = document.createElement('header');
        const title = document.createElement('strong');
        title.textContent = '屏内手柄';
        this.toggle.type = 'button';
        this.toggle.tabIndex = -1;
        this.toggle.dataset.screenToggle = 'true';
        this.toggle.textContent = '收起';
        this.toggle.setAttribute('aria-expanded', 'true');
        this.toggle.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            this.finish(true);
            this.controls.hidden = !this.controls.hidden;
            this.element.dataset.collapsed = String(this.controls.hidden);
            this.toggle.textContent = this.controls.hidden ? '展开' : '收起';
            this.toggle.setAttribute('aria-expanded', String(!this.controls.hidden));
        });
        header.append(title, this.toggle);
        this.controls.className = 'controls';
        this.controls.dataset.screenControls = 'true';
        const shoulders = this.row();
        shoulders.append(this.actionButton('LB', 'previous'), this.actionButton('RB', 'next'));
        const directions = document.createElement('div');
        directions.className = 'directions';
        for (const [label, action] of [
            ['↑', 'up'], ['←', 'left'], ['↓', 'down'], ['→', 'right'],
        ] as const) directions.appendChild(this.actionButton(label, action));
        const face = document.createElement('div');
        face.className = 'face';
        for (const [label, action] of [
            ['X 暂停', 'toggle-pause'], ['Y 搜索', 'search'],
            ['A 确认', 'confirm'], ['B 返回', 'back'],
        ] as const) face.appendChild(this.actionButton(label, action));
        const menus = this.row();
        menus.append(this.actionButton('BACK 帮助', 'help'), this.actionButton('START 菜单', 'menu'));
        const volume = this.row();
        volume.append(this.actionButton('音量 −', 'volume-down'), this.actionButton('音量 +', 'volume-up'));
        const fullscreen = document.createElement('button');
        fullscreen.type = 'button';
        fullscreen.tabIndex = -1;
        fullscreen.textContent = '窗口／全屏';
        fullscreen.dataset.screenFullscreen = 'true';
        fullscreen.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            this.finish(true);
            this.options.toggleFullscreen();
        });
        this.controls.append(shoulders, directions, face, menus, volume, fullscreen);
        panel.append(header, this.controls);
        shadow.append(style, panel);
        for (const type of ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu']) {
            this.element.addEventListener(type, event => {
                event.preventDefault();
                event.stopPropagation();
            });
        }
        document.addEventListener('fullscreenchange', this.handleFullscreenChange);
        window.addEventListener('blur', this.handleBlur);
        window.addEventListener('pagehide', this.dispose);
        this.mount();
    }

    private row(): HTMLElement {
        const row = document.createElement('div');
        row.className = 'row';
        return row;
    }

    private actionButton(label: string, action: GamepadAction): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1;
        button.textContent = label;
        button.dataset.screenAction = action;
        button.setAttribute('aria-label', label);
        button.addEventListener('pointerdown', event => {
            if (event.button !== 0 || this.disposed) return;
            event.preventDefault();
            event.stopPropagation();
            this.finish(true);
            const held = { action, button, pointerId: event.pointerId };
            this.held = held;
            button.dataset.held = 'true';
            try { button.setPointerCapture(event.pointerId); } catch { /* Capture is unavailable for synthetic pointers. */ }
            this.options.handleAction(action);
            if (this.held === held && REPEATING_ACTIONS.has(action)) {
                this.repeatTimer = setTimeout(() => this.repeat(held), 380);
            }
        });
        button.addEventListener('pointerup', event => {
            event.preventDefault();
            event.stopPropagation();
            if (this.held?.pointerId === event.pointerId) this.finish(false);
        });
        button.addEventListener('pointercancel', event => {
            if (this.held?.pointerId === event.pointerId) this.finish(true);
        });
        button.addEventListener('lostpointercapture', event => {
            if (this.held?.pointerId === event.pointerId) this.finish(true);
        });
        return button;
    }

    private repeat(held: HeldControl): void {
        this.repeatTimer = undefined;
        if (this.disposed || this.held !== held) return;
        this.options.handleAction(held.action);
        if (!this.disposed && this.held === held) {
            this.repeatTimer = setTimeout(() => this.repeat(held), 110);
        }
    }

    private finish(cancelled: boolean): void {
        clearTimeout(this.repeatTimer);
        this.repeatTimer = undefined;
        const held = this.held;
        this.held = undefined;
        if (!held) return;
        delete held.button.dataset.held;
        try {
            if (held.button.hasPointerCapture(held.pointerId)) held.button.releasePointerCapture(held.pointerId);
        } catch { /* The page may already have removed the captured pointer. */ }
        if (cancelled) this.options.handleAction('seek-cancel');
        else if (held.action === 'left') this.options.handleAction('left-release');
        else if (held.action === 'right') this.options.handleAction('right-release');
    }

    private mount(): void {
        if (this.disposed) return;
        if (typeof this.element.showPopover === 'function') {
            if (this.element.parentElement !== document.body) document.body.appendChild(this.element);
            this.element.setAttribute('popover', 'manual');
            try {
                if (this.element.matches(':popover-open')) this.element.hidePopover();
                this.element.showPopover();
                return;
            } catch {
                this.element.removeAttribute('popover');
            }
        }
        const host = overlayHost();
        if (this.element.parentElement !== host) host.appendChild(this.element);
    }

    private readonly handleFullscreenChange = (): void => {
        this.finish(true);
        this.mount();
    };

    private readonly handleBlur = (): void => { this.finish(true); };

    readonly dispose = (): void => {
        if (this.disposed) return;
        this.finish(true);
        this.disposed = true;
        document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
        window.removeEventListener('blur', this.handleBlur);
        window.removeEventListener('pagehide', this.dispose);
        this.element.remove();
    };
}
