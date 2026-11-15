// Whyspace design tokens: the Week 8 high-fi design system as code.
// Source: the whyspace-wireframe prototype (src/index.css and the #/design-system page), Nov 14 2026.
// Components use these values only. Never a raw hex, font size, spacing or radius.

export const colors = {
  // Brand. Forest only marks primary actions; text and secondary actions stay gray.
  paper: '#FDFDFC', // page, cards, popovers
  forest: '#40542E', // primary buttons, checked controls, progress
  leaf: '#6A854C', // focus ring
  roseInk: '#A8486A', // destructive
  layer: '#F0F0EC', // the rail and other layers behind the paper sheet
  backdrop: '#1616162E', // dims the page behind a window (the prototype's oklch(0.2 0 0 / 0.18))
  badge: '#2B2B27', // count badges and needs-you dots (ink)

  // Grays
  ink: '#0A0A0A', // main text
  inkStrong: '#171717', // text on gray fills
  inkMuted: '#737373', // secondary text
  gray50: '#FAFAFA',
  gray100: '#F5F5F5', // secondary and muted fills, hover
  gray200: '#E5E5E5', // borders, inputs
  gray300: '#D4D4D4',
  gray400: '#A1A1A1',
  gray600: '#525252',
  white: '#FFFFFF',
} as const

export const fonts = {
  serif: 'Geist Serif', // one weight (400)
  sans: 'Instrument Sans',
  mono: 'Geist Mono',
} as const

// Sizes, line heights and letter spacing in px.
export const type = {
  display: { font: fonts.serif, size: 36, lineHeight: 40, letterSpacing: -0.36, weight: 400 },
  title: { font: fonts.serif, size: 28, lineHeight: 34, letterSpacing: -0.28, weight: 400, stroke: 0.5 },
  heading: { font: fonts.serif, size: 20, lineHeight: 26, letterSpacing: 0, weight: 400 },
  subhead: { font: fonts.sans, size: 16, lineHeight: 24, letterSpacing: 0, weight: 600 },
  section: { font: fonts.sans, size: 14, lineHeight: 20, letterSpacing: 0, weight: 600 },
  prose: { font: fonts.sans, size: 16, lineHeight: 26, letterSpacing: 0, weight: 400 },
  body: { font: fonts.sans, size: 14, lineHeight: 20, letterSpacing: 0, weight: 400 },
  label: { font: fonts.sans, size: 12, lineHeight: 16, letterSpacing: 0.12, weight: 500 },
  caption: { font: fonts.sans, size: 12, lineHeight: 16, letterSpacing: 0, weight: 400 },
} as const

// The 4px scale, in px. Key = steps of 4px.
export const space = {
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  4: 16,
  6: 24,
  8: 32,
  12: 48,
  16: 64,
} as const

// Named paddings, in px.
export const padding = {
  rowHeight: 36, // navigation rows
  rowX: 12,
  tileY: 14, // tiles in a list, like a project's threads
  tileX: 16,
  tileGap: 8,
  window: 60, // inside a window over the page: the prototype's dialog (28) plus its body (32)
} as const

export const radius = {
  button: 10, // buttons, segmented controls
  sm: 12, // menu items, keys
  md: 14, // inputs, menus
  row: 16, // list rows, panels inside a card
  sheet: 20, // project marks, the page sheet
  card: 24, // cards
  full: 9999, // badges, avatars
} as const

export const icon = {
  strokeWidth: 1.5, // Lucide
} as const

// App layout sizes, in px (desktop app, added for the first screens on Nov 15 2026).
export const layout = {
  sidebar: 248, // project list on the left
  content: 760, // reading width of the decisions column
  authCard: 400, // sign-in and join card
  window: 672, // a window over the page, like a decision and its why
  control: 40, // height of inputs and buttons
} as const
