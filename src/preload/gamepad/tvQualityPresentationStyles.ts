export const TV_QUALITY_PRESENTATION_STYLES = `
[data-fntv-tv-quality] {
    --quality-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: relative; box-sizing: border-box; isolation: isolate;
    padding: calc(40 * var(--quality-unit)) 0 !important;
    color: #ffffffcc; font-family: 'Microsoft YaHei', sans-serif;
}
[data-fntv-quality-owner] {
    position: fixed !important; left: 4.17vw; right: 4.17vw; top: 55.83vh; bottom: 0;
    padding: 0 !important; z-index: 2147483644; pointer-events: none;
}
[data-fntv-quality-owner] [data-fntv-quality-navigation] { pointer-events: auto; }
[data-player-popper-content][data-fntv-quality-pending="true"] {
    opacity: 0 !important; pointer-events: none !important;
}
[data-fntv-tv-quality] [data-fntv-quality-frame] {
    box-sizing: border-box; width: 100% !important; height: 100% !important;
    padding-left: calc(440 * var(--quality-unit));
}
[data-fntv-tv-quality] [data-fntv-quality-scroller] {
    width: 100%; height: 100%; overflow: auto !important; scrollbar-gutter: stable;
}
[data-fntv-tv-quality] [data-fntv-quality-list] {
    box-sizing: border-box; gap: calc(8 * var(--quality-unit)) !important;
    padding: 0 !important; min-height: 100%;
}
[data-fntv-tv-quality="routine"] [data-fntv-quality-list] {
    width: calc(700 * var(--quality-unit)); max-width: 100%;
}
[data-fntv-tv-quality] [data-fntv-quality-header] { display: none !important; }
[data-fntv-tv-quality] [data-fntv-quality-navigation] {
    position: absolute; left: 0; top: calc(40 * var(--quality-unit));
    display: flex; flex-direction: column; gap: calc(8 * var(--quality-unit));
    width: calc(400 * var(--quality-unit)) !important; height: auto !important;
}
[data-fntv-tv-quality] [data-fntv-quality-navigation] button,
[data-fntv-tv-quality] [data-fntv-quality-option] {
    position: relative; box-sizing: border-box; flex: none;
    width: 100%; min-height: calc(80 * var(--quality-unit));
    padding: 0 calc(36 * var(--quality-unit)) !important;
    border: 0; border-radius: calc(8 * var(--quality-unit));
    background: #ffffff0d; color: #ffffffcc;
    font: calc(28 * var(--quality-unit))/1.4 'Microsoft YaHei', sans-serif;
    text-align: left; cursor: pointer;
}
[data-fntv-tv-quality] [data-fntv-quality-option] {
    display: flex; align-items: center; padding-left: calc(88 * var(--quality-unit)) !important;
}
[data-fntv-tv-quality] [data-fntv-quality-navigation] button {
    display: flex; align-items: center; gap: calc(20 * var(--quality-unit));
}
[data-fntv-tv-quality] [data-fntv-quality-navigation] img {
    width: calc(40 * var(--quality-unit)); height: calc(40 * var(--quality-unit)); object-fit: contain;
    filter: brightness(0) invert(1); opacity: .8;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-quality] [data-fntv-quality-navigation] button[data-fntv-gamepad-focus="true"] img {
    filter: brightness(0);
}
[data-fntv-tv-quality] [data-fntv-quality-option] div {
    font-size: inherit !important; line-height: inherit !important; color: inherit !important;
}
[data-fntv-tv-quality] [data-fntv-quality-option] div.flex.gap-1 { gap: calc(16 * var(--quality-unit)) !important; }
[data-fntv-tv-quality] [data-fntv-quality-resolution-label] { text-transform: uppercase; }
[data-fntv-tv-quality="routine"] [data-fntv-quality-kind="auto"] { order: -2; }
[data-fntv-tv-quality="routine"] [data-fntv-quality-kind="original"] { order: -1; }
[data-fntv-tv-quality="routine"] [data-fntv-quality-kind="original"] div.flex.gap-1 { display: none; }
[data-fntv-tv-quality="routine"] div[data-fntv-quality-original-label],
[data-fntv-tv-quality="advanced"] div[data-fntv-quality-bitrate] { font-size: 0 !important; }
[data-fntv-tv-quality="routine"] [data-fntv-quality-original-label]::after {
    content: '原始画质'; font-size: calc(28 * var(--quality-unit)); line-height: 1.4;
}
[data-fntv-tv-quality="advanced"] [data-fntv-quality-bitrate] {
    display: flex; align-items: center; justify-content: space-between; width: 100%; gap: calc(16 * var(--quality-unit));
}
[data-fntv-tv-quality="advanced"] [data-fntv-quality-bitrate]::before {
    content: attr(data-fntv-quality-bitrate); font-size: calc(28 * var(--quality-unit)); line-height: 1.4;
}
[data-fntv-tv-quality="advanced"] [data-fntv-quality-bitrate]::after {
    content: '原始画质'; font-size: calc(24 * var(--quality-unit)); line-height: 1.4;
}
[data-fntv-tv-quality] [data-fntv-quality-option] > svg {
    width: calc(32 * var(--quality-unit)); height: calc(32 * var(--quality-unit));
}
[data-fntv-tv-quality] [data-fntv-quality-selected="true"] > svg:has(path[d^="M20.707"]) { display: none; }
[data-fntv-tv-quality] [data-fntv-quality-selected="true"]::before {
    content: '✓'; position: absolute; left: calc(36 * var(--quality-unit));
    font-size: calc(32 * var(--quality-unit)); line-height: 1;
}
[data-fntv-tv-quality] [data-fntv-quality-navigation] button[aria-selected="true"] { color: #3478e4; }
html[data-fntv-gamepad="active"] [data-fntv-tv-quality] [data-fntv-gamepad-focus="true"],
[data-fntv-tv-quality] [data-fntv-quality-navigation] button:focus-visible {
    background: #fff !important; color: #101114 !important;
    outline: 0 !important; box-shadow: none !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-quality] [data-fntv-gamepad-focus="true"] * {
    color: #101114 !important;
}
[data-fntv-tv-quality] [data-fntv-quality-columns] {
    display: grid !important; grid-template-columns: minmax(0, 700fr) minmax(0, 580fr);
    align-items: start; gap: calc(40 * var(--quality-unit)) !important;
}
[data-fntv-tv-quality] [data-fntv-quality-columns] > div {
    width: 100% !important; min-width: 0; gap: calc(8 * var(--quality-unit)) !important;
}
[data-fntv-tv-quality] [data-fntv-quality-columns] > div > div[class~="h-[34px]"] { display: none; }
[data-fntv-tv-quality] [data-fntv-quality-columns] > div:first-child [data-fntv-quality-option] > svg { display: none; }
`;
