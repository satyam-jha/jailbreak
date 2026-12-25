/**
 * Where heads are on screen, as fractions of the stage. The room writes these every
 * frame and speech bubbles read them, without going through React.
 */
export const anchors = new Map<string, { x: number; y: number }>();
