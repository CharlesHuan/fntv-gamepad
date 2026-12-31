export const SKIP_TIME_EDITOR_STYLES = `
.fntv-gamepad-overlay:has(> [data-fntv-skip-editor="true"]) {
    inset: 0 !important; width: 100vw !important; height: 100vh !important;
    max-height: none !important; padding: 0 !important; background: #0008;
}
html:has([data-fntv-skip-editor="true"]) #fntv-web-player-controls { visibility: hidden !important; }
[data-player-popper-content]:has([data-fntv-skip-editor="true"]) > div:not(.fntv-gamepad-overlay) {
    opacity: 0 !important; pointer-events: none !important;
}
.fntv-gamepad-panel[data-fntv-skip-editor="true"] {
    --skip-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    box-sizing: border-box; flex: none; width: calc(800 * var(--skip-unit));
    max-width: calc(100vw - 32px); max-height: calc(100vh - 32px);
    padding: calc(24 * var(--skip-unit)) calc(44 * var(--skip-unit)) calc(32 * var(--skip-unit));
    overflow: auto; scrollbar-gutter: auto; border: 1px solid #ffffff14;
    border-radius: calc(16 * var(--skip-unit)); background: #101114cc;
    color: #ffffffcc; font: calc(26 * var(--skip-unit))/1.4 'Microsoft YaHei', sans-serif;
    box-shadow: none;
}
[data-fntv-skip-editor="true"] * { box-sizing: border-box; }
[data-fntv-skip-editor="true"] [hidden] { display: none !important; }
[data-fntv-skip-editor="true"] h2 {
    margin: 0; color: #fff; font-size: calc(32 * var(--skip-unit)); font-weight: 500;
}
[data-fntv-skip-editor="true"] .fntv-skip-scope {
    margin: calc(4.5 * var(--skip-unit)) 0 0; color: #ffffffcc;
    font-size: calc(24 * var(--skip-unit)); overflow-wrap: anywhere;
}
[data-fntv-skip-editor="true"] .fntv-skip-divider {
    height: 1px; margin-top: calc(24 * var(--skip-unit)); background: #ffffff26;
}
[data-fntv-skip-editor="true"] .fntv-skip-warning {
    display: flex; align-items: center; gap: calc(6 * var(--skip-unit));
    padding: calc(10.5 * var(--skip-unit)) calc(16 * var(--skip-unit));
    margin: calc(26 * var(--skip-unit)) 0 0; border-radius: calc(8 * var(--skip-unit));
    background: #001942; color: #0066ff; font-size: calc(26 * var(--skip-unit));
}
[data-fntv-skip-editor="true"] .fntv-skip-warning::before {
    content: '!'; display: inline-flex; flex: none; align-items: center; justify-content: center;
    width: calc(30 * var(--skip-unit)); height: calc(30 * var(--skip-unit));
    border: calc(2 * var(--skip-unit)) solid currentColor; border-radius: 50%;
    font-size: calc(24 * var(--skip-unit)); line-height: 1;
}
[data-fntv-skip-editor="true"] .fntv-skip-duration {
    margin: calc(26 * var(--skip-unit)) 0 0; text-align: center;
    font-size: calc(40 * var(--skip-unit)); font-variant-numeric: tabular-nums;
}
[data-fntv-skip-editor="true"] button {
    appearance: none; font: inherit; border: 0; cursor: pointer;
    color: #ffffffcc; background: transparent; box-shadow: none;
    outline: none; min-height: 0; padding: 0;
}
.fntv-gamepad-panel[data-fntv-skip-editor="true"] button:hover:not(:disabled):not(:focus):not([data-fntv-gamepad-focus="true"]) {
    background: #ffffff1a; color: #fff;
}
[data-fntv-skip-editor="true"] .fntv-skip-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: calc(18 * var(--skip-unit)); width: 100%; height: calc(98 * var(--skip-unit));
    padding: 0 calc(32 * var(--skip-unit)); margin-top: calc(26 * var(--skip-unit));
    border-radius: calc(12 * var(--skip-unit)); text-align: left;
    background: #2f3035cc;
}
[data-fntv-skip-editor="true"] .fntv-skip-row span { pointer-events: none; }
[data-fntv-skip-editor="true"] .fntv-skip-row-label { min-width: 0; overflow-wrap: anywhere; }
[data-fntv-skip-editor="true"] .fntv-skip-row-value { flex: none; }
[data-fntv-skip-editor="true"] .fntv-skip-actions {
    display: flex; justify-content: center; gap: calc(12 * var(--skip-unit));
    margin-top: calc(26 * var(--skip-unit));
}
[data-fntv-skip-editor="true"] .fntv-skip-actions button {
    width: calc(250 * var(--skip-unit)); height: calc(68 * var(--skip-unit));
    border-radius: calc(40 * var(--skip-unit)); background: #2f3035cc; color: #ffffffa6;
}
[data-fntv-skip-editor="true"] button:disabled { color: #ffffff59 !important; cursor: default; }
[data-fntv-skip-editor="true"] [data-fntv-skip-unavailable="true"] { color: #ffffff59; }
html [data-fntv-skip-editor="true"] button:not(:disabled):focus,
html [data-fntv-skip-editor="true"] button:not(:disabled)[data-fntv-gamepad-focus="true"] {
    color: #101114 !important; background: #fff !important;
    outline: none !important; box-shadow: none !important;
}
.fntv-gamepad-panel[data-fntv-skip-editor="true"][data-fntv-skip-stage="picker"] {
    width: calc(650 * var(--skip-unit)); height: calc(204 * var(--skip-unit));
    padding: 0; overflow: hidden;
}
[data-fntv-skip-picker="true"] {
    display: flex; justify-content: center; align-items: center; gap: calc(24 * var(--skip-unit));
    height: 100%;
}
[data-fntv-skip-editor="true"] .fntv-skip-wheel {
    position: relative; flex: none; width: calc(245 * var(--skip-unit)); height: 100%;
    border-radius: 0; background: transparent !important; overflow: hidden;
    font-variant-numeric: tabular-nums;
}
html [data-fntv-skip-editor="true"] button.fntv-skip-wheel:not(:disabled):focus,
html [data-fntv-skip-editor="true"] button.fntv-skip-wheel:not(:disabled)[data-fntv-gamepad-focus="true"] {
    background: transparent !important; color: #ffffffcc !important;
}
[data-fntv-skip-editor="true"] .fntv-skip-wheel > span {
    display: flex; align-items: center; justify-content: center; width: 100%;
    height: calc(68 * var(--skip-unit)); font-size: calc(30 * var(--skip-unit));
}
[data-fntv-skip-editor="true"] .fntv-skip-wheel-neighbor { color: #ffffff65; }
[data-fntv-skip-editor="true"] .fntv-skip-wheel-selected {
    gap: calc(15 * var(--skip-unit)); border-radius: calc(68 * var(--skip-unit));
    background: #ffffff1a; color: #ffffffa6;
}
html[data-fntv-gamepad="active"] [data-fntv-player-content="true"] [data-fntv-skip-editor="true"] .fntv-skip-wheel[data-fntv-skip-selected="true"] .fntv-skip-wheel-selected,
html [data-fntv-skip-editor="true"] .fntv-skip-wheel[data-fntv-skip-selected="true"] .fntv-skip-wheel-selected {
    background: #fff !important; color: #101114 !important;
}
[data-fntv-skip-editor="true"] .fntv-skip-wheel-selected small { font-size: calc(26 * var(--skip-unit)); }
`;
