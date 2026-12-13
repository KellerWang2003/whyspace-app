// What the screens can ask of the Mac side (src/preload/index.ts and the main process behind it), as a number. Raise
// it when the preload gains or changes something the screens need. A small update says which number it was built for,
// and an app with a lower one waits for its next full release instead of taking it (./package.ts).
// test/screens.test.ts fails when the preload's channels change and this number doesn't.
export const BRIDGE = 1
