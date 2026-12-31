export const TV_HOME_PRESENTATION_STYLES = `
html[data-fntv-web-home="true"] {
    --home-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    --semi-color-bg-0: #101114; --semi-color-bg-1: #101114;
}
html[data-fntv-web-home="true"] #fntv-gamepad-hints { display: none !important; }
html[data-fntv-web-home="true"] [data-fntv-home-sidebar-frame="true"] { display: contents !important; }
html[data-fntv-web-home="true"] [data-fntv-home-sidebar="true"] { display: none !important; }
html[data-fntv-web-home="true"] [data-fntv-home-sidebar="true"][data-fntv-home-menu-open="true"] {
    display: flex !important; position: fixed !important; inset: 0 auto 0 0 !important;
    width: min(calc(460 * var(--home-unit)), 90vw) !important; height: 100vh !important;
    padding: calc(32 * var(--home-unit)) !important; box-sizing: border-box;
    z-index: 2147483646 !important; background: #101114fa; box-shadow: 20px 0 80px #000a;
    color: #ffffffcc; font-size: calc(28 * var(--home-unit));
}
html[data-fntv-web-home="true"] [data-fntv-home-sidebar="true"] a.group.h-10 {
    min-height: calc(62 * var(--home-unit)); height: auto; font-size: calc(26 * var(--home-unit));
}
html[data-fntv-web-home="true"] [data-fntv-home-sidebar="true"] a.group.h-10 [title] {
    font-size: inherit !important; line-height: 1.4 !important;
}
[data-fntv-home-menu-close="true"] { display: none; }
[data-fntv-home-menu-open="true"] > [data-fntv-home-menu-close="true"] {
    display: block; flex: none; border: 0; border-radius: calc(30 * var(--home-unit));
    padding: calc(12 * var(--home-unit)) calc(24 * var(--home-unit));
    margin-bottom: calc(24 * var(--home-unit)); background: #ffffff14; color: #fff; font: inherit;
}
[data-fntv-home-header-frame="true"] { height: calc(128 * var(--home-unit)) !important; flex: none !important; }
[data-fntv-home-header="true"] {
    height: 100%; padding: calc(34 * var(--home-unit)) calc(80 * var(--home-unit)) !important;
    box-sizing: border-box; color: #ffffffcc; background: #101114;
}
[data-fntv-home-header="true"] > div:first-child { overflow: visible; min-width: 0; }
[data-fntv-home-original-title="true"] { display: none !important; }
[data-fntv-home-navigation="true"] {
    display: flex; align-items: center; gap: calc(28 * var(--home-unit));
    margin-left: calc(88 * var(--home-unit)); height: calc(60 * var(--home-unit));
}
[data-fntv-home-navigation="true"] a {
    display: flex; align-items: center; flex: none; height: 100%; margin: 0;
    padding: 0 calc(8 * var(--home-unit)); color: #ffffffcc; background: transparent;
    border: 0; border-radius: calc(12 * var(--home-unit)); font-size: calc(28 * var(--home-unit));
    line-height: 1.4; text-decoration: none;
}
[data-fntv-home-navigation="true"] a[aria-current="page"] { color: #6e9ee8; }
[data-fntv-home-search="true"] {
    position: fixed !important; left: calc(80 * var(--home-unit)) !important;
    top: calc(34 * var(--home-unit)) !important; width: calc(60 * var(--home-unit)) !important;
    height: calc(60 * var(--home-unit)) !important; min-width: 0 !important; padding: calc(12 * var(--home-unit)) !important;
    margin: 0 !important; border-radius: 50% !important; background: transparent !important;
}
[data-fntv-home-search="true"] svg { width: 100% !important; height: 100% !important; }
[data-fntv-home-search="true"] > span,
[data-fntv-home-search="true"] > div { width: 100% !important; height: 100% !important; }
[data-fntv-home-header="true"] [data-fntv-home-search="true"] * {
    font-size: calc(36 * var(--home-unit)) !important;
}
[data-fntv-home-header="true"] > div:nth-child(2) {
    height: calc(60 * var(--home-unit)) !important; gap: calc(28 * var(--home-unit)) !important;
    padding-left: calc(28 * var(--home-unit)) !important;
}
[data-fntv-home-header="true"] > div:nth-child(2) button:not([data-fntv-home-search]) {
    min-width: calc(60 * var(--home-unit)); min-height: calc(60 * var(--home-unit));
}
[data-fntv-home-tools="true"] { display: flex; align-items: center; gap: calc(28 * var(--home-unit)); flex: none; }
[data-fntv-home-tools="true"] button {
    display: flex; align-items: center; justify-content: center;
    width: calc(60 * var(--home-unit)); height: calc(60 * var(--home-unit));
    border: 0; border-radius: 50%; margin: 0; padding: 0;
    background: #ffffff12; color: #ffffffa6; font-size: calc(34 * var(--home-unit)); cursor: pointer;
}
[data-fntv-home-tools="true"] time { color: #c9c9d0; font-size: calc(29 * var(--home-unit)); white-space: nowrap; }
[data-fntv-home-logo="true"] { height: calc(40 * var(--home-unit)); width: auto; max-width: calc(180 * var(--home-unit)); object-fit: contain; }
[data-fntv-home-root="true"] {
    display: flex !important; flex-direction: column !important; gap: 0 !important;
    padding: 0 0 calc(80 * var(--home-unit)) !important; background: #101114; color: #ffffffcc;
}
[data-fntv-home-section] { margin-bottom: calc(46 * var(--home-unit)) !important; min-width: 0; }
[data-fntv-home-section="libraries"] { order: 1; }
[data-fntv-home-section="continue"] { order: 2; }
[data-fntv-home-section="categories"] { order: 3; }
[data-fntv-home-section="extra"] { order: 4; }
[data-fntv-home-section="libraries"] > .semi-typography { display: none !important; }
[data-fntv-home-section="continue"] > .semi-typography { font-size: 0 !important; }
[data-fntv-home-section="continue"] > .semi-typography > * { display: none !important; }
[data-fntv-home-section="continue"] > .semi-typography::before { content: '最近观看'; font-size: calc(36 * var(--home-unit)); line-height: 1.4; }
[data-fntv-home-section] > .semi-typography {
    padding: 0 calc(80 * var(--home-unit)) !important; margin-bottom: calc(26 * var(--home-unit)) !important;
    color: #ffffffcc; font-size: calc(36 * var(--home-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-home-section] > .ms-container {
    padding-left: calc(80 * var(--home-unit)) !important; padding-top: calc(8 * var(--home-unit));
    padding-bottom: calc(8 * var(--home-unit)); scroll-padding-inline: calc(80 * var(--home-unit));
}
[data-fntv-home-root="true"] .library-card-root {
    width: calc(410 * var(--home-unit)) !important; height: calc(298 * var(--home-unit)) !important;
    min-width: 0 !important; aspect-ratio: auto !important; padding: calc(8 * var(--home-unit));
    margin: 0 calc(28 * var(--home-unit)) 0 0 !important; border: calc(2 * var(--home-unit)) solid #ffffff14 !important;
    border-radius: calc(16 * var(--home-unit)) !important; background: #111418e6 !important;
}
[data-fntv-home-root="true"] .library-card-root > div { border-radius: calc(8 * var(--home-unit)); }
[data-fntv-home-root="true"] .library-card-root > div > div:first-child {
    padding: 0 !important; height: calc(222 * var(--home-unit)); flex: none !important;
}
[data-fntv-home-root="true"] .library-card-root > div > div:last-child {
    height: calc(60 * var(--home-unit)) !important; padding: 0 !important;
}
[data-fntv-home-root="true"] .library-card-root .semi-typography {
    margin: 0 calc(16 * var(--home-unit)) !important; width: 100%; min-width: 0;
    color: #fff; font-size: calc(28 * var(--home-unit)) !important; line-height: 1.4 !important;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    text-align: center;
}
[data-fntv-home-root="true"] .continue-card-root {
    width: calc(398 * var(--home-unit)) !important; min-width: 0 !important;
    margin: 0 calc(28 * var(--home-unit)) 0 0 !important; overflow: visible;
}
[data-fntv-home-root="true"] .continue-card-root > div:first-child {
    width: 100%; height: calc(224 * var(--home-unit)); margin-bottom: calc(12 * var(--home-unit));
    border-radius: calc(16 * var(--home-unit));
}
[data-fntv-home-root="true"] .continue-poster-box { width: 100% !important; height: 100% !important; }
[data-fntv-home-root="true"] .continue-card-root > a > div {
    min-width: 0; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    font-size: calc(28 * var(--home-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-home-root="true"] .continue-card-root > a > div + div {
    color: #ffffffa6; font-size: calc(24 * var(--home-unit)) !important;
}
[data-fntv-home-section="categories"] > h2 {
    margin: 0 0 calc(26 * var(--home-unit)); padding: 0 calc(80 * var(--home-unit));
    font-size: calc(36 * var(--home-unit)); line-height: 1.4; font-weight: 600;
}
[data-fntv-home-category-row="true"] {
    display: flex; gap: calc(28 * var(--home-unit)); overflow-x: auto; scrollbar-width: none;
    padding: calc(8 * var(--home-unit)) calc(80 * var(--home-unit)); scroll-padding-inline: calc(80 * var(--home-unit));
}
[data-fntv-home-category] {
    position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center;
    flex: 0 0 calc(410 * var(--home-unit)); height: calc(180 * var(--home-unit));
    border-radius: calc(20 * var(--home-unit)); overflow: hidden; padding: 0; margin: 0;
    background: linear-gradient(135deg, #343943, #242832); color: #fff; text-decoration: none;
}
[data-fntv-home-category="movie"] { background: linear-gradient(135deg, #2e4347, #243237); }
[data-fntv-home-category="tv"] { background: linear-gradient(135deg, #403a4d, #302d3b); }
[data-fntv-home-category="live"] { background: linear-gradient(135deg, #2e4255, #28313c); }
[data-fntv-home-category="other"] { background: linear-gradient(135deg, #493d43, #332d35); }
[data-fntv-home-category] > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
[data-fntv-home-category] > svg { position: absolute; width: 55%; height: 120%; right: 0; bottom: -25%; opacity: .12; transform: rotate(12deg); }
[data-fntv-home-category-label="true"], [data-fntv-home-category-count="true"] {
    position: relative; display: block; width: 100%; max-width: 100%; padding: 0 calc(12 * var(--home-unit));
    overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; line-height: 1.4;
}
[data-fntv-home-category-label="true"] { font-size: calc(40 * var(--home-unit)); font-weight: 700; }
[data-fntv-home-category-count="true"] { color: #ffffffcc; font-size: calc(28 * var(--home-unit)); }
[data-fntv-home-category-count="true"][hidden] { display: none; }
html[data-fntv-web-home="true"][data-fntv-gamepad="active"] [data-fntv-gamepad-focus="true"] {
    outline: calc(4 * var(--home-unit)) solid #fff !important; outline-offset: calc(3 * var(--home-unit)) !important; box-shadow: none !important;
}
html[data-fntv-web-home="true"][data-fntv-gamepad="active"] .library-card-root[data-fntv-gamepad-focus="true"] > div > div:last-child {
    background: #fff !important; color: #101114 !important;
}
html[data-fntv-web-home="true"][data-fntv-gamepad="active"] .library-card-root[data-fntv-gamepad-focus="true"] .semi-typography { color: #101114 !important; }
`;
