export const TV_TRACK_PRESENTATION_STYLES = `
[data-player-popper-content][data-fntv-tv-track] {
    --track-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    color: #ffffffcc; font: calc(28 * var(--track-unit))/1.4 'Microsoft YaHei', sans-serif;
}
[data-fntv-tv-track] .ms-container {
    width: 100% !important; max-height: 100% !important; scrollbar-gutter: stable;
}
[data-player-popper-content][data-fntv-tv-track="subtitle"] > [data-fntv-track-frame] {
    padding: 0 !important; border: 0 !important; border-radius: 0 !important;
    background: transparent !important; box-shadow: none !important;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-layout] {
    position: relative; display: grid !important; grid-template-columns: calc(400 * var(--track-unit)) minmax(0, 1fr);
    grid-template-rows: repeat(2, calc(80 * var(--track-unit))) minmax(0, 1fr);
    column-gap: calc(40 * var(--track-unit)); row-gap: calc(8 * var(--track-unit));
    width: 100%; height: 100%; min-height: 0; padding: calc(40 * var(--track-unit)) 0 !important;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-header],
[data-fntv-tv-track="subtitle"] [data-fntv-track-actions] { display: contents !important; overflow: visible !important; }
[data-fntv-tv-track="subtitle"] [data-fntv-track-heading] {
    grid-column: 1; grid-row: 1; display: flex; align-items: center; box-sizing: border-box;
    margin: 0; padding: 0 calc(36 * var(--track-unit)); border-radius: calc(8 * var(--track-unit));
    background: #ffffff10; color: #4388ee; font-size: 0; font-weight: 400;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-heading]::before {
    content: '选择字幕'; font-size: calc(28 * var(--track-unit));
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action] {
    grid-column: 1; grid-row: 2; box-sizing: border-box;
    width: 100%; height: calc(80 * var(--track-unit)) !important; min-height: 0;
    justify-content: flex-start; margin: 0; padding: 0 calc(36 * var(--track-unit)) !important;
    border: 0 !important; border-radius: calc(8 * var(--track-unit)) !important;
    background: #ffffff10; color: #ffffffcc; font-size: calc(28 * var(--track-unit)); font-weight: 400;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="add"] {
    grid-column: 2; grid-row: 1; padding: 0 calc(64 * var(--track-unit)) !important;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="add"] .semi-button-content,
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="add"] .semi-button-content > div {
    width: 100%; justify-content: space-between;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="add"] .semi-button-content > div > span::after { content: '字幕'; }
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="add"] svg { transform: rotate(-90deg); }
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="adjust"] .semi-button-content { font-size: 0; }
[data-fntv-tv-track="subtitle"] [data-fntv-track-action="adjust"] .semi-button-content::after {
    content: '调整字幕'; font-size: calc(28 * var(--track-unit));
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action] svg {
    width: calc(28 * var(--track-unit)); height: calc(28 * var(--track-unit));
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-action] .semi-button-content { font-weight: 400; }
[data-fntv-tv-track="subtitle"] [data-fntv-track-action]:disabled {
    color: #ffffff59; background: #ffffff08;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-actions] > div:has(> .semi-dropdown-menu) {
    top: calc(128 * var(--track-unit)) !important; left: calc(440 * var(--track-unit)) !important; right: auto !important;
    width: max-content; min-width: calc(400 * var(--track-unit)); max-width: calc(100vw - 160 * var(--track-unit));
    max-height: calc(100% - 168 * var(--track-unit)); overflow: auto;
    background: #17181ef5 !important; border: 1px solid #ffffff26 !important;
}
[data-fntv-tv-track="subtitle"] .semi-dropdown-item {
    min-height: calc(68 * var(--track-unit)); font-size: calc(26 * var(--track-unit)); white-space: nowrap;
}
[data-fntv-tv-track="subtitle"] .semi-dropdown-item [class~="text-base"] {
    font-size: inherit; line-height: 1.4;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-body] {
    grid-column: 2; grid-row: 2 / -1; min-height: 0; height: 100% !important; overflow: auto;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-empty] img {
    width: calc(120 * var(--track-unit)) !important; height: calc(120 * var(--track-unit)) !important;
}
[data-fntv-tv-track="subtitle"] [data-fntv-track-empty] { gap: calc(16 * var(--track-unit)) !important; }
[data-fntv-tv-track="subtitle"] [data-fntv-track-empty] p { margin: 0; color: #ffffff59; font-size: calc(24 * var(--track-unit)) !important; line-height: 1.4; }
[data-player-popper-content][data-fntv-tv-track="audio"] > [data-fntv-track-audio-frame] {
    box-sizing: border-box; width: min(100%, calc(1150 * var(--track-unit))) !important;
    max-height: 100% !important; height: 100% !important; margin: 0 auto;
    padding: calc(40 * var(--track-unit)) 0 !important; background: transparent !important;
    border: 0 !important; border-radius: 0 !important;
}
[data-fntv-tv-track="audio"] [data-fntv-track-audio-frame] .flex.min-h-0.flex-col {
    max-height: none !important;
}
[data-fntv-tv-track="audio"] [data-fntv-track-audio-frame] .flex.flex-col.gap-2.p-2,
[data-fntv-tv-track="audio"] [data-fntv-track-audio-frame] .box-border.min-h-0.flex-1.pt-2 { padding: 0 !important; }
[data-fntv-tv-track="audio"] [data-fntv-track-audio-heading] { display: none !important; }
[data-fntv-tv-track] [data-fntv-track-row] {
    box-sizing: border-box; width: 100%; min-height: calc(80 * var(--track-unit));
    margin-bottom: calc(8 * var(--track-unit)); padding: calc(18 * var(--track-unit)) calc(32 * var(--track-unit)) !important;
    border-radius: calc(8 * var(--track-unit)) !important; background: #ffffff10;
    color: #ffffffcc; font-size: calc(28 * var(--track-unit)); line-height: 1.4;
}
[data-fntv-tv-track] [data-fntv-track-row] [class~="max-w-[344px]"] { max-width: none; }
[data-fntv-tv-track="audio"] [data-fntv-track-row] [class~="max-w-[344px]"] {
    flex-direction: row; align-items: center; justify-content: space-between; width: 100%;
}
[data-fntv-tv-track="audio"] [data-fntv-track-row] [class~="max-w-[344px]"] > div:first-child {
    min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400;
}
[data-fntv-tv-track="audio"] [data-fntv-track-row] [class~="max-w-[344px]"] > div:last-child {
    flex: none; width: auto; margin-left: calc(32 * var(--track-unit));
    font-size: calc(28 * var(--track-unit)) !important; font-weight: 400;
}
[data-fntv-tv-track="audio"] [data-fntv-track-row] [class~="text-[var(--semi-color-primary)]"] { color: inherit !important; }
[data-fntv-tv-track="audio"] [data-fntv-track-selected="true"]::before {
    content: '✓'; flex: none; width: calc(32 * var(--track-unit)); margin-right: calc(16 * var(--track-unit));
}
[data-fntv-tv-track] [data-fntv-track-row] [class~="text-base"] {
    font-size: calc(28 * var(--track-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-tv-track] [data-fntv-track-row] [class~="text-xs"],
[data-fntv-tv-track] [data-fntv-track-row] [class~="text-sm"] {
    font-size: calc(22 * var(--track-unit)) !important; line-height: 1.4 !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-track] [data-fntv-track-row][data-fntv-gamepad-focus="true"],
html[data-fntv-gamepad="active"] [data-fntv-tv-track] [data-fntv-track-action][data-fntv-gamepad-focus="true"] {
    outline: none !important; background: #fff !important; color: #101114 !important;
    box-shadow: none !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-track] [data-fntv-track-row][data-fntv-gamepad-focus="true"] *,
html[data-fntv-gamepad="active"] [data-fntv-tv-track] [data-fntv-track-action][data-fntv-gamepad-focus="true"] * {
    color: #101114 !important;
}
[data-fntv-track-owner] {
    --track-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: fixed; left: 4.17vw; right: 4.17vw; top: 55.83vh; bottom: 0;
    pointer-events: none; z-index: 2147483644;
    font: calc(28 * var(--track-unit))/1.4 'Microsoft YaHei', sans-serif; color: #ffffffcc;
}
[data-fntv-track-owner][hidden] { display: none; }
[data-fntv-track-navigation] {
    position: absolute; left: 0; top: calc(40 * var(--track-unit));
    width: calc(400 * var(--track-unit)); display: flex; flex-direction: column;
    gap: calc(8 * var(--track-unit)); pointer-events: auto;
}
[data-fntv-track-adjustment-actions], [data-fntv-track-unavailable] {
    position: absolute; left: calc(440 * var(--track-unit)); right: 0;
    top: calc(40 * var(--track-unit)); bottom: calc(32 * var(--track-unit));
    overflow: auto; pointer-events: auto;
}
[data-fntv-track-unavailable] {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: calc(16 * var(--track-unit)); border-radius: calc(12 * var(--track-unit)); background: #ffffff14;
    color: #ffffff59; font-size: calc(24 * var(--track-unit));
}
[data-fntv-track-unavailable] img { width: calc(120 * var(--track-unit)); height: calc(120 * var(--track-unit)); }
[data-fntv-track-unavailable] p { margin: 0; }
[data-fntv-track-adjustment-actions][hidden], [data-fntv-track-unavailable][hidden] { display: none; }
[data-fntv-track-owner] button {
    box-sizing: border-box; display: flex; align-items: center; width: 100%; min-height: calc(80 * var(--track-unit));
    padding: 0 calc(36 * var(--track-unit)); margin: 0 0 calc(8 * var(--track-unit));
    border: 0; border-radius: calc(8 * var(--track-unit));
    background: #ffffff10; color: #ffffffcc; font: inherit; text-align: left; cursor: pointer;
}
[data-fntv-track-icon] {
    width: calc(32 * var(--track-unit)); height: calc(32 * var(--track-unit)); flex: none;
    mask-size: contain; mask-repeat: no-repeat; mask-position: center; background: currentColor;
}
[data-fntv-track-navigation] [data-fntv-track-category] { margin: 0; gap: calc(28 * var(--track-unit)); }
[data-fntv-track-adjustment] { justify-content: space-between; }
[data-fntv-track-owner] button[aria-selected="true"] { color: #4388ee; }
[data-fntv-track-owner] button:disabled { opacity: .4; cursor: default; }
html[data-fntv-gamepad="active"] [data-fntv-track-owner] button[data-fntv-gamepad-focus="true"] {
    background: #fff; color: #101114; outline: none !important; box-shadow: none !important;
}
[data-fntv-track-native="true"] [data-fntv-track-native-adapter] {
    display: block !important; box-sizing: border-box; width: 100%; height: 100%;
    padding: calc(40 * var(--track-unit)) 0 calc(32 * var(--track-unit)) calc(440 * var(--track-unit));
}
[data-fntv-track-native="true"] [data-fntv-track-native-adapter][hidden] { display: none !important; }
[data-fntv-track-native="true"] [data-fntv-track-frame] {
    width: 100% !important; max-width: none !important; height: 100% !important;
    max-height: none !important; padding: 0 !important;
    background: transparent !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
}
[data-fntv-track-native="true"] [data-fntv-track-layout] {
    display: flex !important; flex-direction: column; width: 100%; height: 100%; padding: 0 !important;
}
[data-fntv-track-native="true"] [data-fntv-track-heading],
[data-fntv-track-native="true"] [data-fntv-track-action="adjust"] { display: none !important; }
[data-fntv-track-native="true"] [data-fntv-track-action="add"] {
    position: relative; inset: auto; flex: none; width: 100%; margin: 0 0 calc(8 * var(--track-unit));
    padding: 0 calc(64 * var(--track-unit)) !important;
}
[data-fntv-track-native="true"] [data-fntv-track-body] {
    width: 100%; height: auto !important; min-height: 0; flex: 1;
}
[data-fntv-track-native="true"] [data-fntv-track-actions] > div:has(> .semi-dropdown-menu) {
    left: 0 !important; top: calc(88 * var(--track-unit)) !important;
}
[data-fntv-track-native="true"] [data-fntv-track-native-page="adjust"] {
    position: absolute; inset: 0; pointer-events: none;
}
[data-fntv-track-adjust-page] { visibility: hidden; }
[data-fntv-track-adjust-page]:has([data-fntv-track-adjust-open]) { visibility: visible; }
[data-fntv-track-adjust-page]:has([data-fntv-track-adjust-open]) * { overflow: visible !important; }
[data-fntv-track-adjust-page] .trim-ui__player--slider-group > :not([data-fntv-track-adjust-open]),
[data-fntv-track-adjust-page] h3,
[data-fntv-track-adjust-page] button { visibility: hidden !important; }
[data-fntv-track-adjust-open] {
    --track-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: fixed !important; right: calc(40 * var(--track-unit)); top: 28vh;
    width: min(85vw, calc(600 * var(--track-unit))) !important; min-height: calc(260 * var(--track-unit));
    padding: calc(40 * var(--track-unit)) !important; border-radius: calc(16 * var(--track-unit));
    background: #202126f5; box-shadow: 0 12px 48px #0008;
    z-index: 2147483647 !important; pointer-events: auto; visibility: visible !important;
    color: #fff; font-size: calc(28 * var(--track-unit));
}
[data-fntv-track-adjust-open] [role="slider"] { min-width: 24px; min-height: 24px; }
[data-fntv-track-reset-dialog] {
    position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
    width: min(85vw, calc(534 * var(--track-unit))); box-sizing: border-box;
    padding: calc(32 * var(--track-unit)); border-radius: calc(16 * var(--track-unit));
    background: #202126fa; box-shadow: 0 16px 70px #0009; z-index: 2147483647;
    pointer-events: auto; text-align: center;
}
[data-fntv-track-reset-dialog] button { justify-content: center; text-align: center; border-radius: 999px; }
`;
