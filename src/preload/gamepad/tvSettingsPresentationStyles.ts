export const TV_SETTINGS_PRESENTATION_STYLES = `
[data-fntv-tv-settings] {
    --settings-tv-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: relative; box-sizing: border-box; padding: calc(40 * var(--settings-tv-unit)) 0 !important;
    color: #ffffffcc; font: calc(28 * var(--settings-tv-unit))/1.4 'Microsoft YaHei', sans-serif;
}
[data-fntv-settings-owner] {
    position: fixed !important; left: 4.17vw; right: 4.17vw; top: 55.83vh; bottom: 0;
    padding: 0 !important; z-index: 2147483644; pointer-events: none;
}
html:has([data-fntv-skip-editor="true"]) [data-fntv-settings-owner] { visibility: hidden !important; }
[data-fntv-tv-settings] [data-fntv-settings-shell] {
    position: absolute; inset: calc(40 * var(--settings-tv-unit)) 0 calc(32 * var(--settings-tv-unit));
    width: auto !important; height: auto !important; pointer-events: none;
}
[data-fntv-tv-settings] [data-fntv-settings-navigation] {
    position: absolute; left: 0; top: 0; bottom: 0;
    width: calc(400 * var(--settings-tv-unit)); display: flex; flex-direction: column;
    gap: calc(8 * var(--settings-tv-unit)); overflow: auto; pointer-events: auto;
}
[data-fntv-tv-settings] [data-fntv-settings-content] {
    position: absolute; left: calc(440 * var(--settings-tv-unit)); right: 0; top: 0; bottom: 0;
    overflow: auto; scrollbar-gutter: stable; pointer-events: auto;
}
[data-fntv-tv-settings] [data-fntv-settings-content][hidden] { display: none; }
[data-fntv-tv-settings] [data-fntv-settings-shell] [hidden] { display: none !important; }
[data-fntv-tv-settings] [data-fntv-settings-navigation],
[data-fntv-tv-settings] [data-fntv-settings-content],
[data-fntv-tv-settings] [data-fntv-settings-source] .ms-container { scrollbar-width: none; }
[data-fntv-tv-settings] [data-fntv-settings-navigation]::-webkit-scrollbar,
[data-fntv-tv-settings] [data-fntv-settings-content]::-webkit-scrollbar,
[data-fntv-tv-settings] [data-fntv-settings-source] .ms-container::-webkit-scrollbar { display: none; width: 0; height: 0; }
[data-fntv-tv-settings] [data-fntv-settings-shell] button {
    box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; flex: none;
    width: 100%; min-height: calc(80 * var(--settings-tv-unit)); margin: 0 0 calc(8 * var(--settings-tv-unit));
    padding: 0 calc(36 * var(--settings-tv-unit)); border: 0; border-radius: calc(8 * var(--settings-tv-unit));
    background: #ffffff0d; color: #ffffffcc; font: inherit; text-align: left; cursor: pointer;
}
[data-fntv-tv-settings] [data-fntv-settings-content] h3 {
    margin: 0 0 calc(20 * var(--settings-tv-unit)); font: inherit; color: #fff;
}
[data-fntv-tv-settings] [data-fntv-settings-navigation] button { margin: 0; justify-content: flex-start; gap: calc(20 * var(--settings-tv-unit)); }
[data-fntv-tv-settings] [data-fntv-settings-icon] {
    width: calc(40 * var(--settings-tv-unit)); height: calc(40 * var(--settings-tv-unit)); flex: none;
    mask-size: contain; mask-repeat: no-repeat; mask-position: center; background: currentColor;
}
[data-fntv-tv-settings] [data-fntv-settings-content] h3:not(:first-child) { margin-top: calc(36 * var(--settings-tv-unit)); }
[data-fntv-tv-settings] [data-fntv-settings-auto],
[data-fntv-tv-settings] [data-fntv-settings-info] { position: relative; justify-content: flex-start !important; padding-left: calc(88 * var(--settings-tv-unit)) !important; }
[data-fntv-tv-settings] [data-fntv-settings-auto][aria-checked="true"]::before,
[data-fntv-tv-settings] [data-fntv-settings-info][aria-checked="true"]::before { content: '✓'; position: absolute; left: calc(36 * var(--settings-tv-unit)); }
[data-fntv-settings-readonly="true"] {
    box-sizing: border-box; margin: 0; padding: calc(24 * var(--settings-tv-unit)) calc(36 * var(--settings-tv-unit));
    color: #ffffffa6; font: inherit; line-height: 1.4;
}
[data-fntv-tv-settings] [data-fntv-settings-navigation] [aria-selected="true"] { color: #3478e4 !important; }
[data-player-popper-content][data-fntv-tv-settings] > [data-fntv-settings-source] {
    position: absolute !important; box-sizing: border-box;
    left: calc(440 * var(--settings-tv-unit)); right: 0;
    top: calc(40 * var(--settings-tv-unit)); bottom: calc(32 * var(--settings-tv-unit));
    width: auto !important; height: auto !important; min-height: 0 !important; max-height: none !important;
    margin: 0 !important; padding: 0 !important; overflow: hidden;
    background: transparent !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
}
[data-fntv-tv-settings="auto"] > [data-fntv-settings-source],
[data-fntv-tv-settings="info"] > [data-fntv-settings-source],
[data-fntv-tv-settings="decoder"] > [data-fntv-settings-source],
html:has([data-fntv-settings-owner][data-fntv-settings-pending="true"]) [data-player-popper-content][data-fntv-tv-settings] > [data-fntv-settings-source] {
    opacity: 0; pointer-events: none;
}
[data-fntv-tv-settings] [data-fntv-settings-source] .ms-container {
    box-sizing: border-box; width: 100% !important; height: 100% !important;
    min-height: 0 !important; max-height: none !important; overflow: auto !important;
}
[data-fntv-tv-settings] [data-fntv-settings-native-list] {
    box-sizing: border-box; width: 100% !important; height: auto !important;
    min-height: 0 !important; max-height: none !important; padding: 0 !important;
    gap: calc(8 * var(--settings-tv-unit)) !important;
}
[data-fntv-tv-settings] [data-fntv-settings-native-section] {
    width: 100% !important; height: auto !important; min-height: 0 !important; max-height: none !important;
}
[data-fntv-tv-settings] [data-fntv-settings-source] :has(> [data-fntv-settings-row]) {
    gap: calc(8 * var(--settings-tv-unit)) !important;
}
[data-fntv-settings-page="advanced"]:not([data-fntv-tv-settings="web"]) [data-fntv-settings-native-section] > .mt-2 {
    margin-top: 0 !important;
}
[data-fntv-tv-settings]:not([data-fntv-tv-settings="web"]) [data-fntv-settings-native-header] { display: none !important; }
[data-fntv-tv-settings] [data-fntv-settings-row],
[data-fntv-tv-settings] [data-fntv-settings-advanced-row] {
    position: relative; box-sizing: border-box; flex: none; width: 100%;
    height: auto !important; min-height: calc(80 * var(--settings-tv-unit)) !important;
    margin: 0 !important;
    padding: 0 calc(36 * var(--settings-tv-unit)) !important;
    background: #ffffff0d; border-radius: calc(8 * var(--settings-tv-unit)) !important;
}
[data-fntv-tv-settings][data-fntv-settings-page="ratio"] [data-fntv-settings-row],
[data-fntv-tv-settings][data-fntv-settings-page="audio"] [data-fntv-settings-row] { padding-left: calc(88 * var(--settings-tv-unit)) !important; }
[data-fntv-tv-settings][data-fntv-settings-page="audio"] [data-fntv-settings-row] [class~="max-w-[344px]"] { max-width: none !important; }
[data-fntv-tv-settings][data-fntv-settings-page="audio"] [data-fntv-settings-row] .text-xs { font-size: calc(22 * var(--settings-tv-unit)) !important; line-height: 1.4 !important; }
[data-fntv-tv-settings] [data-fntv-settings-selected]::before {
    content: '✓'; position: absolute; left: calc(36 * var(--settings-tv-unit)); font-size: calc(32 * var(--settings-tv-unit));
}
[data-fntv-tv-settings] [data-fntv-settings-selected] svg:has(path[d^="M20.707"]) { display: none; }
[data-fntv-tv-settings] [data-fntv-settings-row] div,
[data-fntv-tv-settings] [data-fntv-settings-row] span { color: inherit !important; }
[data-fntv-tv-settings] [data-fntv-settings-source] .text-base,
[data-fntv-tv-settings] [data-fntv-settings-source] .semi-typography { font-size: calc(28 * var(--settings-tv-unit)) !important; line-height: 1.4 !important; }
[data-fntv-tv-settings] [data-fntv-settings-advanced-row] p { margin: 0 !important; }
[data-fntv-tv-settings] [data-fntv-settings-advanced-row] p:first-child { font-size: calc(28 * var(--settings-tv-unit)) !important; line-height: 1.25 !important; }
[data-fntv-tv-settings] [data-fntv-settings-advanced-row] p + p { font-size: calc(22 * var(--settings-tv-unit)) !important; line-height: 1.4 !important; }
[data-fntv-tv-settings] [data-fntv-settings-advanced-row] .semi-switch { transform: scale(1.4); transform-origin: right center; }
[data-fntv-tv-settings] [data-fntv-settings-advanced-row][aria-disabled="true"] { color: #ffffff59; }
html [data-fntv-tv-settings] button:focus-visible,
html[data-fntv-gamepad="active"] [data-fntv-tv-settings] [data-fntv-gamepad-focus="true"] {
    background: white !important; color: #101114 !important; outline: none !important; box-shadow: none !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-settings] [data-fntv-settings-row][data-fntv-gamepad-focus="true"] * { color: #101114 !important; }
`;
