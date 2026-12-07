// The watercolor filter's levels, shared by <Paint> (paint.tsx) and the pictures painted once (painted-fill.tsx).

// Safari blurs a filter's whole picture when it softens an edge by a fraction of a px (feGaussianBlur with
// stdDeviation 0.45 comes out like a blur of several px: Keller, Dec 6), so every watercolor looked out of focus
// there. In Safari the paint's edge goes unsoftened instead; at 2x it looks the same.
export const SAFARI =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Electron/.test(navigator.userAgent)
/** The step that softens the paint's rough edge, as markup: none in Safari (SAFARI). */
export function softenEdge(stdDeviation: number): string {
  return SAFARI
    ? '<feOffset in="cut" dx="0" dy="0" result="shape"/>'
    : `<feGaussianBlur in="cut" stdDeviation="${stdDeviation}" result="shape"/>`
}

export type PaintLevel = 'soft' | 'ribbon' | 'painted' | 'torn'
export const LEVELS: Record<
  PaintLevel,
  { rough: number; edgeFreq: number; bloom: number; rim: number; grain: number }
> = {
  soft: { rough: 2, edgeFreq: 0.05, bloom: 0.7, rim: 0.16, grain: 0.05 },
  // ribbon: the illustrations drawn in code (ribbons.tsx). Painted pigment, edges only gently uneven.
  ribbon: { rough: 2.6, edgeFreq: 0.03, bloom: 1, rim: 0.26, grain: 0.07 },
  painted: { rough: 4.5, edgeFreq: 0.045, bloom: 1, rim: 0.25, grain: 0.07 },
  torn: { rough: 10, edgeFreq: 0.06, bloom: 1, rim: 0.28, grain: 0.08 }
}

/** The same watercolor filter as markup, for a picture painted once (painted-fill.tsx). Keep it in step with <Paint>. */
export function paintFilterMarkup(id: string, level: PaintLevel = 'painted', seed = 3): string {
  const L = LEVELS[level]
  return `<filter id="${id}" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="${L.edgeFreq}" numOctaves="3" seed="${seed}" result="en"/>
<feDisplacementMap in="SourceGraphic" in2="en" scale="${L.rough}" xChannelSelector="R" yChannelSelector="G" result="cut"/>
${softenEdge(0.45)}
<feTurbulence type="fractalNoise" baseFrequency="0.006 0.01" numOctaves="4" seed="${seed + 11}" result="ln"/>
<feColorMatrix in="ln" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${-2 * L.bloom} ${1.02 * L.bloom}" result="poolMask"/>
<feComposite in="shape" in2="poolMask" operator="in" result="pool"/>
<feBlend in="pool" in2="shape" mode="multiply" result="pooled"/>
<feColorMatrix in="ln" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${1.8 * L.bloom} ${-0.88 * L.bloom}" result="lt"/>
<feComposite in="lt" in2="shape" operator="in" result="lift"/>
<feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="${seed + 23}" result="gn"/>
<feColorMatrix in="gn" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${-9 * L.grain} ${4.9 * L.grain}" result="grMask"/>
<feComposite in="shape" in2="grMask" operator="in" result="gr"/>
<feMorphology in="shape" operator="erode" radius="2" result="er"/>
<feGaussianBlur in="er" stdDeviation="3" result="erb"/>
<feComposite in="shape" in2="erb" operator="out" result="rimMask"/>
<feComponentTransfer in="rimMask" result="rimSoft"><feFuncA type="linear" slope="${L.rim * 3}"/></feComponentTransfer>
<feMerge result="body"><feMergeNode in="pooled"/><feMergeNode in="lift"/></feMerge>
<feBlend in="gr" in2="body" mode="multiply" result="grained"/>
<feBlend in="rimSoft" in2="grained" mode="multiply"/>
</filter>`
}
