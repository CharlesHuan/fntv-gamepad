import { getPinyinCandidates } from './pinyin';

export type TextControl = HTMLInputElement | HTMLTextAreaElement;

export function isTextControl(element: Element | null): element is TextControl {
    if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly;
    return element instanceof HTMLInputElement
        && !element.disabled && !element.readOnly
        && ['text', 'password', 'search', 'url', 'email', 'tel', 'number'].includes(element.type);
}

export function setControlValue(control: TextControl, value: string): void {
    const prototype = control instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(control, value);
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

export class ControllerKeyboard {
    private value: string;
    private cursor: number;
    private composition = '';
    private chinese = false;
    private upperCase = false;
    private candidatePage = 0;
    private preview: HTMLElement;
    private compositionLabel: HTMLElement;
    private candidates: HTMLElement;
    private languageButton: HTMLButtonElement;
    private letterButtons: HTMLButtonElement[] = [];
    private symbolRows: HTMLElement[] = [];

    constructor(
        private readonly target: TextControl,
        private readonly panel: HTMLElement,
        private readonly onClose: () => void,
        private readonly focus: (element: HTMLElement) => void,
    ) {
        this.value = target.value;
        this.cursor = target.selectionStart ?? this.value.length;
        const heading = document.createElement('h2');
        heading.textContent = target.labels?.[0]?.textContent?.trim()
            || target.getAttribute('aria-label') || target.placeholder || '输入文字';
        panel.appendChild(heading);
        this.preview = document.createElement('div');
        this.preview.className = 'fntv-gamepad-keyboard-preview';
        this.preview.setAttribute('aria-live', 'polite');
        panel.appendChild(this.preview);
        this.compositionLabel = document.createElement('div');
        this.compositionLabel.className = 'fntv-gamepad-composition';
        panel.appendChild(this.compositionLabel);
        this.candidates = document.createElement('div');
        this.candidates.className = 'fntv-gamepad-candidates';
        panel.appendChild(this.candidates);

        for (const rowText of ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '.:/@_-?=&%+']) {
            const row = this.row();
            for (const character of rowText) {
                const button = this.button(row, character, () => this.typeCharacter(character));
                button.dataset.keyboardKey = character;
                if (/[a-z]/.test(character)) this.letterButtons.push(button);
            }
        }
        for (const rowText of ['!#$^*()[]{}', ',;\'"\\|~<>`']) {
            const row = this.row();
            row.style.display = 'none';
            this.symbolRows.push(row);
            for (const character of rowText) {
                const button = this.button(row, character, () => this.insert(character));
                button.dataset.keyboardKey = character;
            }
        }

        const editing = this.row();
        this.languageButton = this.button(editing, '英文', () => {
            this.chinese = !this.chinese;
            this.composition = '';
            this.update();
        });
        this.button(editing, '大小写', () => {
            this.upperCase = !this.upperCase;
            for (const button of this.letterButtons) {
                const value = button.dataset.keyboardKey ?? '';
                button.textContent = this.upperCase ? value.toUpperCase() : value;
            }
        });
        this.button(editing, '符号', () => {
            const show = this.symbolRows[0]?.style.display === 'none';
            for (const row of this.symbolRows) row.style.display = show ? 'flex' : 'none';
        });
        this.button(editing, '空格', () => this.insert(' '));
        this.button(editing, '退格', () => this.backspace());
        this.button(editing, '清空', () => {
            this.value = '';
            this.composition = '';
            this.cursor = 0;
            this.update();
        });

        const actions = this.row();
        this.button(actions, '光标左移', () => {
            this.cursor = Math.max(0, this.cursor - 1);
            this.update();
        });
        this.button(actions, '光标右移', () => {
            this.cursor = Math.min(this.value.length, this.cursor + 1);
            this.update();
        });
        this.button(actions, '取消', onClose);
        this.button(actions, '完成', () => this.commit());
        this.update();
        const initial = panel.querySelector<HTMLButtonElement>('[data-keyboard-key="q"]');
        if (initial) focus(initial);
    }

    private row(): HTMLElement {
        const row = document.createElement('div');
        row.className = 'fntv-gamepad-keyboard-row';
        this.panel.appendChild(row);
        return row;
    }

    private button(parent: HTMLElement, label: string, action: () => void): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', action);
        parent.appendChild(button);
        return button;
    }

    private insert(text: string): void {
        const maxLength = this.target.maxLength;
        const available = maxLength >= 0 ? Math.max(0, maxLength - this.value.length) : text.length;
        const insertion = text.slice(0, available);
        this.value = this.value.slice(0, this.cursor) + insertion + this.value.slice(this.cursor);
        this.cursor += insertion.length;
        this.update();
    }

    private typeCharacter(character: string): void {
        if (this.chinese && /[a-z]/.test(character)) {
            this.composition += character;
            this.candidatePage = 0;
            this.update();
            return;
        }
        this.insert(this.upperCase ? character.toUpperCase() : character);
    }

    private backspace(): void {
        if (this.composition) {
            this.composition = this.composition.slice(0, -1);
            this.candidatePage = 0;
        } else if (this.cursor > 0) {
            const before = Array.from(this.value.slice(0, this.cursor));
            const removed = before.pop() ?? '';
            this.value = before.join('') + this.value.slice(this.cursor);
            this.cursor -= removed.length;
        }
        this.update();
    }

    private update(): void {
        const secret = this.target instanceof HTMLInputElement && this.target.type === 'password';
        const display = secret ? '•'.repeat(this.value.length) : this.value;
        this.preview.textContent = display.slice(0, this.cursor) + '│' + display.slice(this.cursor);
        this.languageButton.textContent = this.chinese ? '拼音中文' : '英文';
        this.compositionLabel.textContent = this.composition
            ? this.composition + '　选择候选字'
            : this.chinese ? '输入拼音后选字，v 对应 ü' : '';

        this.candidates.replaceChildren();
        if (!this.composition) return;
        const result = getPinyinCandidates(this.composition);
        const pageSize = 10;
        const pageCount = Math.max(1, Math.ceil(result.characters.length / pageSize));
        this.candidatePage = Math.min(this.candidatePage, pageCount - 1);
        if (this.candidatePage > 0) this.button(this.candidates, '上一页', () => {
            this.candidatePage -= 1;
            this.update();
            const candidate = this.candidates.querySelector<HTMLButtonElement>('[data-pinyin-character]');
            if (candidate) this.focus(candidate);
        });
        for (const character of result.characters.slice(this.candidatePage * pageSize, (this.candidatePage + 1) * pageSize)) {
            const button = this.button(this.candidates, character, () => {
                this.composition = result.remaining;
                this.candidatePage = 0;
                this.insert(character);
                const next = this.candidates.querySelector<HTMLButtonElement>('[data-pinyin-character]')
                    ?? this.panel.querySelector<HTMLButtonElement>('[data-keyboard-key="q"]');
                if (next) this.focus(next);
            });
            button.dataset.pinyinCharacter = character;
        }
        if (this.candidatePage + 1 < pageCount) this.button(this.candidates, '下一页', () => {
            this.candidatePage += 1;
            this.update();
            const candidate = this.candidates.querySelector<HTMLButtonElement>('[data-pinyin-character]');
            if (candidate) this.focus(candidate);
        });
    }

    private commit(): void {
        if (this.composition) {
            const candidate = this.candidates.querySelector<HTMLButtonElement>('[data-pinyin-character]');
            if (candidate) {
                this.focus(candidate);
                return;
            }
            this.insert(this.composition);
            this.composition = '';
        }
        if (!this.target.isConnected) {
            this.onClose();
            return;
        }
        setControlValue(this.target, this.value);
        this.onClose();
        this.target.focus();
        if (this.target instanceof HTMLTextAreaElement
            || ['text', 'password', 'search', 'url', 'tel'].includes(this.target.type)) {
            this.target.setSelectionRange(this.cursor, this.cursor);
        }
    }

    handleKey(event: KeyboardEvent): boolean {
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.key === 'Backspace') {
            this.backspace();
            return true;
        }
        if (event.key.length === 1) {
            this.typeCharacter(event.key);
            return true;
        }
        return false;
    }

    dispose(): void {
        this.value = '';
        this.composition = '';
    }
}
