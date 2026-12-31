/** DOM fullscreen exposes only the selected subtree. Keep controller UI inside it. */
export function overlayHost(): HTMLElement {
    const fullscreen = document.fullscreenElement;
    return fullscreen instanceof HTMLElement && !(fullscreen instanceof HTMLVideoElement)
        ? fullscreen : document.body;
}
