import type { GamepadAction } from '../../modules/gamepad-native/actions';
import { setControlValue } from './keyboard';
import { SKIP_TIME_EDITOR_STYLES } from './skipTimeEditorStyles';

const INPUT_SELECTOR = '.trim-ui__player--skip-time-input input[type="time"]';
const POPPER_SELECTOR = '[data-player-popper-content]';
const SCOPE_SELECTOR = 'div.flex.flex-col.gap-1 > p:nth-child(2)';
const MAX_SECONDS = 600;

export interface SkipTimeTarget {
    host: HTMLElement;
    input: HTMLInputElement;
    index: 0 | 1;
    kind: 'opening' | 'ending';
}

// React keeps an optimistic value after a failed save, including while this dialog is closed.
const unconfirmedSkipValues = new WeakMap<HTMLElement, Partial<Record<SkipTimeTarget['kind'], string>>>();

interface SkipSaveAttempt {
    kind: SkipTimeTarget['kind'];
    seconds: number;
    flush(): void;
    cancelBeforeFlush(): void;
    subscribe(listener: (error: string) => void): () => void;
}

// Opening and ending share one original save surface and one toast acknowledgement.
const pendingSkipSaves = new WeakMap<HTMLElement, SkipSaveAttempt>();

export function getSkipTimeTarget(element: Element | null): SkipTimeTarget | null {
    const wrapper = element?.closest('.trim-ui__player--skip-time-input');
    const input = element instanceof HTMLInputElement && element.matches(INPUT_SELECTOR)
        ? element : wrapper?.querySelector<HTMLInputElement>('input[type="time"]');
    const host = input?.closest<HTMLElement>(POPPER_SELECTOR);
    if (!input || !host || input.disabled || input.readOnly) return null;
    const inputs = Array.from(host.querySelectorAll<HTMLInputElement>(INPUT_SELECTOR));
    const index = inputs.indexOf(input);
    if (inputs.length !== 2 || (index !== 0 && index !== 1)) return null;
    return { host, input, index, kind: index === 0 ? 'opening' : 'ending' };
}

function secondsFromInput(input: HTMLInputElement): number {
    const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(input.value);
    return match ? Math.min(MAX_SECONDS, Number(match[1]) * 60 + Number(match[2])) : 0;
}

function inputValue(seconds: number): string {
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function displayDuration(seconds: number): string {
    return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

function setText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
}

function setDisabled(button: HTMLButtonElement, disabled: boolean): void {
    if (button.disabled !== disabled) button.disabled = disabled;
}

function currentVideo(): HTMLVideoElement | null {
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
    return videos.find(video => video.getBoundingClientRect().width > 0) ?? videos[0] ?? null;
}

function sourceOf(video: HTMLVideoElement | null): string {
    return video ? `${video.currentSrc}\n${video.getAttribute('src') ?? ''}` : '';
}

/** Edits the original web inputs, leaving their React blur handler responsible for saving. */
export class SkipTimeEditor {
    private readonly route = window.location.href;
    private readonly video = currentVideo();
    private readonly source = sourceOf(this.video);
    private readonly scope: string;
    private readonly events = new AbortController();
    private readonly main: HTMLElement;
    private readonly picker: HTMLElement;
    private readonly duration: HTMLElement;
    private readonly warning: HTMLElement;
    private readonly current: HTMLButtonElement;
    private readonly currentValue: HTMLElement;
    private readonly custom: HTMLButtonElement;
    private readonly reset: HTMLButtonElement;
    private readonly confirm: HTMLButtonElement;
    private readonly minute: HTMLButtonElement;
    private readonly second: HTMLButtonElement;
    private draft: number;
    private pickerDraft = 0;
    private pickerColumn: 'minute' | 'second' = 'minute';
    private stage: 'main' | 'picker' = 'main';
    private disposed = false;
    private pendingSave = false;
    private saveError = '';
    private saveAttempt: SkipSaveAttempt | null = null;
    private detachSave: (() => void) | null = null;

    constructor(
        private readonly target: SkipTimeTarget,
        private readonly panel: HTMLElement,
        private readonly close: (restore: HTMLInputElement | null) => void,
        private readonly setFocus: (element: HTMLElement) => void,
    ) {
        this.scope = target.host.querySelector(SCOPE_SELECTOR)?.textContent?.trim() ?? '';
        this.draft = secondsFromInput(this.resolveInput() ?? target.input);
        panel.replaceChildren();
        panel.dataset.fntvSkipEditor = 'true';
        panel.dataset.fntvSkipStage = 'main';
        const style = document.createElement('style');
        style.textContent = SKIP_TIME_EDITOR_STYLES;
        panel.appendChild(style);
        this.main = this.element('div', panel);
        this.main.dataset.fntvSkipMain = 'true';
        const title = this.element('h2', this.main, this.title);
        title.id = `fntv-skip-title-${target.index}`;
        panel.setAttribute('aria-labelledby', title.id);
        if (this.scope) this.element('p', this.main, this.scope).className = 'fntv-skip-scope';
        this.element('div', this.main).className = 'fntv-skip-divider';
        this.warning = this.element('p', this.main);
        this.warning.className = 'fntv-skip-warning';
        this.warning.hidden = true;
        this.duration = this.element('p', this.main);
        this.duration.className = 'fntv-skip-duration';
        const currentLabel = target.kind === 'opening' ? '当前播放时间' : '当前剩余时间';
        this.current = this.button(this.main, 'current', `设为${currentLabel}`, () => {
            const seconds = this.currentSeconds();
            if (seconds === null || seconds > MAX_SECONDS) {
                this.saveError = `${this.title}不能超过 10 分钟`;
                this.refresh();
                return;
            }
            this.draft = seconds;
            this.saveError = '';
            this.refresh();
        });
        this.current.className = 'fntv-skip-row';
        this.currentValue = this.element('span', this.current);
        this.currentValue.className = 'fntv-skip-row-label';
        this.element('span', this.current, target.kind === 'opening' ? '设为片头' : '设为片尾')
            .className = 'fntv-skip-row-value';
        this.custom = this.button(this.main, 'custom', `自定义${this.title}`, () => this.openPicker());
        this.custom.className = 'fntv-skip-row';
        this.element('span', this.custom, '自定义').className = 'fntv-skip-row-label';
        this.element('span', this.custom, '›').className = 'fntv-skip-row-value';
        const actions = this.element('div', this.main);
        actions.className = 'fntv-skip-actions';
        this.reset = this.button(actions, 'reset', `重置${this.title}`, () => this.save(0, false));
        this.reset.textContent = '重置';
        this.confirm = this.button(actions, 'confirm', '确定', () => this.save(this.draft, true));
        this.confirm.textContent = '确定';
        this.picker = this.element('div', panel);
        this.picker.dataset.fntvSkipPicker = 'true';
        this.picker.hidden = true;
        this.minute = this.wheel('minute', '分');
        this.second = this.wheel('second', '秒');
        this.video?.addEventListener('timeupdate', this.refresh, { signal: this.events.signal });
        this.video?.addEventListener('loadedmetadata', this.refresh, { signal: this.events.signal });
        this.video?.addEventListener('emptied', this.refresh, { signal: this.events.signal });
        this.refresh();
        if (!this.disposed) this.focusInitial();
    }

    private get title(): string {
        return this.target.kind === 'opening' ? '片头时长' : '片尾时长';
    }

    private element<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        parent.appendChild(element);
        return element;
    }

    private button(parent: HTMLElement, action: string, label: string, onClick: () => void): HTMLButtonElement {
        const button = this.element('button', parent);
        button.type = 'button';
        button.dataset.fntvSkipAction = action;
        button.setAttribute('aria-label', label);
        button.addEventListener('click', event => {
            event.stopPropagation();
            this.refresh();
            if (!this.disposed && !this.pendingSave) onClick();
        }, { signal: this.events.signal });
        return button;
    }

    private wheel(column: 'minute' | 'second', unit: string): HTMLButtonElement {
        const button = this.button(this.picker, column, column === 'minute' ? '分钟' : '秒钟', () => {
            this.pickerColumn = column;
            this.renderPicker();
            this.setFocus(button);
        });
        button.dataset.fntvSkipColumn = column;
        button.className = 'fntv-skip-wheel';
        button.setAttribute('role', 'spinbutton');
        button.setAttribute('aria-valuemin', '0');
        for (const step of [-1, 0, 1]) {
            const row = this.element('span', button);
            row.className = step === 0 ? 'fntv-skip-wheel-selected' : 'fntv-skip-wheel-neighbor';
            row.dataset.fntvSkipStep = String(step);
            row.setAttribute('aria-hidden', 'true');
            this.element('span', row);
            if (step === 0) this.element('small', row, unit);
            if (step !== 0) row.addEventListener('click', event => {
                event.stopPropagation();
                this.refresh();
                if (this.disposed || this.pendingSave) return;
                this.pickerColumn = column;
                this.changePicker(step);
                this.setFocus(button);
            }, { signal: this.events.signal });
        }
        button.addEventListener('wheel', event => {
            event.preventDefault();
            this.refresh();
            if (this.disposed || this.pendingSave || event.deltaY === 0) return;
            this.pickerColumn = column;
            this.changePicker(Math.sign(event.deltaY));
            this.setFocus(button);
        }, { passive: false, signal: this.events.signal });
        return button;
    }

    private resolveInput(): HTMLInputElement | null {
        const inputs = this.target.host.querySelectorAll<HTMLInputElement>(INPUT_SELECTOR);
        const input = inputs.length === 2 ? inputs[this.target.index] : null;
        return input && !input.disabled && !input.readOnly ? input : null;
    }

    private validContext(): boolean {
        return !this.disposed && this.panel.isConnected && this.validSource();
    }

    private validSource(): boolean {
        return this.target.host.isConnected
            && window.location.href === this.route && currentVideo() === this.video
            && sourceOf(this.video) === this.source && this.resolveInput() !== null
            && (this.target.host.querySelector(SCOPE_SELECTOR)?.textContent?.trim() ?? '') === this.scope;
    }

    private currentSeconds(): number | null {
        if (!this.video || !Number.isFinite(this.video.currentTime)) return null;
        const seconds = this.target.kind === 'opening'
            ? Math.floor(this.video.currentTime)
            : Math.floor(this.video.duration) - Math.floor(this.video.currentTime);
        if (!Number.isFinite(seconds)) return null;
        return Math.max(0, seconds);
    }

    private focusInitial(): void {
        const seconds = this.currentSeconds();
        this.setFocus(seconds === null || seconds > MAX_SECONDS ? this.custom : this.current);
    }

    refresh = (): void => {
        if (this.disposed) return;
        if (!this.validContext()) {
            this.finish();
            return;
        }
        const pending = pendingSkipSaves.get(this.target.host);
        if (pending && pending !== this.saveAttempt) this.followSave(pending, false, false);
        const unconfirmed = unconfirmedSkipValues.get(this.target.host);
        if (unconfirmed && unconfirmed[this.target.kind] !== this.resolveInput()?.value) {
            delete unconfirmed[this.target.kind];
        }
        const seconds = this.currentSeconds();
        setDisabled(this.current, this.pendingSave);
        const unavailable = String(seconds === null || seconds > MAX_SECONDS);
        if (this.current.dataset.fntvSkipUnavailable !== unavailable) this.current.dataset.fntvSkipUnavailable = unavailable;
        const currentLabel = this.target.kind === 'opening' ? '当前播放时间' : '当前剩余时间';
        setText(this.currentValue, `${currentLabel}：${seconds === null ? '—' : displayDuration(seconds)}`);
        const currentTitle = seconds !== null && seconds > MAX_SECONDS ? '最多可设为 10 分钟' : '';
        if (this.current.title !== currentTitle) this.current.title = currentTitle;
        setText(this.duration, displayDuration(this.draft));
        const inputs = this.target.host.querySelectorAll<HTMLInputElement>(INPUT_SELECTOR);
        const other = inputs[this.target.index === 0 ? 1 : 0];
        const duration = this.video?.duration;
        const exceeds = Number.isFinite(duration) && duration !== undefined
            && this.draft + (other ? secondsFromInput(other) : 0) > duration;
        const warning = this.saveError || (duration !== undefined && this.draft > duration
            ? `${this.title}超过视频时长` : exceeds ? '片头和片尾总时长超过视频时长' : '');
        if (this.warning.hidden !== !warning) this.warning.hidden = !warning;
        setText(this.warning, warning);
        setDisabled(this.custom, this.pendingSave);
        setDisabled(this.reset, this.pendingSave);
        setDisabled(this.confirm, this.pendingSave);
    };

    private openPicker(): void {
        const current = this.currentSeconds() ?? 0;
        this.pickerDraft = (this.draft || (current <= MAX_SECONDS ? current : 0)) % MAX_SECONDS;
        this.pickerColumn = 'minute';
        this.stage = 'picker';
        this.panel.dataset.fntvSkipStage = 'picker';
        this.main.hidden = true;
        this.picker.hidden = false;
        this.renderPicker();
        this.setFocus(this.minute);
    }

    private renderPicker(): void {
        const minutes = Math.floor(this.pickerDraft / 60);
        const seconds = this.pickerDraft % 60;
        for (const [button, value, max] of [[this.minute, minutes, 9], [this.second, seconds, 59]] as const) {
            button.dataset.fntvSkipSelected = String(button.dataset.fntvSkipColumn === this.pickerColumn);
            button.setAttribute('aria-valuenow', String(value));
            button.setAttribute('aria-valuemax', String(max));
            for (const row of Array.from(button.querySelectorAll<HTMLElement>('[data-fntv-skip-step]'))) {
                const next = (value + Number(row.dataset.fntvSkipStep) + max + 1) % (max + 1);
                const number = row.querySelector('span');
                if (number) setText(number, String(next));
            }
        }
    }

    private changePicker(offset: number): void {
        const minutes = Math.floor(this.pickerDraft / 60);
        const seconds = this.pickerDraft % 60;
        if (this.pickerColumn === 'minute') {
            const next = (minutes + offset + 10) % 10;
            this.pickerDraft = next * 60 + seconds;
        } else {
            this.pickerDraft = minutes * 60 + (seconds + offset + 60) % 60;
        }
        this.renderPicker();
    }

    private closePicker(accept: boolean): void {
        if (accept) {
            this.draft = this.pickerDraft;
            this.saveError = '';
        }
        this.stage = 'main';
        this.panel.dataset.fntvSkipStage = 'main';
        this.picker.hidden = true;
        this.main.hidden = false;
        this.refresh();
        if (!this.disposed) this.focusInitial();
    }

    private save(seconds: number, closeAfterSave: boolean): void {
        const input = this.resolveInput();
        if (!input || !this.validContext()) {
            this.finish();
            return;
        }
        const pending = pendingSkipSaves.get(this.target.host);
        if (pending) {
            this.followSave(pending, false, false);
            this.refresh();
            return;
        }
        this.saveError = '';
        const unconfirmed = unconfirmedSkipValues.get(this.target.host)?.[this.target.kind] === input.value;
        if (secondsFromInput(input) === seconds && !unconfirmed) {
            this.draft = seconds;
            if (closeAfterSave) this.finish();
            else { this.refresh(); this.setFocus(this.reset); }
            return;
        }
        const value = inputValue(Math.min(MAX_SECONDS, Math.max(0, seconds)));
        const attempt = this.createSaveAttempt(seconds, value);
        pendingSkipSaves.set(this.target.host, attempt);
        this.followSave(attempt, closeAfterSave, true);
        this.refresh();
        // Keep focus in the dialog until the controlled input has committed.
        setControlValue(input, value);
    }

    private followSave(attempt: SkipSaveAttempt, closeAfterSave: boolean, initiatedHere: boolean): void {
        if (this.saveAttempt === attempt) return;
        this.detachSave?.();
        this.saveAttempt = attempt;
        this.pendingSave = true;
        this.detachSave = attempt.subscribe(error => {
            this.detachSave?.();
            this.detachSave = null;
            this.saveAttempt = null;
            if (this.disposed) return;
            this.pendingSave = false;
            this.saveError = error;
            if (!error && attempt.kind === this.target.kind) this.draft = attempt.seconds;
            if (!error && initiatedHere && closeAfterSave) this.finish();
            else {
                this.refresh();
                if (initiatedHere && !this.disposed) this.setFocus(error ? this.confirm : this.reset);
            }
        });
    }

    private createSaveAttempt(seconds: number, value: string): SkipSaveAttempt {
        const host = this.target.host;
        const kind = this.target.kind;
        const feedbackRoot = host.querySelector<HTMLElement>('[data-fntv-skip-native-adapter="1"]');
        const inputs = host.querySelectorAll<HTMLInputElement>(INPUT_SELECTOR);
        const opening = kind === 'opening' ? seconds : secondsFromInput(inputs[0]);
        const ending = kind === 'ending' ? seconds : secondsFromInput(inputs[1]);
        const listeners = new Set<(error: string) => void>();
        const existing = new Set(Array.from(document.querySelectorAll('[role="alert"]')));
        let settled = false;
        let flushed = false;
        let frame: number | null = null;
        let observer: MutationObserver | null = null;
        let nativeFeedback: ((event: Event) => void) | null = null;
        let timeout: ReturnType<typeof setTimeout> | null = null;
        const complete = (error = ''): void => {
            if (settled) return;
            settled = true;
            if (frame !== null) cancelAnimationFrame(frame);
            frame = null;
            observer?.disconnect();
            observer = null;
            if (nativeFeedback) feedbackRoot?.removeEventListener('fntv-skip-save-result', nativeFeedback);
            nativeFeedback = null;
            if (timeout) clearTimeout(timeout);
            timeout = null;
            if (pendingSkipSaves.get(host) === attempt) pendingSkipSaves.delete(host);
            const unconfirmed = unconfirmedSkipValues.get(host) ?? {};
            if (error) unconfirmed[kind] = value;
            else delete unconfirmed[kind];
            unconfirmedSkipValues.set(host, unconfirmed);
            for (const listener of [...listeners]) listener(error);
            listeners.clear();
        };
        const attempt: SkipSaveAttempt = {
            kind,
            seconds,
            flush: () => {
                if (settled || flushed) return;
                if (frame !== null) cancelAnimationFrame(frame);
                frame = null;
                const live = this.resolveInput();
                if (!this.validSource() || !live || live.value !== value) {
                    complete('时长尚未应用，请重试');
                    return;
                }
                // Both the normal frame and an immediate B use this one native blur.
                flushed = true;
                live.focus({ preventScroll: true });
                live.blur();
            },
            cancelBeforeFlush: () => {
                if (!flushed) complete('时长尚未应用，请重试');
            },
            subscribe: listener => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        };
        if (feedbackRoot) {
            nativeFeedback = event => {
                if (event.target !== feedbackRoot || !(event instanceof CustomEvent)) return;
                const result = event.detail;
                if (!result || result.opening !== opening || result.ending !== ending) return;
                if (result.status === 'success') complete();
                else if (result.status === 'error') complete('设置保存失败，请重试');
            };
            feedbackRoot.addEventListener('fntv-skip-save-result', nativeFeedback);
        } else {
            observer = new MutationObserver(() => {
                for (const alert of Array.from(document.querySelectorAll<HTMLElement>('[role="alert"]'))) {
                    if (existing.has(alert)) continue;
                    if (alert.classList.contains('semi-toast-success') && alert.textContent?.trim() === '设置成功') {
                        complete();
                        return;
                    }
                    if (alert.classList.contains('semi-toast-error')) {
                        complete(alert.textContent?.trim() || '设置保存失败，请重试');
                        return;
                    }
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
        timeout = setTimeout(() => complete('尚未收到保存成功提示，请检查连接后重试'), 5000);
        frame = requestAnimationFrame(attempt.flush);
        return attempt;
    }

    handleAction(action: GamepadAction): boolean {
        this.refresh();
        if (this.disposed) return true;
        if (this.pendingSave) {
            if (action === 'back') {
                this.saveAttempt?.flush();
                this.finish();
            }
            return true;
        }
        if (this.stage === 'main') {
            if (action === 'back') { this.finish(); return true; }
            const focused = this.panel.querySelector('[data-fntv-gamepad-focus="true"]') ?? document.activeElement;
            if (action === 'down') {
                this.setFocus(focused === this.current ? this.custom : this.confirm);
                return true;
            }
            if (action === 'up') {
                this.setFocus(focused === this.reset || focused === this.confirm ? this.custom : this.current);
                return true;
            }
            if ((action === 'left' || action === 'right') && (focused === this.reset || focused === this.confirm)) {
                this.setFocus(action === 'left' ? this.reset : this.confirm);
                return true;
            }
            return false;
        }
        if (action === 'back' || action === 'confirm') {
            if (action === 'confirm' && this.pickerColumn === 'minute') {
                this.pickerColumn = 'second';
                this.renderPicker();
                this.setFocus(this.second);
            } else this.closePicker(action === 'confirm');
            return true;
        }
        if (action === 'left' || action === 'right') {
            this.pickerColumn = action === 'left' ? 'minute' : 'second';
            this.renderPicker();
            this.setFocus(this.pickerColumn === 'minute' ? this.minute : this.second);
            return true;
        }
        if (action === 'up' || action === 'down') {
            this.changePicker(action === 'up' ? -1 : 1);
            return true;
        }
        return action === 'left-release' || action === 'right-release' || action === 'seek-cancel';
    }

    dispose(): void {
        this.disposed = true;
        this.events.abort();
        this.detachSave?.();
        this.detachSave = null;
        this.saveAttempt?.cancelBeforeFlush();
        this.saveAttempt = null;
    }

    private finish(): void {
        if (this.disposed) return;
        const restore = this.validContext() ? this.resolveInput() : null;
        this.dispose();
        this.close(restore);
    }
}
