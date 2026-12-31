export const WEB_PLAYER_STYLES = `
#fntv-web-player-controls {
    --player-unit: calc(100vh / 720);
    --player-tv-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: fixed; inset: 0; z-index: 2147483640; pointer-events: none;
    font-family: 'Microsoft YaHei', sans-serif; color: #fff;
}
#fntv-web-player-controls * { box-sizing: border-box; }
html[data-fntv-player-cursor-hidden="true"] :is(
    video, .xgplayer, .xgplayer *,
    [data-fntv-gamepad-ui="true"], [data-fntv-gamepad-ui="true"] *,
    [data-fntv-player-panel="true"], [data-fntv-player-panel="true"] *,
    [data-fntv-player-speed="true"], [data-fntv-player-speed="true"] *
) { cursor: none !important; }
#fntv-web-player-info {
    position: absolute; top: 20px; left: 20px; max-width: calc(100% - 40px);
    padding: 10px 14px; border-radius: 6px; background: #000a;
    color: #fff; font-size: calc(18 * var(--player-unit)); line-height: 1.5;
    white-space: pre-wrap; overflow-wrap: anywhere;
}
#fntv-web-player-info[hidden] { display: none; }
#fntv-web-player-controls[data-layer="hidden"] .fntv-web-player-scene { display: none; }
.fntv-web-player-scene {
    position: absolute; inset: 55.28% 0 0;
    background: linear-gradient(transparent, #0008 50%, #000000f5);
}
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-scene,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-scene { top: 17.08%; }
.fntv-web-player-stack { position: fixed; inset: 0; }
.fntv-web-player-subtitle, .fntv-web-player-title,
.fntv-web-player-progress, .fntv-web-player-time, .fntv-web-player-tabs {
    position: absolute; left: 4.17%; right: 4.17%; margin: 0;
}
.fntv-web-player-subtitle {
    top: 66.94%; font-size: calc(20 * var(--player-unit)); color: #ccc;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.fntv-web-player-title {
    top: 71.39%; font-size: calc(40 * var(--player-unit)); font-weight: 500;
    line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.fntv-web-player-progress {
    top: 80.42%; height: calc(8 * var(--player-unit)); background: #ffffff57;
    pointer-events: auto; cursor: pointer; touch-action: none;
}
.fntv-web-player-progress::before { content: ''; position: absolute; inset: -10px 0; }
.fntv-web-player-progress[aria-disabled="true"] { cursor: default; }
.fntv-web-player-buffer, .fntv-web-player-played { position: absolute; inset: 0 auto 0 0; width: 0; }
.fntv-web-player-buffer { background: #9c9d9fcc; }
.fntv-web-player-played { background: #002d75; }
#fntv-web-player-controls[data-layer="progress"] .fntv-web-player-played { background: white; }
.fntv-web-player-thumb {
    position: absolute; top: 50%; width: calc(14 * var(--player-unit)); height: calc(14 * var(--player-unit));
    border-radius: 50%; background: #fff; transform: translate(-50%, -50%); display: none;
}
#fntv-web-player-controls[data-layer="progress"] .fntv-web-player-thumb { display: block; }
.fntv-web-player-time { top: 82.78%; font-size: calc(18 * var(--player-unit)); color: #ccc; line-height: 1.6; }
.fntv-web-player-tabs {
    top: 87.92%; left: calc(36 * var(--player-tv-unit)); right: auto;
    height: calc(64 * var(--player-tv-unit)); display: flex;
    gap: calc(64 * var(--player-tv-unit));
}
.fntv-web-player-tabs button {
    appearance: none; border: 0; background: transparent; color: #ccc;
    width: calc(180 * var(--player-tv-unit)); flex: none; height: 100%;
    padding: 0 calc(12 * var(--player-unit)); border-radius: 999px;
    font: inherit; font-size: calc(32 * var(--player-tv-unit));
    white-space: nowrap; cursor: pointer; pointer-events: auto;
}
.fntv-web-player-tabs button[aria-selected="true"] { color: #fff; }
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-tabs button[aria-selected="true"] {
    background: #ffffff29;
}
.fntv-web-player-tabs button[data-focused="true"] { color: #101114; background: #fff; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-subtitle,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-subtitle { display: none; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-title,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-title { display: none; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-progress,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-progress { display: none; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-time,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-time { display: none; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-tabs,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-tabs { top: 48.47%; }
.fntv-web-player-panel { display: none; position: fixed; left: 0; right: 0; top: 55.83%; bottom: 0; background: #000000d9; }
#fntv-web-player-controls[data-layer="tabs"] .fntv-web-player-panel,
#fntv-web-player-controls[data-layer="original"] .fntv-web-player-panel { display: block; }
.fntv-web-player-bubble {
    position: absolute; left: 50%; top: 40.28%; transform: translateX(-50%);
    padding: 12px 30px; border-radius: 30px; background: #2f3035f5;
    font-size: calc(29 * var(--player-unit)); font-variant-numeric: tabular-nums;
}
.fntv-web-player-bubble[hidden] { display: none; }
html[data-fntv-web-player-active="true"] .xgplayer xg-controls,
html[data-fntv-web-player-active="true"] .xgplayer .xgplayer-controls,
html[data-fntv-web-player-active="true"] .xgplayer xg-inner-controls,
html[data-fntv-web-player-active="true"] .xgplayer xg-left-grid,
html[data-fntv-web-player-active="true"] .xgplayer xg-right-grid,
html[data-fntv-web-player-active="true"] .xgplayer .xg-top-bar,
html[data-fntv-web-player-active="true"] .xgplayer .xg-bottom-bar,
html[data-fntv-web-player-active="true"] .xgplayer xg-progress,
html[data-fntv-web-player-active="true"] .xgplayer .xgplayer-progress,
html[data-fntv-web-player-active="true"] .xgplayer .xgplayer-progress-bottom,
html[data-fntv-web-player-active="true"] .xgplayer xg-mini-progress,
html[data-fntv-web-player-active="true"] .xgplayer .xg-mini-progress,
html[data-fntv-web-player-active="true"] .xgplayer xg-start,
html[data-fntv-web-player-active="true"] .xgplayer .xgplayer-start,
html[data-fntv-web-player-active="true"] .xgplayer xg-replay {
    opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
}
html[data-fntv-web-player-active="true"] #fntv-gamepad-hints { display: none !important; }
/* Source portals enter hidden until the synchronous adapter has prepared them.
   Keep native animation events running so React can finish its own unmount. */
html[data-fntv-web-player-active="true"] [data-player-popper-content="true"]:not([data-fntv-player-ready="true"]),
html[data-fntv-web-player-active="true"] .semi-portal-inner:has([data-player-popper-content="true"]:not([data-fntv-player-ready="true"])),
html[data-fntv-web-player-active="true"]:has(#fntv-web-player-controls [data-web-player-tab="倍速"][aria-selected="true"]) .semi-portal-inner:has(ul.semi-dropdown-menu[role="menu"]:not([data-fntv-player-ready="true"])),
[data-fntv-player-outgoing="true"],
.semi-portal-inner:has([data-fntv-player-outgoing="true"]) {
    opacity: 0 !important; pointer-events: none !important;
}
.semi-portal-inner:has([data-fntv-player-ready="true"]):not(:has([data-fntv-player-outgoing="true"])),
[data-fntv-player-panel="true"]:has([data-fntv-player-ready="true"]),
[data-fntv-speed-wrapper="true"]:has([data-fntv-player-ready="true"]) {
    opacity: 1 !important;
}
.semi-portal-inner:has([data-fntv-player-panel="true"]) {
    position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
    transform: none !important; pointer-events: none; z-index: 2147483643 !important;
}
[data-fntv-player-panel="true"] {
    position: fixed !important; left: 4.17vw !important; right: 4.17vw !important;
    top: 55.83vh !important; bottom: 0 !important; width: auto !important; height: auto !important;
    max-width: none !important; max-height: none !important; margin: 0 !important;
    transform: none !important; background: transparent !important; border: 0 !important;
    border-radius: 0 !important; box-shadow: none !important; pointer-events: auto;
    z-index: 2147483644 !important;
}
[data-fntv-player-content="true"] {
    width: 100% !important; height: 100% !important; max-height: 100% !important; overflow: hidden;
}
[data-fntv-player-content="true"] > div {
    width: 100% !important; height: 100% !important; max-height: 100% !important;
}
[data-fntv-player-panel="true"] .semi-tooltip-content,
[data-fntv-player-panel="true"] .semi-popover,
[data-fntv-player-panel="true"] .semi-popover-content {
    width: 100% !important; height: 100% !important; max-height: 100% !important;
}
[data-fntv-player-content="true"] .ms-container { max-height: 100% !important; }
[data-fntv-player-settings="true"] {
    --settings-unit: min(calc(100vh / 720), calc(100vw / 1040));
    color: rgba(255, 255, 255, .8);
}
[data-fntv-player-settings="true"] > div:not([data-fntv-gamepad-ui="true"]) {
    height: auto !important; min-height: 0 !important; max-height: 100% !important;
    overflow: auto; scrollbar-gutter: stable;
    padding: calc(16 * var(--settings-unit)) !important;
    background: rgba(16, 17, 20, .8); border: 1px solid #ffffff14;
    border-radius: calc(16 * var(--settings-unit));
}
[data-fntv-player-settings="true"] .group.flex.items-center.justify-between {
    min-height: calc(68 * var(--settings-unit));
    padding: calc(12 * var(--settings-unit)) calc(20 * var(--settings-unit));
    border-radius: calc(12 * var(--settings-unit));
}
[data-fntv-player-settings="true"] .trim-ui__player--skip-time-input {
    width: calc(90 * var(--settings-unit)) !important;
}
[data-fntv-player-settings="true"] input[type="time"] {
    min-height: calc(40 * var(--settings-unit)); font-variant-numeric: tabular-nums;
}
[data-fntv-player-episodes="true"] {
    --episode-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    --episode-row-scale: calc(344 * var(--episode-unit) / 108px);
    --episode-height: calc(282 * var(--episode-unit));
    scroll-behavior: auto !important;
}
[data-fntv-player-panel="true"]:has([data-fntv-player-episodes="true"]),
[data-fntv-player-panel="true"][data-fntv-player-episodes="true"] {
    left: calc(40 * min(calc(100vw / 1920), calc(100vh / 1080))) !important;
    right: calc(40 * min(calc(100vw / 1920), calc(100vh / 1080))) !important;
    animation-duration: 0.001s !important; animation-delay: 0s !important;
    transition: none !important;
}
[data-fntv-player-episodes="true"] * {
    transition: none !important; scroll-behavior: auto !important;
}
[data-fntv-episode-header="true"] {
    box-sizing: border-box; position: relative; flex: none !important;
    height: calc(102 * var(--episode-unit)) !important; min-height: calc(102 * var(--episode-unit));
    padding: calc(30 * var(--episode-unit)) 0 calc(20 * var(--episode-unit)) !important;
    border: 0 !important;
}
[data-fntv-episode-header="true"]:has([data-fntv-episode-count]:not([hidden])) [data-fntv-episode-source-title="true"],
[data-fntv-episode-header="true"][data-fntv-episode-grouped="true"] [data-fntv-episode-source-title="true"] { display: none !important; }
[data-fntv-episode-count] { color: #ffffffa6; font-size: calc(26 * var(--episode-unit)); line-height: 1.4; }
[data-fntv-episode-count][hidden] { display: none !important; }
[data-fntv-episode-native-switch="true"] { display: none !important; }
[data-fntv-episode-view-choices="true"] {
    display: flex; flex: none; gap: calc(2 * var(--episode-unit)); padding: calc(4 * var(--episode-unit));
    border: 1px solid #ffffff26; border-radius: calc(12 * var(--episode-unit));
}
[data-fntv-episode-view-switch="true"] {
    appearance: none; display: flex; align-items: center; justify-content: center; flex: none;
    width: calc(48 * var(--episode-unit)); height: calc(48 * var(--episode-unit));
    border: 0; padding: calc(8 * var(--episode-unit)); border-radius: calc(8 * var(--episode-unit));
    font: inherit; font-size: calc(22 * var(--episode-unit)); color: #ffffffa6; background: transparent; cursor: pointer;
}
[data-fntv-episode-view-switch="true"] svg { width: calc(32 * var(--episode-unit)); height: calc(32 * var(--episode-unit)); }
[data-fntv-episode-view-switch="true"] svg * { color: inherit !important; }
[data-fntv-episode-view-switch="true"][aria-selected="true"] { background: #ffffff26; color: white; }
[data-fntv-episode-group-frame="true"] { position: static !important; height: 0 !important; min-height: 0 !important; padding: 0 !important; overflow: visible !important; }
[data-fntv-episode-groups="true"] {
    position: absolute !important; top: calc(30 * var(--episode-unit)); left: 0; right: calc(132 * var(--episode-unit));
    height: calc(60 * var(--episode-unit)) !important; overflow-x: auto; overflow-y: hidden; scrollbar-width: none;
    display: flex; align-items: center; gap: calc(28 * var(--episode-unit)) !important;
}
[data-fntv-episode-group="true"] {
    box-sizing: border-box; flex: none; min-width: calc(120 * var(--episode-unit)) !important;
    height: calc(56 * var(--episode-unit)) !important; padding: 0 calc(28 * var(--episode-unit)) !important;
    color: #ffffffa6; font-size: calc(28 * var(--episode-unit)); line-height: 1.4;
    border-radius: calc(12 * var(--episode-unit));
}
[data-fntv-episode-group="true"][aria-selected="true"] { color: #3478e4 !important; }
[data-fntv-player-episodes="true"][data-fntv-episode-view="numbers"] [data-fntv-episode-number="true"] {
    width: 100% !important; height: 100% !important; min-width: 0 !important; min-height: 0 !important;
    box-sizing: border-box; font-size: calc(28 * var(--episode-unit)) !important;
    border-radius: calc(12 * var(--episode-unit)); background: #ffffff1a !important;
}
[data-fntv-episode-number="true"] * { font-size: inherit !important; }
[data-fntv-episode-number="true"][data-fntv-episode-current="true"] { color: #3478e4 !important; }
html[data-fntv-gamepad="active"] [data-fntv-episode-number="true"][data-fntv-gamepad-focus="true"] {
    outline: calc(4 * var(--episode-unit)) solid #fff !important; outline-offset: 0;
}
[data-fntv-player-episodes="true"] div:has(> [data-fntv-player-episode-scroller="true"]) {
    flex: 1 1 0% !important; width: 100%; min-height: 0;
}
[data-fntv-player-episodes="true"][data-fntv-episode-view="numbers"] [data-fntv-player-episode-scroller="true"] {
    position: relative; width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden;
}
[data-fntv-player-episodes="true"][data-fntv-episode-view="cards"] div:has(> [data-fntv-player-episode-scroller="true"]) {
    position: relative; overflow: hidden !important; margin-top: calc(20 * var(--episode-unit)); min-height: 0;
}
[data-fntv-player-episodes="true"][data-fntv-episode-view="cards"] [data-fntv-player-episode-scroller="true"] {
    position: absolute !important; left: 0; top: var(--episode-height);
    width: var(--episode-height) !important; max-height: none !important; flex: none !important;
    height: calc((100vw - 80 * var(--episode-unit)) / var(--episode-row-scale)) !important;
    transform: rotate(-90deg) scaleY(var(--episode-row-scale)); transform-origin: 0 0;
    scrollbar-width: none;
}
[data-fntv-player-episode-scroller="true"] .ms-track-box { display: none !important; }
[data-fntv-player-episodes="true"][data-fntv-episode-view="cards"] [data-fntv-player-episode="true"] {
    position: absolute !important; left: var(--episode-height); top: 0;
    width: calc(304 * var(--episode-unit)) !important; height: var(--episode-height) !important;
    transform: scaleY(calc(1 / var(--episode-row-scale))) rotate(90deg); transform-origin: 0 0;
    flex-direction: column !important; justify-content: flex-start !important;
    gap: 0 !important; padding: 0 !important; border-radius: 0; background: transparent !important;
}
[data-fntv-player-episode="true"] > div:first-child {
    width: 100% !important; height: calc(175 * var(--episode-unit)) !important; flex: none !important;
    border-radius: calc(16 * var(--episode-unit));
}
[data-fntv-player-episode="true"][data-fntv-episode-current="true"] > div:first-child::after {
    content: ''; position: absolute; right: calc(24 * var(--episode-unit)); bottom: calc(17 * var(--episode-unit));
    width: calc(40 * var(--episode-unit)); height: calc(40 * var(--episode-unit)); pointer-events: none;
    background: linear-gradient(#fff, #fff) 0 50% / 16% 35% no-repeat,
        linear-gradient(#fff, #fff) 28% 50% / 16% 80% no-repeat,
        linear-gradient(#fff, #fff) 56% 50% / 16% 55% no-repeat,
        linear-gradient(#fff, #fff) 84% 50% / 16% 95% no-repeat;
}
[data-fntv-player-episode="true"][data-fntv-episode-current="true"] > div:first-child > .absolute.right-2.top-2 { display: none !important; }
[data-fntv-player-episode="true"] > div:first-child > div[class~="min-w-[46px]"] {
    top: calc(8 * var(--episode-unit)); right: calc(12 * var(--episode-unit)); bottom: auto !important;
    padding: calc(4 * var(--episode-unit)) calc(8 * var(--episode-unit));
    height: auto !important; font-size: calc(22 * var(--episode-unit)); line-height: 1.4;
}
[data-fntv-player-episode="true"] > div:last-child {
    width: 100%; height: calc(107 * var(--episode-unit)); min-height: 0;
    flex: none !important; gap: 0 !important; overflow: visible !important;
}
[data-fntv-player-episode="true"] > div:last-child > h3 {
    display: block !important; flex: none !important; font-weight: 400 !important;
    margin: calc(16 * var(--episode-unit)) 0 0 !important;
    height: calc(40 * var(--episode-unit)); font-size: calc(28 * var(--episode-unit)) !important;
    line-height: calc(40 * var(--episode-unit)) !important;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
[data-fntv-player-episode="true"] > div:last-child > p {
    flex: none !important; margin: calc(16 * var(--episode-unit)) 0 0 !important;
    height: calc(34 * var(--episode-unit)); font-size: calc(24 * var(--episode-unit)) !important;
    line-height: calc(34 * var(--episode-unit)) !important;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
html [data-fntv-player-episode="true"] > div:last-child > h3,
html [data-fntv-player-episode="true"] > div:last-child > p { color: #ffffffa6 !important; }
html [data-fntv-player-episode="true"][data-fntv-episode-current="true"] > div:last-child > h3,
html [data-fntv-player-episode="true"][data-fntv-episode-current="true"] > div:last-child > p { color: #3478e4 !important; }
html[data-fntv-gamepad="active"] [data-fntv-player-episode="true"][data-fntv-gamepad-focus="true"] {
    outline: none !important; box-shadow: none !important;
    background: transparent !important; color: inherit !important; border-radius: 0;
}
html[data-fntv-gamepad="active"] [data-fntv-player-episode="true"][data-fntv-gamepad-focus="true"] > div:first-child {
    outline: calc(4 * var(--episode-unit)) solid #fff; outline-offset: 0;
}
[data-fntv-player-content="true"] [class~="text-base"],
[data-fntv-player-content="true"] [class~="text-sm"],
[data-fntv-player-content="true"] .semi-typography {
    font-size: 2.5vh !important; line-height: 1.4 !important;
}
html[data-fntv-gamepad="active"] [data-fntv-player-content="true"] [data-fntv-gamepad-focus="true"]:not([data-fntv-player-episode="true"]) {
    outline: none !important; box-shadow: none !important;
    border-radius: 7px; background: #fff !important; color: #101114 !important;
}
html[data-fntv-gamepad="active"] [data-fntv-player-content="true"] [data-fntv-gamepad-focus="true"]:not([data-fntv-player-episode="true"]) * {
    color: inherit !important;
}
html[data-fntv-web-player-active="true"] .trim-ui__player-shared-mount-point-wrapper:has(.trim-ui__player-modal-container) {
    z-index: 2147483646 !important; pointer-events: none;
}
html[data-fntv-web-player-active="true"] .trim-ui__player-shared-mount-point-wrapper:has([data-fntv-player-panel="true"]):not(:has(.trim-ui__player-modal-container)) {
    z-index: 2147483643 !important; pointer-events: none;
}
html[data-fntv-web-player-active="true"] .trim-ui__player-modal-container {
    z-index: 2147483646 !important; pointer-events: auto;
}
`;
