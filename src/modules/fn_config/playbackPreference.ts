export function isMpvPlaybackEnabled(value: unknown): boolean {
    // This web-player variant enables MPV only through an explicit preference.
    return value === true;
}
