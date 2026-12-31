import { getSkipTimeTarget } from './skipTimeEditor';
import type { SkipTimeTarget } from './skipTimeEditor';
import { TV_SETTINGS_PRESENTATION_STYLES } from './tvSettingsPresentationStyles';
import { overlayHost } from './overlayHost';
import { originalPlayerPage } from './originalPlayer';
import * as fs from 'fs';
import * as path from 'path';

const ROW = 'div.group.flex.items-center.justify-between[class~="rounded-[6px]"]';
const HEADER = 'div.border-0.border-b.border-solid[class~="pb-3.5"][class~="pl-1.5"].pr-2[class~="pt-1.5"]';
type Category = 'auto' | 'ratio' | 'audio' | 'info' | 'decoder' | 'advanced' | 'web';
type SourcePage = 'home' | 'auto' | 'ratio' | 'audio' | 'advanced';

function sourcePage(scope: HTMLElement): SourcePage | null {
    const current = originalPlayerPage(scope);
    const nativePage = current.dataset.fntvSettingsNativePage;
    if (nativePage === 'home' || nativePage === 'auto' || nativePage === 'ratio'
        || nativePage === 'audio' || nativePage === 'advanced') return nativePage;
    const nativeList = scope.querySelector('div.flex.flex-col.gap-2.p-2.text-white');
    const skipInputs = scope.querySelectorAll('.trim-ui__player--skip-time-input input[type="time"]');
    if (skipInputs.length === 2) return 'auto';
    if (!nativeList) return null;
    const title = scope.querySelector<HTMLElement>(HEADER)?.textContent?.trim() ?? '';
    if (title.startsWith('跳过片头/片尾')) return 'auto';
    if (title.startsWith('画面比例')) return 'ratio';
    if (title.startsWith('音频')) return 'audio';
    if (title.startsWith('高级设置')) return 'advanced';
    if (title.startsWith('设置')) return 'home';
    return null;
}

/** Keeps the source popup mounted while presenting the TV settings hierarchy. */
export class TvSettingsPresentation {
    private readonly style = document.createElement('style');
    private source: HTMLElement | null = null;
    private owner: HTMLElement | null = null;
    private shell: HTMLElement | null = null;
    private content: HTMLElement | null = null;
    private autoContent: HTMLElement | null = null;
    private infoContent: HTMLElement | null = null;
    private decoderContent: HTMLElement | null = null;
    private readonly categories = new Map<Category, HTMLButtonElement>();
    private readonly times: HTMLButtonElement[] = [];
    private readonly autoChoices: HTMLButtonElement[] = [];
    private readonly infoChoices: HTMLButtonElement[] = [];
    private category: Category = 'auto';
    private requested: Category | null = 'auto';
    private autoValue = true;
    private autoplayFocus: boolean | null = null;
    private requestedAuto: boolean | null = null;
    private intent = 0;
    private deliveredHome: { intent: number; source: HTMLElement; header: HTMLElement } | null = null;
    private pendingValue = true;
    private tab: string | undefined;
    private route = window.location.href;
    private audioRequested = false;
    private audioRequestRoute: string | null = null;
    private autoplayAvailable = false;
    private skipAvailable = false;
    private audioAvailable = false;
    private advancedAvailable = false;
    private autoplayHeading: HTMLElement | null = null;
    private skipHeading: HTMLElement | null = null;
    private page: SourcePage | null = null;
    private readonly marked = new Map<HTMLElement, Set<string>>();
    private readonly originals = new Map<HTMLElement, Map<string, string | null>>();
    private readonly rowEvents = new Map<HTMLElement, () => void>();
    private resetAll: HTMLButtonElement | null = null;
    private webMode = false;

    get scope(): HTMLElement | null { return this.owner?.isConnected ? this.owner : null; }

    get pending(): boolean { return this.pendingValue; }

    sourceScope(): HTMLElement | null { return this.source?.isConnected ? this.source : null; }

    handleFocus(element: HTMLElement | null): void {
        if (element?.hasAttribute('data-fntv-settings-auto') && this.owner?.contains(element)) {
            this.autoplayFocus = element.dataset.fntvSettingsAuto === 'true';
        }
        const category = element?.dataset.fntvSettingsCategory as Category | undefined;
        if (category && this.owner?.contains(element)) this.navigate(category);
    }

    autoplayFocusTarget(): HTMLElement | null {
        const value = String(this.autoplayFocus ?? this.autoValue);
        return this.autoChoices.find(button => !button.hidden && button.dataset.fntvSettingsAuto === value) ?? null;
    }

    constructor(
        private readonly openTime: (target: SkipTimeTarget) => void,
        private readonly reopen: () => void,
    ) {
        this.style.id = 'fntv-tv-settings-presentation-style';
        this.style.textContent = TV_SETTINGS_PRESENTATION_STYLES;
        document.head.appendChild(this.style);
    }

    refresh(scope: HTMLElement | null, tab?: string): void {
        if (window.location.href !== this.route) this.autoplayFocus = null;
        this.tab = tab;
        if (tab === '音轨') {
            const audioRequested = this.audioRequested && this.audioRequestRoute === window.location.href;
            this.cancelPending();
            this.audioRequested = audioRequested;
            this.audioRequestRoute = audioRequested ? window.location.href : null;
            this.category = 'auto';
            this.requested = 'auto';
            this.webMode = false;
            this.route = window.location.href;
            this.clearScope();
            const audio = Array.from(scope?.querySelectorAll<HTMLElement>(ROW) ?? [])
                .find(row => row.textContent?.trim().startsWith('音频'));
            if (audio && this.audioRequested) {
                this.audioRequested = false;
                this.audioRequestRoute = null;
                audio.click();
            }
            return;
        }
        this.audioRequested = false;
        this.audioRequestRoute = null;
        if (tab !== '设置' || window.location.href !== this.route) {
            this.cancelPending();
            this.clearScope();
            this.category = 'auto';
            this.requested = 'auto';
            this.webMode = false;
            this.route = window.location.href;
            return;
        }
        const page = scope ? sourcePage(scope) : null;
        if (this.owner) this.ensureOwner();
        if (!scope || !page || scope.closest('[data-fntv-player-outgoing="true"]')) {
            if (this.owner && this.presentLocalPage()) return;
            // Source popovers can disappear briefly while their original Home is reopened.
            // Keep the owned controls and requested category until the next verified source.
            this.setPending(true);
            return;
        }
        const body = originalPlayerPage(scope);
        const nativeAdapter = scope.querySelector<HTMLElement>('[data-fntv-settings-native-adapter="1"]');
        const nativeHome = nativeAdapter?.querySelector<HTMLElement>('[data-fntv-settings-native-page="home"]');
        const header = body.querySelector<HTMLElement>(HEADER);
        if (!header) return;
        const rows = Array.from(body.querySelectorAll<HTMLElement>(ROW))
            .filter(row => !row.closest('[data-fntv-settings-shell]'));
        const home = page === 'home';
        const homeBody = nativeHome ?? (home ? body : null);
        const homeRows = homeBody ? Array.from(homeBody.querySelectorAll<HTMLElement>(ROW)) : [];
        const homeHeader = homeBody?.querySelector<HTMLElement>(HEADER);
        const skipEntry = homeRows.find(row => row.textContent?.trim().startsWith('跳过片头'));
        const toggle = homeBody?.querySelector<HTMLInputElement>('input[role="switch"]');
        const inputs = Array.from(body.querySelectorAll<HTMLInputElement>('.trim-ui__player--skip-time-input input[type="time"]'));
        const skipPage = inputs.length === 2;
        if (homeBody) {
            this.autoplayAvailable = Boolean(toggle);
            this.skipAvailable = Boolean(skipEntry);
            this.audioAvailable = homeRows.some(row => row.textContent?.trim().startsWith('音频'));
            this.advancedAvailable = Boolean(homeHeader?.classList.contains('cursor-pointer'));
            if (!this.autoplayAvailable && !this.skipAvailable && this.category === 'auto') {
                this.category = 'ratio';
                if (this.requested === 'auto' || nativeAdapter) this.requested = 'ratio';
                this.deliveredHome = null;
            }
        } else {
            if (page === 'auto') this.skipAvailable = true;
            if (page === 'audio') this.audioAvailable = true;
            if (page === 'advanced') this.advancedAvailable = true;
            if (!this.webMode && this.category === page && this.requestedAuto === null) this.requested = null;
        }
        if (scope !== this.source) {
            this.clearSource();
            this.source = scope;
            this.ensureOwner();
        }
        this.page = page;
        const previous = new Map(this.marked);
        this.marked.clear();
        for (const child of Array.from(scope.children)) {
            if (child instanceof HTMLElement && child !== this.shell && !child.matches('.fntv-gamepad-overlay')) {
                this.mark(child, 'data-fntv-settings-source');
            }
        }
        this.mark(header, 'data-fntv-settings-native-header');
        const list = header.closest<HTMLElement>('div.flex.flex-col.gap-2.p-2.text-white');
        if (list) this.mark(list, 'data-fntv-settings-native-list');
        if (header.parentElement && header.parentElement !== list) this.mark(header.parentElement, 'data-fntv-settings-native-section');
        for (const row of rows) {
            this.mark(row, 'data-fntv-settings-row');
            const selected = row.querySelector('[class~="font-[600]"], [class~="text-[var(--semi-color-primary)]"]');
            if (page !== 'home' && selected) this.mark(row, 'data-fntv-settings-selected');
            if (page === 'ratio' || page === 'audio') this.mark(row, 'aria-selected', String(Boolean(selected)));
        }
        if (page === 'advanced') {
            for (const row of Array.from(body.querySelectorAll<HTMLElement>('div.box-border.flex.w-full.items-center.justify-between.px-2[class~="h-[52px]"]'))) {
                this.mark(row, 'data-fntv-settings-advanced-row');
                this.mark(row, 'data-fntv-settings-row');
                const input = row.querySelector<HTMLInputElement>('input[role="switch"]');
                if (input) {
                    this.mark(row, 'role', 'button');
                    this.mark(row, 'aria-disabled', String(input.disabled || input.getAttribute('aria-disabled') === 'true'));
                    this.mark(row, 'aria-selected', String(input.checked));
                    this.bridgeSwitch(row);
                }
            }
        }
        for (const [element, attributes] of previous) {
            for (const attribute of attributes) {
                if (!this.marked.get(element)?.has(attribute)) this.restore(element, attribute);
            }
        }
        for (const [row, remove] of this.rowEvents) {
            if (!row.hasAttribute('data-fntv-settings-advanced-row')) { remove(); this.rowEvents.delete(row); }
        }
        const autoCategory = this.categories.get('auto');
        if (autoCategory) {
            autoCategory.hidden = !this.autoplayAvailable && !this.skipAvailable;
            const title = autoCategory.querySelector('[data-fntv-settings-category-title]');
            const next = this.autoplayAvailable && this.skipAvailable ? '连播/片头片尾' : this.autoplayAvailable ? '自动连播' : '片头片尾';
            if (title && title.textContent !== next) title.textContent = next;
        }
        const advancedCategory = this.categories.get('advanced');
        if (advancedCategory) advancedCategory.hidden = !this.advancedAvailable;
        for (const [key, button] of this.categories) button.setAttribute('aria-selected', String(key === this.category));
        if (nativeAdapter && (this.category === 'audio' && !this.audioAvailable
            || this.category === 'advanced' && !this.advancedAvailable)) {
            this.category = 'web';
            this.webMode = true;
            this.requested = 'web';
            this.deliveredHome = null;
        }
        if (this.presentLocalPage()) return;
        const autoAtHome = this.category === 'auto' && home && !this.skipAvailable && this.autoplayAvailable;
        if (nativeAdapter && !this.webMode && !this.requested && page !== this.category && !autoAtHome) {
            this.requested = this.category;
            this.deliveredHome = null;
        }
        if (nativeAdapter && this.requested) {
            let target = this.requested === 'web' || this.requested === 'auto' && !this.skipAvailable
                ? 'home' : this.requested;
            if (!nativeAdapter.querySelector(`[data-fntv-settings-native-page="${target}"]`)) {
                this.category = 'web';
                this.webMode = true;
                this.requested = 'web';
                this.deliveredHome = null;
                target = 'home';
            }
            if (page !== target) {
                this.setPending(true);
                const delivered = this.deliveredHome;
                if (!delivered || delivered.intent !== this.intent || delivered.source !== scope
                    || delivered.header !== nativeAdapter) {
                    this.deliveredHome = { intent: this.intent, source: scope, header: nativeAdapter };
                    nativeAdapter.dispatchEvent(new CustomEvent('fntv-settings-navigate', { detail: target }));
                }
                return;
            }
            this.requested = null;
        }
        if (homeBody) {
            if (toggle) this.autoValue = toggle.checked;
            if (toggle && this.category === 'auto' && this.requestedAuto !== null) {
                const enabled = this.requestedAuto;
                this.requestedAuto = null;
                if (toggle.checked !== enabled) toggle.click();
                this.autoValue = enabled;
            }
        }
        if (home && !nativeAdapter) {
            const requested = this.requested;
            if (requested && requested !== 'web') {
                const target = requested === 'auto' ? skipEntry : requested === 'advanced'
                    ? this.advancedAvailable ? header.querySelector<HTMLElement>(':scope > div.flex.items-center') : null
                    : rows.find(row => row.textContent?.trim().startsWith(requested === 'ratio' ? '画面比例' : '音频'));
                if (target) {
                    this.setPending(true);
                    const delivered = this.deliveredHome;
                    if (!delivered || delivered.intent !== this.intent || delivered.source !== scope
                        || delivered.header !== header) {
                        this.deliveredHome = { intent: this.intent, source: scope, header };
                        target.click();
                    }
                    return;
                }
                if (requested !== 'auto') {
                    this.category = 'web';
                    this.webMode = true;
                }
            }
            this.requested = null;
        }
        const autoPage = this.category === 'auto' && (skipPage || home && !this.skipAvailable && this.autoplayAvailable);
        const pending = this.webMode ? this.requested !== null && !home
            : (!autoPage && page !== this.category) || this.requestedAuto !== null;
        scope.dataset.fntvTvSettings = this.category === 'web' ? 'web' : autoPage ? 'auto' : 'source';
        scope.dataset.fntvSettingsPage = page;
        if (this.owner) {
            this.owner.dataset.fntvTvSettings = autoPage ? 'auto' : 'source';
        }
        this.setPending(pending);
        this.showContent(!pending && autoPage ? 'auto' : null);
        if (this.autoplayHeading) this.autoplayHeading.hidden = !this.autoplayAvailable;
        if (this.skipHeading) this.skipHeading.hidden = !this.skipAvailable;
        for (const [key, button] of this.categories) button.setAttribute('aria-selected', String(key === this.category));
        for (const [index, button] of this.autoChoices.entries()) {
            button.hidden = !this.autoplayAvailable;
            button.setAttribute('aria-checked', String(this.autoValue === (index === 0)));
        }
        for (const [index, button] of this.times.entries()) {
            button.hidden = !this.skipAvailable;
            const [minutes = '00', seconds = '00'] = (inputs[index]?.value ?? '00:00').split(':');
            const value = button.querySelector<HTMLElement>('[data-fntv-settings-time-value]');
            const next = `${Number(minutes)} 分 ${Number(seconds)} 秒  ›`;
            if (value && value.textContent !== next) value.textContent = next;
        }
        if (this.resetAll) {
            const nativeReset = header.querySelector<HTMLButtonElement>('button');
            this.resetAll.hidden = !this.skipAvailable || !inputs.some(input => /^\d{2}:\d{2}/.test(input.value) && input.value !== '00:00');
            this.resetAll.disabled = !nativeReset || nativeReset.disabled || nativeReset.getAttribute('aria-disabled') === 'true';
        }
    }

    targetForInput(input: HTMLInputElement): HTMLElement | null {
        const target = getSkipTimeTarget(input);
        return target?.host === this.source && this.category !== 'web' ? this.times[target.index] ?? null : null;
    }

    requestAudio(): void {
        this.audioRequested = true;
        this.audioRequestRoute = window.location.href;
    }

    private presentLocalPage(): boolean {
        if (this.category !== 'info' && this.category !== 'decoder') return false;
        this.requested = null;
        this.requestedAuto = null;
        this.setPending(false);
        if (this.source) this.source.dataset.fntvTvSettings = this.category;
        if (this.owner) this.owner.dataset.fntvTvSettings = this.category;
        for (const [key, button] of this.categories) button.setAttribute('aria-selected', String(key === this.category));
        this.showContent(this.category);
        return true;
    }

    private showContent(page: 'auto' | 'info' | 'decoder' | null): void {
        if (this.content) this.content.hidden = page === null;
        if (this.autoContent) this.autoContent.hidden = page !== 'auto';
        if (this.infoContent) this.infoContent.hidden = page !== 'info';
        if (this.decoderContent) this.decoderContent.hidden = page !== 'decoder';
        let infoVisible = false;
        try { infoVisible = window.localStorage.getItem('fntv-tv-playback-info') === 'true'; } catch { /* Storage may be unavailable before a server is loaded. */ }
        for (const [index, button] of this.infoChoices.entries()) {
            button.setAttribute('aria-checked', String(infoVisible === (index === 0)));
        }
    }

    private mark(element: HTMLElement, attribute: string, value = 'true'): void {
        const original = this.originals.get(element) ?? new Map<string, string | null>();
        if (!original.has(attribute)) original.set(attribute, element.getAttribute(attribute));
        this.originals.set(element, original);
        if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
        const attributes = this.marked.get(element) ?? new Set<string>();
        attributes.add(attribute);
        this.marked.set(element, attributes);
    }

    private restore(element: HTMLElement, attribute: string): void {
        const value = this.originals.get(element)?.get(attribute);
        if (value === null || value === undefined) element.removeAttribute(attribute);
        else element.setAttribute(attribute, value);
        this.originals.get(element)?.delete(attribute);
        if (!this.originals.get(element)?.size) this.originals.delete(element);
    }

    private bridgeSwitch(row: HTMLElement): void {
        if (this.rowEvents.has(row)) return;
        const click = (event: MouseEvent): void => {
            if (event.target instanceof Element && event.target.closest('input, .semi-switch, [role="switch"]')) return;
            const live = row.querySelector<HTMLInputElement>('input[role="switch"]');
            if (!live || live.disabled || live.getAttribute('aria-disabled') === 'true') return;
            event.stopPropagation();
            live.click();
        };
        row.addEventListener('click', click);
        this.rowEvents.set(row, () => row.removeEventListener('click', click));
    }

    private ensureOwner(): void {
        if (!this.owner) {
            this.owner = document.createElement('div');
            this.owner.id = 'fntv-settings-owner';
            this.owner.dataset.fntvSettingsOwner = 'true';
            this.owner.dataset.fntvGamepadUi = 'true';
            this.owner.dataset.fntvTvSettings = 'source';
            this.owner.setAttribute('aria-label', '播放设置');
            this.owner.setAttribute('aria-busy', String(this.pendingValue));
            this.createShell(this.owner);
        }
        const host = document.fullscreenElement ? overlayHost()
            : document.querySelector<HTMLElement>('.xgplayer') ?? overlayHost();
        if (this.owner.parentElement !== host) host.appendChild(this.owner);
    }

    private createShell(scope: HTMLElement): void {
        const shell = document.createElement('div');
        shell.dataset.fntvSettingsShell = 'true';
        shell.dataset.fntvGamepadUi = 'true';
        const navigation = document.createElement('div');
        navigation.dataset.fntvSettingsNavigation = 'true';
        shell.appendChild(navigation);
        for (const [key, title] of [['auto', '连播/片头片尾'], ['ratio', '画面比例'], ['info', '播放信息'], ['decoder', '解码方式'], ['advanced', '高级'], ['web', '更多设置']] as const) {
            const button = this.button(navigation, '', () => this.navigate(key));
            const text = document.createElement('span');
            text.dataset.fntvSettingsCategoryTitle = 'true';
            text.textContent = title;
            button.appendChild(text);
            button.dataset.fntvSettingsCategory = key;
            const iconName = key === 'auto' ? 'auto' : key === 'ratio' ? 'scale'
                : key === 'info' ? 'info' : key === 'decoder' ? 'decode' : 'advanced';
            const icon = document.createElement('span');
            icon.dataset.fntvSettingsIcon = 'true';
            const bytes = fs.readFileSync(path.join(__dirname, '../../../resource/tv-web/assets', `player_icon_${iconName}.png`));
            icon.style.maskImage = `url("data:image/png;base64,${bytes.toString('base64')}")`;
            button.prepend(icon);
            this.categories.set(key, button);
        }
        const content = document.createElement('div');
        content.dataset.fntvSettingsContent = 'true';
        shell.appendChild(content);
        const autoContent = document.createElement('div');
        autoContent.dataset.fntvSettingsOwnedPage = 'auto';
        content.appendChild(autoContent);
        this.autoContent = autoContent;
        this.autoplayHeading = this.heading(autoContent, '自动连播');
        for (const enabled of [true, false]) {
            const button = this.button(autoContent, enabled ? '开启' : '关闭', () => {
                this.navigate('auto', enabled);
            });
            button.setAttribute('role', 'radio');
            button.dataset.fntvSettingsAuto = String(enabled);
            this.autoChoices.push(button);
        }
        this.skipHeading = this.heading(autoContent, '跳过片头片尾');
        for (const [index, title] of ['片头时长', '片尾时长'].entries()) {
            const button = this.button(autoContent, title, () => {
                const input = this.source?.querySelectorAll<HTMLInputElement>('.trim-ui__player--skip-time-input input[type="time"]')[index];
                const target = input ? getSkipTimeTarget(input) : null;
                if (target) this.openTime(target);
            });
            const value = document.createElement('span');
            value.dataset.fntvSettingsTimeValue = 'true';
            button.appendChild(value);
            button.dataset.fntvSettingsTime = String(index);
            button.id = `fntv-settings-${index === 0 ? 'opening' : 'ending'}`;
            this.times.push(button);
        }
        this.resetAll = this.button(autoContent, '重置片头片尾', () => {
            const reset = this.source ? originalPlayerPage(this.source).querySelector<HTMLElement>(HEADER)?.querySelector<HTMLButtonElement>('button') : null;
            if (reset && !reset.disabled && reset.getAttribute('aria-disabled') !== 'true') reset.click();
        });
        this.resetAll.dataset.fntvSettingsResetAll = 'true';
        this.resetAll.hidden = true;
        this.infoContent = document.createElement('div');
        this.infoContent.dataset.fntvSettingsOwnedPage = 'info';
        this.infoContent.hidden = true;
        this.heading(this.infoContent, '在屏幕上显示播放信息');
        for (const enabled of [true, false]) {
            const button = this.button(this.infoContent, enabled ? '开启' : '关闭', () => {
                document.dispatchEvent(new CustomEvent('fntv-playback-info-visibility', { detail: enabled }));
                this.showContent('info');
            });
            button.setAttribute('role', 'radio');
            button.dataset.fntvSettingsInfo = String(enabled);
            this.infoChoices.push(button);
        }
        this.decoderContent = document.createElement('div');
        this.decoderContent.dataset.fntvSettingsOwnedPage = 'decoder';
        this.decoderContent.hidden = true;
        const decoderNotice = document.createElement('p');
        decoderNotice.dataset.fntvSettingsReadonly = 'true';
        decoderNotice.textContent = '由浏览器和系统自动管理';
        this.decoderContent.appendChild(decoderNotice);
        content.append(this.infoContent, this.decoderContent);
        scope.appendChild(shell);
        this.shell = shell;
        this.content = content;
    }

    private heading(parent: HTMLElement, title: string): HTMLElement {
        const heading = document.createElement('h3');
        heading.textContent = title;
        parent.appendChild(heading);
        return heading;
    }

    private button(parent: HTMLElement, title: string, action: () => void): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = title;
        button.addEventListener('click', event => { event.stopPropagation(); action(); });
        parent.appendChild(button);
        return button;
    }

    private navigate(category: Category, enabled: boolean | null = null): void {
        const page = this.source?.isConnected ? sourcePage(this.source) : null;
        const shown = category === this.category && this.requested === null
            && (page === category || category === 'web' && this.webMode && page === 'home'
                || category === 'auto' && page === 'home' && this.autoplayAvailable && !this.skipAvailable);
        if ((shown || category === this.category && this.requested !== null) && enabled === null) return;
        this.intent += 1;
        this.deliveredHome = null;
        this.requestedAuto = enabled;
        this.webMode = category === 'web';
        this.category = category;
        this.requested = category === 'info' || category === 'decoder' ? null : category;
        for (const [key, button] of this.categories) button.setAttribute('aria-selected', String(key === category));
        if (this.presentLocalPage()) return;
        this.setPending(true);
        if (this.source?.isConnected && (page === 'home'
            || this.source.querySelector('[data-fntv-settings-native-adapter="1"]'))
            && !this.source.closest('[data-fntv-player-outgoing="true"]')) {
            this.refresh(this.source, this.tab);
            return;
        }
        this.reopen();
    }

    private setPending(pending: boolean): void {
        this.pendingValue = pending;
        const value = String(pending);
        if (this.owner && this.owner.dataset.fntvSettingsPending !== value) this.owner.dataset.fntvSettingsPending = value;
        if (this.owner && this.owner.getAttribute('aria-busy') !== value) this.owner.setAttribute('aria-busy', value);
        if (this.source && this.source.dataset.fntvSettingsPending !== value) this.source.dataset.fntvSettingsPending = value;
        if (pending && this.content) this.content.hidden = true;
    }

    private cancelPending(): void {
        this.intent += 1;
        this.deliveredHome = null;
        this.pendingValue = false;
        this.requestedAuto = null;
        this.audioRequested = false;
        this.audioRequestRoute = null;
    }

    private clearScope(): void {
        this.clearSource();
        this.shell?.remove();
        this.owner?.remove();
        this.owner = null;
        this.shell = null;
        this.content = null;
        this.autoContent = null;
        this.infoContent = null;
        this.decoderContent = null;
        this.autoplayHeading = null;
        this.skipHeading = null;
        this.resetAll = null;
        this.source = null;
        this.categories.clear();
        this.times.length = 0;
        this.autoChoices.length = 0;
        this.infoChoices.length = 0;
    }

    private clearSource(): void {
        this.source?.removeAttribute('data-fntv-tv-settings');
        this.source?.removeAttribute('data-fntv-settings-page');
        this.source?.removeAttribute('data-fntv-settings-pending');
        for (const [element, attributes] of this.marked) {
            for (const attribute of attributes) this.restore(element, attribute);
        }
        for (const remove of this.rowEvents.values()) remove();
        this.rowEvents.clear();
        this.marked.clear();
        this.source = null;
        this.page = null;
    }

    dispose(): void {
        this.cancelPending();
        this.clearScope();
        this.style.remove();
    }
}
