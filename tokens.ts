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
  fill: '#0A0A0A0D', // soft gray fill (ink at 5%): secondary buttons
  fillHover: '#0A0A0A17', // a hovered secondary button (ink at 9%)
  tile: '#0A0A0A12', // the open tab in a segmented switch (ink at 7%)
  hairline: '#00000012', // faint rings and lines (7%)
  field: '#0000001A', // the ring around an input (10%)
  fieldHover: '#00000029', // the ring around a hovered input (16%)
  halo: '#6A854C29', // the glow around a focused input (leaf at 16%)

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
  bodyStrong: { font: fonts.sans, size: 14, lineHeight: 20, letterSpacing: 0, weight: 500 }, // buttons, tabs, field labels
  captionStrong: { font: fonts.sans, size: 12, lineHeight: 16, letterSpacing: 0, weight: 500 }, // small buttons, badges
  code: { font: fonts.mono, size: 11, lineHeight: 16, letterSpacing: 0, weight: 400 }, // names on the Components screen
} as const

// The 4px scale, in px. Key = steps of 4px.
export const space = {
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  3.5: 14,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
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
  dialog: 28, // inside a dialog
  trayInset: 5, // around the rows in a tray
  trayGap: 3, // between the rows in a tray
  itemY: 16, // inside a row in a tray
  itemX: 18,
} as const

export const radius = {
  button: 10, // buttons, segmented controls
  sm: 12, // inputs, menu items, keys
  md: 14, // menus (the Foundations page lists inputs here too, but high-fi inputs draw at 12)
  row: 16, // list rows, panels inside a card
  sheet: 20, // project marks, the page sheet
  card: 24, // cards, dialogs
  tray: 22, // a tray that holds rows
  trayEnd: 18, // the first and last row in a tray
  trayMiddle: 7, // the rows between them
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
  control: 36, // height of inputs and buttons
  controlXs: 24, // small buttons inside rows
  controlSm: 32, // small buttons
  controlLg: 40, // large buttons
  dialogMd: 448, // a short dialog, like New thread
  dialogLg: 512, // a dialog
  tileMin: 176, // the narrowest a tile gets in a decision's rows of tiles
  select: 176, // a Select on its own, like a status picker
  textarea: 64, // the shortest a textarea gets
  marker: 7, // the hand-drawn marker under an open line tab
  devPage: 912, // the Components screen's column, as wide as the design system page's
  devMargin: 140, // the Components screen's margin, with each group's name
  devField: 384, // a field on the Components screen
  devNarrow: 576, // a wide specimen on the Components screen, like an empty state
} as const
