export const TV_DETAIL_PRESENTATION_STYLES = `
html:has([data-fntv-tv-detail]) div.hidden.h-full[class~="lg:!block"]:has(> div.relative.box-border.flex.h-full.flex-col.px-5.py-7[class~="w-[260px]"]) {
    display: none !important;
}
html:has([data-fntv-tv-detail]) #fntv-gamepad-hints { display: none !important; }
[data-fntv-tv-detail] {
    --detail-unit: min(calc(100vw / 1920), calc(100vh / 1080));
    position: relative; isolation: isolate; display: grid !important;
    grid-template-columns: minmax(0, 1fr); align-content: start; gap: 0 !important;
    box-sizing: border-box; width: 100%; min-height: 100vh; margin: 0 !important;
    padding: calc(80 * var(--detail-unit)) !important; color: #fff;
    font: calc(28 * var(--detail-unit))/1.4 'Microsoft YaHei', sans-serif;
}
[data-fntv-tv-detail="tv"] { padding: calc(104 * var(--detail-unit)) !important; }
[data-fntv-tv-detail="season"] {
    grid-template-columns: calc(316 * var(--detail-unit)) minmax(0, 1fr);
    column-gap: calc(60 * var(--detail-unit)) !important;
    padding-top: calc(96 * var(--detail-unit)) !important;
    padding-bottom: calc(96 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail]::before {
    content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none;
    background: linear-gradient(90deg, #101114ed, #101114a6 60%, #10111440),
        linear-gradient(0deg, #101114 2%, transparent 90%);
}
[data-fntv-tv-detail] [data-fntv-detail-flat="true"] { display: contents !important; }
[data-fntv-tv-detail] > *, [data-fntv-tv-detail] [data-fntv-detail-flat="true"] > * {
    order: 20; grid-column: 1 / -1; min-width: 0;
}
[data-fntv-tv-detail] [data-fntv-detail-part="background"] {
    display: block !important; position: fixed !important; inset: 0 !important;
    width: 100vw !important; height: 100vh !important; z-index: -2; pointer-events: none;
}
[data-fntv-tv-detail] [data-fntv-detail-part="background"] img {
    width: 100% !important; height: 100% !important; object-fit: cover; object-position: center top;
}
[data-fntv-tv-detail] [data-fntv-detail-part="shade"] { display: none !important; }
[data-fntv-tv-detail] [data-fntv-detail-part="title"] {
    order: 1; position: relative !important; inset: auto !important; width: 100% !important;
    max-width: calc(1000 * var(--detail-unit)); margin: 0 0 calc(8 * var(--detail-unit)) !important;
    padding: 0 !important; gap: calc(8 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="title"] h2 {
    margin: 0 !important; color: #fff; font-size: calc(56 * var(--detail-unit)) !important;
    line-height: 1.25 !important; font-weight: 600; white-space: nowrap;
    overflow: hidden; text-overflow: ellipsis; -webkit-line-clamp: unset !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="title"] h3 {
    margin: 0 !important; font-size: calc(32 * var(--detail-unit)) !important;
    line-height: 1.4 !important; color: #fff;
}
[data-fntv-tv-detail] [data-fntv-detail-part="subtitle"] {
    order: 1; margin: 0 0 calc(8 * var(--detail-unit));
    color: #fff; font-size: calc(32 * var(--detail-unit)); line-height: 1.4;
}
[data-fntv-tv-detail="episode"] [data-fntv-detail-part="title"] h3,
[data-fntv-tv-detail="episode"] [data-fntv-detail-part="title"] > div:not(:has(img)) {
    font-size: calc(26 * var(--detail-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="title"] img {
    position: relative !important; inset: auto !important; width: auto; height: auto;
    max-width: 100% !important; max-height: calc(165 * var(--detail-unit)) !important;
    object-fit: contain; object-position: left center;
}
[data-fntv-tv-detail] [data-fntv-detail-part="title"] > div.pointer-events-none.relative {
    height: calc(165 * var(--detail-unit)) !important; width: auto;
    margin-bottom: calc(36 * var(--detail-unit));
}
[data-fntv-tv-detail="season"] [data-fntv-detail-part="title"] > div.pointer-events-none.relative,
[data-fntv-tv-detail="season"] [data-fntv-detail-part="title"] img {
    max-height: calc(74 * var(--detail-unit)) !important; height: calc(74 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail="episode"] [data-fntv-detail-part="title"] > div:not(:has(img)) * {
    font-size: inherit !important; line-height: inherit !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="metadata"] {
    order: 2; display: flex !important; flex-wrap: wrap; justify-content: flex-start !important;
    max-width: calc(1000 * var(--detail-unit)); margin: 0 0 calc(8 * var(--detail-unit)) !important;
    font-size: calc(28 * var(--detail-unit)) !important; color: #ffffffcc;
}
[data-fntv-tv-detail] [data-fntv-detail-part="metadata"] span {
    font-size: inherit !important; line-height: 1.4 !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="metadata"] * {
    font-size: inherit !important; line-height: 1.4 !important;
}
[data-fntv-tv-detail="tv"] [data-fntv-detail-part="metadata"] > div:last-child {
    flex-basis: 100%; margin-top: calc(16 * var(--detail-unit));
}
[data-fntv-tv-detail="tv"] [data-fntv-detail-part="metadata"] > div:nth-last-child(2) { display: none; }
[data-fntv-tv-detail] [data-fntv-detail-part="summary"] {
    order: 3; width: 100%; max-width: calc(1000 * var(--detail-unit));
    margin: 0 0 calc(16 * var(--detail-unit)) !important;
    font-size: calc(28 * var(--detail-unit)) !important; line-height: 1.5 !important; color: #fff;
}
[data-fntv-tv-detail] [data-fntv-detail-part="progress"] {
    order: 4; display: flex; align-items: center; gap: calc(8 * var(--detail-unit)) !important;
    width: max-content; max-width: 100%; margin: 0 0 calc(12 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="progress"] > div {
    width: calc(400 * var(--detail-unit)) !important; max-width: 65vw; flex: none;
}
[data-fntv-tv-detail] [data-fntv-detail-part="progress"] > span {
    font-size: calc(26 * var(--detail-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] {
    order: 5; display: flex; align-items: center; width: max-content;
    gap: calc(28 * var(--detail-unit)) !important; height: calc(80 * var(--detail-unit)) !important;
    margin: 0 0 calc(48 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] button,
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] div[class~="size-[54px]"] {
    box-sizing: border-box; min-width: calc(80 * var(--detail-unit)) !important;
    width: calc(80 * var(--detail-unit)) !important; height: calc(80 * var(--detail-unit)) !important;
    min-height: 0 !important; padding: 0 !important; border-radius: calc(80 * var(--detail-unit)) !important;
    background: #525459b2; color: #ffffffcc;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] button.semi-button-primary {
    min-width: calc(128 * var(--detail-unit)) !important; width: auto !important;
    padding: 0 calc(28 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] button.semi-button-primary span[class~="mr-1.5"] {
    width: auto; margin-right: calc(12 * var(--detail-unit)) !important;
    font-size: calc(36 * var(--detail-unit)) !important; overflow: visible;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] svg {
    width: calc(40 * var(--detail-unit)) !important; height: calc(40 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] button:hover,
[data-fntv-tv-detail] [data-fntv-detail-part="actions"] div[class~="size-[54px]"]:hover {
    background: #ffffff33; color: #fff;
}
[data-fntv-tv-detail] [data-fntv-detail-part="versions"] {
    order: 6; margin: 0 0 calc(40 * var(--detail-unit)) !important;
    gap: calc(12 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="versions"] button {
    max-width: 100%; min-height: calc(56 * var(--detail-unit)); height: auto !important;
    padding: calc(12 * var(--detail-unit)) calc(24 * var(--detail-unit)) !important;
    border-radius: calc(10 * var(--detail-unit)); font-size: calc(28 * var(--detail-unit)) !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="versions"] button:hover { background: #ffffff26; }
[data-fntv-tv-detail] [data-fntv-detail-part="streams"] {
    order: 7; display: flex !important; flex-wrap: wrap; justify-content: flex-start !important;
    gap: calc(28 * var(--detail-unit)) !important; margin: 0 0 calc(48 * var(--detail-unit)) !important;
    font-size: calc(28 * var(--detail-unit));
}
[data-fntv-tv-detail] [data-fntv-detail-part="streams"] span { font-size: inherit !important; }
[data-fntv-tv-detail] [data-fntv-detail-stream] {
    position: relative; box-sizing: border-box; justify-content: space-between !important;
    width: calc(300 * var(--detail-unit)); height: calc(64 * var(--detail-unit));
    padding: 0 calc(24 * var(--detail-unit)); margin-top: calc(48 * var(--detail-unit));
    border: 1px solid #ffffff14; border-radius: calc(16 * var(--detail-unit)); background: #2f3035cc;
}
[data-fntv-tv-detail] [data-fntv-detail-stream]::before {
    position: absolute; left: 0; top: calc(-48 * var(--detail-unit));
    color: #ffffffcc; font-size: calc(28 * var(--detail-unit)); line-height: 1.4;
}
[data-fntv-tv-detail] [data-fntv-detail-stream="subtitle"]::before { content: '字幕'; }
[data-fntv-tv-detail] [data-fntv-detail-stream="audio"]::before { content: '音频'; }
[data-fntv-tv-detail] [class~="text-sm"]:not(div.group[class~="w-[120px]"][class~="h-[145px]"] *),
[data-fntv-tv-detail] [class~="text-xs"]:not(div.group[class~="w-[120px]"][class~="h-[145px]"] *),
[data-fntv-tv-detail] [class~="text-base"]:not(div.group[class~="w-[120px]"][class~="h-[145px]"] *),
[data-fntv-tv-detail] .semi-typography:not(div.group[class~="w-[120px]"][class~="h-[145px]"] *) {
    font-size: calc(26 * var(--detail-unit)) !important; line-height: 1.4 !important;
}
[data-fntv-tv-detail] [data-fntv-detail-part="title"] { color: #fff; }
[data-fntv-tv-detail] [data-fntv-detail-part="poster"] { display: none !important; }
[data-fntv-tv-detail="season"] [data-fntv-detail-part="poster"] {
    display: block !important; order: 0; grid-column: 1; grid-row: 1 / span 5;
    width: calc(316 * var(--detail-unit)) !important; height: calc(474 * var(--detail-unit)) !important;
    border-radius: calc(16 * var(--detail-unit)); overflow: hidden;
}
[data-fntv-tv-detail="season"] [data-fntv-detail-part="poster"] img { width: 100%; height: 100%; object-fit: cover; }
[data-fntv-tv-detail="season"] [data-fntv-detail-part="title"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="subtitle"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="metadata"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="summary"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="progress"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="actions"] { grid-column: 2; }
[data-fntv-tv-detail="season"] [data-fntv-detail-part="summary"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="metadata"],
[data-fntv-tv-detail="season"] [data-fntv-detail-part="title"] { max-width: none; }
html[data-fntv-gamepad="active"] [data-fntv-tv-detail] [data-fntv-gamepad-focus="true"] {
    outline-color: #fff !important; box-shadow: none !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-detail] [data-fntv-detail-part="actions"] [data-fntv-gamepad-focus="true"] {
    outline: none !important; background: #fff !important; color: #101114 !important;
}
html[data-fntv-gamepad="active"] [data-fntv-tv-detail] [data-fntv-detail-part="actions"] [data-fntv-gamepad-focus="true"] svg {
    color: #101114 !important;
}
[data-fntv-tv-detail] div.group[class~="w-[120px]"][class~="h-[145px]"] p {
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
[data-fntv-tv-detail] .card-root > a > .semi-typography {
    box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
`;
