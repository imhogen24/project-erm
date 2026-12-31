// What the two tests of the family leave alone: app/family.test.ts, which reads the code,
// and e2e/family.spec.ts, which measures what is drawn. Everything that is not named here is
// read and measured.

// Files and folders of apps/academy whose code is not read, each with the reason.
export const DIFFERS = {
  "app/page.tsx": "The landing page has large words and scenes of its own.",
  "app/plans": "The landing page has large words and scenes of its own.",
  "components/website":
    "The landing page has large words and scenes of its own. Its controls are measured as they are drawn.",
  "app/website.css": "The landing page has large words and scenes of its own.",
  "app/plans.css": "The landing page has large words and scenes of its own.",
  "app/showpiece.css":
    "The landing page has large words and scenes of its own.",
  "app/quotes.css":
    "The words of people on /feedback are large, and larger the shorter they are.",
  "app/look.css": "The landing page has large words and scenes of its own.",
  "components/look/frame.tsx": "A part of the landing page.",
  "app/look-scale.css": "Here the sizes get their names.",
} as const satisfies Record<string, string>

// Rules of a stylesheet that draw something, by how their selector begins, each with what
// it draws. Its sizes are those of the drawing.
export const DRAWS = {
  ".look-wait-days": "A chart: a bar for each day of waiting.",
  ".look-entrance-scene": "The machine beside the forms before signing in.",
  ".look-lane": "A chart: the bars of a semester.",
  ".look-calendar": "A chart: the bars of a semester.",
  ".look-ghost": "The bars of what is still being read.",
  ".look-poster-ring": "The ring of /design as large as a poster.",
  ".look-ring-sheet": "The rings of /design, large enough to study.",
} as const satisfies Record<string, string>

// What is drawn and no text or sign of a step, by its selector, each with what it is. It is
// not measured in e2e/family.spec.ts.
export const DRAWN = {
  ".look-dial": "A chart: how far a project or a phase is.",
  ".look-entrance-main > .look-heading":
    "The title of a page before the app opens, in the size of the landing page. It goes over with components/look/entrance.tsx.",
  ".look-face:not([data-size='large'])":
    "The small face is as high as a chip, 24px, and two letters of 13px do not fit in its circle. They are 11px. Whose face it is stands in words beside it, or in the list of the team.",
  ".drawing-preview": "A drawing or a picture that somebody put in.",
  ".look :is(.look-title, .look-heading, .look-second, .look-statement, .look-closing)":
    "The large words of the landing page.",
  ".look :is(h2, h3):is(.look-name, .look-caption, .look-body)":
    "The names between the large words and the text of the landing page.",
  ".quote-words":
    "The words of people on /feedback: the shorter a quote, the larger it is.",
  ".look-scene": "The scenes of the landing page, each a drawing of the app.",
  ".look-ghost": "The bars of what is still being read.",
  ".look-poster-ring > svg": "The ring of /design as large as a poster.",
  ".look-ring-sheet svg": "The rings of /design, large enough to study.",
  ".look-ring-seat": "The ring of a free place, as large as a face.",
  ".look-round-link": "The logo.",
  ".look-scale-corners": "The corners of the scale, drawn on /design.",
  ".look-scale-spaces": "The spaces of the scale, drawn on /design.",
  ".look-surfaces": "The surfaces, drawn on /design.",
} as const satisfies Record<string, string>

// Pages that e2e/family.spec.ts does not open, each with the reason. Every other page.tsx has
// an address in scripts/db/preview.ts.
export const NOT_OPENED = {
  "app/practice-refund/[reference]/page.tsx":
    "It is there only while a refund is on its way, which no sample has. e2e/refunds.spec.ts measures it as it goes by.",
} as const satisfies Record<string, string>

// Names that hold a measure of the frame and are no step of a control, a text or a corner,
// each with what it is as high as. Any other name for a number has to be in look-scale.css.
export const MEASURES = {
  "--look-phone-bar":
    "The bar over a page below 1280px, which others stand under.",
  "--look-place":
    "The slim bar that says where you are, which others stand under.",
  "--look-bar":
    "The bar with the logo, on the landing page and before sign-in.",
  "--look-window-foot":
    "The strip of open screens at the foot of the window, which others stand over.",
  "--look-gap": "The edge of the ground around the page beside the sidebar.",
} as const satisfies Record<string, string>

export const isUnder = (file: string, place: string) =>
  file === place || file.startsWith(`${place}/`)

export const isLeftOut = (file: string) =>
  Object.keys(DIFFERS).some((place) => isUnder(file, place))
