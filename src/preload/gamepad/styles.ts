export const GAMEPAD_STYLES = `
html[data-fntv-gamepad="active"] [data-fntv-gamepad-focus="true"] {
    outline: 3px solid #91d7ff !important;
    outline-offset: 4px !important;
    box-shadow: 0 0 0 6px rgba(62, 155, 230, .26) !important;
}
html[data-fntv-gamepad="active"] #custom-titlebar { opacity: 0; pointer-events: none; }
html[data-fntv-gamepad="active"] [data-fntv-gamepad-focus="true"] [class*="play-mask"] {
    opacity: 1 !important; visibility: visible !important;
}
#fntv-gamepad-hints {
    position: fixed; left: 50%; bottom: 15px; transform: translateX(-50%);
    max-width: calc(100vw - 36px); z-index: 2147483645; pointer-events: none;
    padding: 11px 20px; border: 1px solid #ffffff29; border-radius: 12px;
    background: #101720ed; color: #e8f2ff; box-shadow: 0 5px 24px #0005;
    font: 15px/1.5 'Segoe UI', 'Microsoft YaHei', sans-serif;
    display: flex; gap: 18px; flex-wrap: wrap; justify-content: center;
}
html:not([data-fntv-gamepad="active"]) #fntv-gamepad-hints { display: none; }
#fntv-gamepad-hints[hidden] { display: none; }
#fntv-gamepad-hints kbd { display: inline-block; color: #a9dcff; font-weight: 700; margin-right: 5px; }
.fntv-gamepad-overlay {
    position: fixed; inset: 0; z-index: 2147483646; background: #050b14bb;
    display: flex; align-items: center; justify-content: center;
    padding: 24px 24px 86px; box-sizing: border-box; color: #eef5ff;
    font: 18px/1.6 'Segoe UI', 'Microsoft YaHei', sans-serif;
}
.fntv-gamepad-panel {
    background: #162130; border: 1px solid #ffffff29; border-radius: 18px;
    padding: 26px; width: min(730px, 88vw); max-height: calc(100vh - 150px);
    overflow: auto; box-shadow: 0 20px 70px #0008; scrollbar-gutter: stable;
}
.fntv-gamepad-panel h2 { font-size: 25px; margin: 0 0 20px; color: #fff; }
.fntv-gamepad-panel p { margin: 8px 0 18px; }
.fntv-gamepad-panel button {
    appearance: none; background: #293b50; border: 1px solid #ffffff30;
    border-radius: 8px; padding: 10px 16px; min-height: 46px;
    color: #f4f8ff; font: inherit; cursor: pointer;
}
.fntv-gamepad-panel button:hover { background: #3a526f; }
.fntv-gamepad-menu { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; }
.fntv-gamepad-help { white-space: pre-line; }
.fntv-gamepad-keyboard-preview {
    white-space: pre-wrap; overflow-wrap: anywhere; min-height: 32px;
    background: #0b1420; border-radius: 8px; padding: 12px; margin-bottom: 12px;
    max-height: 110px; overflow: auto;
}
.fntv-gamepad-composition { color: #a9dcff; min-height: 30px; letter-spacing: 1px; }
.fntv-gamepad-keyboard-row { display: flex; justify-content: center; gap: 8px; margin: 8px 0; }
.fntv-gamepad-keyboard-row button { min-width: 43px; padding: 8px 11px; }
.fntv-gamepad-candidates { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0 16px; }
.fntv-gamepad-candidates button { min-width: 48px; }
.fntv-gamepad-status {
    position: fixed; top: 38px; left: 50%; transform: translateX(-50%);
    z-index: 2147483647; border-radius: 10px; background: #101720ed;
    color: #eef5ff; padding: 12px 22px; font: 18px/1.5 'Segoe UI', 'Microsoft YaHei', sans-serif;
    pointer-events: none;
}
`;
