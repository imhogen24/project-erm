// Draws the sample pictures the seed's Workbook 5 records hold, each as an
// Excalidraw scene (so Edit opens it as drawn) and the PNG the page shows,
// into public/seed-files. The seed shares one file of each picture across
// every project (scripts/db/seed-data/records.ts).
//
// Run it again after changing a picture: `bun scripts/db/seed-drawings.ts`.
// It needs ImageMagick (`magick`) to turn each picture into a PNG.
import { execFileSync } from "node:child_process"
import { renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"

type Point = [number, number]

// Where a box or an ellipse sits, and what it says.
type Frame = {
  x: number
  y: number
  w: number
  h: number
  label?: string
  dashed?: boolean
  fill?: string
}

type Mark =
  | ({ kind: "box" } & Frame)
  | ({ kind: "ellipse" } & Frame)
  | { kind: "arrow"; points: Point[]; dashed?: boolean }
  | { kind: "line"; points: Point[]; dashed?: boolean }
  | { kind: "text"; x: number; y: number; text: string; size?: number }

// The ink and the grey of dashed outlines, the label size, the white
// margin around a picture and how many PNG pixels a scene unit takes.
const look = {
  ink: "#1e1e1e",
  grey: "#6b6b6b",
  fontSize: 20,
  padding: 16,
  scale: 2,
}

const { ink, grey, fontSize, padding, scale } = look

const box = (
  x: number,
  y: number,
  w: number,
  h: number,
  label?: string,
  extra: { dashed?: boolean; fill?: string } = {}
): Mark => ({ kind: "box", x, y, w, h, label, ...extra })

const ellipse = (
  x: number,
  y: number,
  w: number,
  h: number,
  label?: string,
  extra: { fill?: string } = {}
): Mark => ({ kind: "ellipse", x, y, w, h, label, ...extra })

const arrow = (...points: Point[]): Mark => ({ kind: "arrow", points })

const line = (...points: Point[]): Mark => ({ kind: "line", points })

const dashedLine = (...points: Point[]): Mark => ({
  kind: "line",
  points,
  dashed: true,
})

const text = (x: number, y: number, words: string, size = fontSize): Mark => ({
  kind: "text",
  x,
  y,
  text: words,
  size,
})

const title = (words: string): Mark => text(40, 30, words, 26)

// About how wide a line of text is, in the scene's units.
const widthOf = (words: string, size: number) => words.length * size * 0.55

// The marks as Excalidraw elements, in the form the canvas writes them.
function sceneOf(marks: Mark[]) {
  let serial = 0

  const base = () => {
    serial += 1

    return {
      angle: 0,
      strokeColor: ink,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: 1000 + serial,
      version: 1,
      versionNonce: serial,
      isDeleted: false,
      boundElements: null,
      updated: 1,
      link: null,
      locked: false,
      id: `seed-${serial}`,
    }
  }

  const textElement = (
    x: number,
    y: number,
    words: string,
    size: number,
    align: "left" | "center"
  ) => {
    const width = widthOf(words, size)

    return {
      ...base(),
      type: "text",
      x: align === "center" ? x - width / 2 : x,
      y,
      width,
      height: size * 1.25,
      text: words,
      originalText: words,
      fontSize: size,
      fontFamily: 2,
      textAlign: align,
      verticalAlign: "top",
      containerId: null,
      lineHeight: 1.25,
      autoResize: true,
    }
  }

  return marks.flatMap((mark) => {
    if (mark.kind === "text") {
      return [
        textElement(mark.x, mark.y, mark.text, mark.size ?? fontSize, "left"),
      ]
    }

    if (mark.kind === "arrow" || mark.kind === "line") {
      const [first] = mark.points
      const xs = mark.points.map(([x]) => x)
      const ys = mark.points.map(([, y]) => y)

      return [
        {
          ...base(),
          type: mark.kind,
          strokeStyle: mark.dashed ? "dashed" : "solid",
          x: first![0],
          y: first![1],
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys),
          points: mark.points.map(([x, y]) => [x - first![0], y - first![1]]),
          lastCommittedPoint: null,
          startBinding: null,
          endBinding: null,
          startArrowhead: null,
          endArrowhead: mark.kind === "arrow" ? "arrow" : null,
          elbowed: false,
        },
      ]
    }

    if (mark.kind !== "box" && mark.kind !== "ellipse") {
      return []
    }

    return [
      {
        ...base(),
        type: mark.kind === "box" ? "rectangle" : "ellipse",
        strokeStyle: mark.dashed ? "dashed" : "solid",
        backgroundColor: mark.fill ?? "transparent",
        x: mark.x,
        y: mark.y,
        width: mark.w,
        height: mark.h,
      },
      ...(mark.label
        ? [
            textElement(
              mark.x + mark.w / 2,
              mark.y + mark.h / 2 - (fontSize * 1.25) / 2,
              mark.label,
              fontSize,
              "center"
            ),
          ]
        : []),
    ]
  })
}

// The same marks as an SVG, as Excalidraw exports them: on white, with
// `padding` around them.
function svgOf(marks: Mark[]) {
  const bounds = marks.flatMap((mark): Point[] => {
    if (mark.kind === "text") {
      const size = mark.size ?? fontSize

      return [
        [mark.x, mark.y],
        [mark.x + widthOf(mark.text, size), mark.y + size * 1.25],
      ]
    }

    if (mark.kind === "arrow" || mark.kind === "line") {
      return mark.points
    }

    return [
      [mark.x, mark.y],
      [mark.x + mark.w, mark.y + mark.h],
    ]
  })

  const left = Math.min(...bounds.map(([x]) => x)) - padding
  const top = Math.min(...bounds.map(([, y]) => y)) - padding
  const width = Math.max(...bounds.map(([x]) => x)) + padding - left
  const height = Math.max(...bounds.map(([, y]) => y)) + padding - top

  const escape = (words: string) =>
    words.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

  const font = `font-family="Liberation Sans, Helvetica, Arial, sans-serif"`

  const parts = marks.map((mark) => {
    if (mark.kind === "text") {
      const size = mark.size ?? fontSize

      return `<text x="${mark.x}" y="${mark.y + size}" ${font} font-size="${size}" fill="${ink}">${escape(mark.text)}</text>`
    }

    const dash =
      "dashed" in mark && mark.dashed ? ` stroke-dasharray="8 6"` : ""

    if (mark.kind === "arrow" || mark.kind === "line") {
      const points = mark.points.map(([x, y]) => `${x},${y}`).join(" ")

      const head =
        mark.kind === "arrow"
          ? (() => {
              const [tipX, tipY] = mark.points.at(-1)!
              const [fromX, fromY] = mark.points.at(-2)!
              const angle = Math.atan2(tipY - fromY, tipX - fromX)

              const wing = (turn: number) =>
                `${tipX - 14 * Math.cos(angle + turn)},${tipY - 14 * Math.sin(angle + turn)}`

              return `<polyline points="${wing(0.45)} ${tipX},${tipY} ${wing(-0.45)}" fill="none" stroke="${ink}" stroke-width="2"/>`
            })()
          : ""

      return `<polyline points="${points}" fill="none" stroke="${mark.dashed ? grey : ink}" stroke-width="2"${dash}/>${head}`
    }

    const fill = mark.fill ?? "none"

    const outline =
      mark.kind === "box"
        ? `<rect x="${mark.x}" y="${mark.y}" width="${mark.w}" height="${mark.h}" fill="${fill}" stroke="${mark.dashed ? grey : ink}" stroke-width="2"${dash}/>`
        : `<ellipse cx="${mark.x + mark.w / 2}" cy="${mark.y + mark.h / 2}" rx="${mark.w / 2}" ry="${mark.h / 2}" fill="${fill}" stroke="${ink}" stroke-width="2"/>`

    const label = mark.label
      ? `<text x="${mark.x + mark.w / 2}" y="${mark.y + mark.h / 2 + fontSize * 0.35}" ${font} font-size="${fontSize}" text-anchor="middle" fill="${ink}">${escape(mark.label)}</text>`
      : ""

    return outline + label
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#ffffff"/>${parts.join("")}</svg>`
}

// The fills Excalidraw offers that the pictures use.
const { yellow, blue, green } = {
  yellow: "#ffec99",
  blue: "#a5d8ff",
  green: "#b2f2bb",
}

// A part drawn as a row of boxes joined by arrows, from left to right.
function chain(y: number, labels: string[], width = 190, gap = 60): Mark[] {
  return labels.flatMap((label, index) => {
    const x = 40 + index * (width + gap)

    return [
      box(x, y, width, 70, label),
      ...(index < labels.length - 1
        ? [arrow([x + width + 4, y + 35], [x + width + gap - 4, y + 35])]
        : []),
    ]
  })
}

// P3b.3: the slicer's function structure, the main flow left to right and
// the power branch under it.
const functionStructure: Mark[] = [
  title("Meat slicer — function structure"),
  box(20, 90, 1290, 330, undefined, { dashed: true }),
  text(30, 100, "System boundary", 16),
  text(-150, 155, "Fresh meat", 18),
  arrow([-150, 185], [36, 185]),
  ...chain(150, [
    "Position Meat",
    "Set Thickness",
    "Feed Meat",
    "Slice Meat",
    "Collect Slices",
  ]),
  arrow([1274, 185], [1440, 185]),
  text(1340, 155, "Slices", 18),
  box(530, 310, 210, 70, "Switch Power"),
  arrow([744, 345], [826, 345]),
  box(830, 310, 210, 70, "Convert Energy"),
  arrow([895, 306], [835, 224]),
  text(-150, 330, "Electricity", 18),
  arrow([-150, 360], [526, 345]),
]

// P4.1a: the five ways to set the slice thickness, each its own sketch.
const sliceThicknessOptions = {
  a: [
    title("Slice thickness A — gauge plate on a lead screw"),
    box(40, 90, 40, 220, "", { fill: blue }),
    text(20, 320, "Gauge plate", 18),
    line([80, 200], [300, 200]),
    ellipse(300, 170, 60, 60, "", { fill: yellow }),
    text(290, 240, "Knob", 18),
    ellipse(460, 100, 200, 200, "Blade"),
    arrow([120, 160], [200, 160]),
    text(110, 125, "0–20 mm", 18),
  ],
  b: [
    title("Slice thickness B — lever with notches"),
    line([60, 300], [380, 120]),
    ellipse(50, 290, 24, 24, "", { fill: yellow }),
    ...[0, 1, 2, 3, 4].map((step) =>
      box(420, 110 + step * 40, 30, 20, "", { fill: blue })
    ),
    text(470, 110, "Notches every 4 mm", 18),
    text(90, 320, "Pivot", 18),
    text(300, 90, "Lever", 18),
  ],
  c: [
    title("Slice thickness C — rotary dial"),
    ellipse(120, 90, 220, 220, "", { fill: yellow }),
    line([230, 200], [300, 130]),
    text(220, 75, "0", 18),
    text(350, 190, "10", 18),
    text(215, 320, "20", 18),
    arrow([360, 260], [470, 260]),
    box(470, 170, 50, 180, "", { fill: blue }),
    text(530, 245, "Guide moves", 18),
  ],
  d: [
    title("Slice thickness D — preset stop pins"),
    box(40, 200, 560, 30, "", { fill: blue }),
    ...[0, 1, 2, 3, 4, 5].map((pin) =>
      ellipse(70 + pin * 90, 150, 40, 40, `${pin * 4}`)
    ),
    text(40, 250, "Pin set into the hole for the thickness wanted", 18),
  ],
  e: [
    title("Slice thickness E — rack and pinion"),
    box(40, 200, 520, 40, "", { fill: blue }),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((tooth) =>
      line([60 + tooth * 50, 200], [80 + tooth * 50, 180])
    ),
    ellipse(240, 80, 100, 100, "", { fill: yellow }),
    text(360, 110, "Pinion on a handwheel", 18),
    text(40, 255, "Rack on the gauge plate", 18),
  ],
} satisfies Record<string, Mark[]>

// P4.1b: the three ways to hold the meat.
const holdingOptions = {
  "spiked-carriage": [
    title("Hold meat — spiked carriage"),
    box(40, 120, 360, 60, "Carriage", { fill: blue }),
    ...[0, 1, 2, 3, 4, 5].map((spike) =>
      line([70 + spike * 55, 180], [85 + spike * 55, 220])
    ),
    box(40, 220, 360, 90, "Meat", { fill: yellow }),
    arrow([420, 260], [520, 260]),
    text(430, 225, "To blade", 18),
  ],
  "spring-clamp": [
    title("Hold meat — spring clamp"),
    box(40, 220, 400, 40, "Table", { fill: blue }),
    box(140, 140, 200, 80, "Meat", { fill: yellow }),
    line([390, 140], [405, 100], [420, 140], [435, 100], [450, 140]),
    box(120, 100, 260, 30, "Clamp jaw"),
    text(470, 110, "Spring keeps the jaw down", 18),
  ],
  "gravity-feed-tray": [
    title("Hold meat — gravity feed tray"),
    line([40, 120], [400, 300]),
    line([40, 160], [380, 330]),
    box(120, 130, 120, 70, "Meat", { fill: yellow }),
    arrow([300, 220], [380, 260]),
    ellipse(420, 240, 120, 120, "Blade"),
    text(40, 320, "Tray tilted 30°", 18),
  ],
} satisfies Record<string, Mark[]>

// P4.4a: Concept A's topology in principles, the four parts around the meat.
const topology: Mark[] = [
  title("Concept A — topology in principles"),
  ellipse(300, 200, 200, 110, "Meat", { fill: yellow }),
  box(40, 90, 220, 70, "Slice Thickness"),
  box(560, 90, 160, 70, "Switch"),
  box(40, 360, 260, 70, "Feed Blade to Meat"),
  box(560, 360, 160, 70, "Blade"),
  line([260, 125], [320, 215]),
  line([560, 125], [480, 215]),
  line([300, 395], [340, 300]),
  line([560, 395], [470, 300]),
  dashedLine([640, 160], [640, 360]),
  text(650, 250, "Powers", 18),
]

// P4.4b: the same topology as icons, with the key's letters.
const iconicTopology: Mark[] = [
  title("Concept A — iconic topology"),
  box(320, 210, 160, 90, "Meat", { fill: yellow }),
  ellipse(80, 90, 90, 90, "A", { fill: blue }),
  box(620, 90, 90, 90, "B", { fill: green }),
  ellipse(80, 330, 90, 90, "C", { fill: blue }),
  ellipse(600, 310, 130, 130, "D"),
  line([170, 135], [320, 230]),
  line([620, 135], [480, 230]),
  line([170, 375], [320, 285]),
  line([600, 375], [480, 285]),
  text(
    80,
    460,
    "A = Slice Thickness · B = Switch · C = Feed Blade to Meat · D = Blade",
    18
  ),
]

// An organ structure: the slicer's three organs as dashed groups.
function organStructure(
  heading: string,
  parts: {
    // The feeding organ's two parts: what holds the meat and what sets the
    // thickness.
    holder: string
    setter: string
    blade: string
    start: string
    motorBelow: boolean
    belt: boolean
  }
) {
  const motorY = parts.motorBelow ? 380 : 240

  return [
    title(heading),
    box(40, 90, 330, 250, undefined, { dashed: true }),
    text(55, 100, "Feeding organ", 18),
    box(70, 140, 270, 70, parts.holder),
    box(70, 240, 270, 70, parts.setter, { fill: yellow }),
    box(430, 90, 330, parts.motorBelow ? 400 : 250, undefined, {
      dashed: true,
    }),
    text(445, 100, "Drive organ", 18),
    box(460, 140, 270, 70, parts.blade),
    box(460, motorY, 270, 70, "Electric Motor"),
    parts.belt
      ? dashedLine([595, motorY], [595, 210])
      : arrow([595, motorY - 4], [595, 214]),
    text(605, parts.motorBelow ? 300 : 215, parts.belt ? "Belt" : "Shaft", 16),
    box(790, motorY, 200, 70, parts.start, { fill: blue }),
    arrow([786, motorY + 35], [734, motorY + 35]),
    box(820, 140, 250, 70, "Slice Tray"),
    text(835, 100, "Collecting organ", 18),
    arrow([344, 175], [456, 175]),
    arrow([734, 175], [816, 175]),
  ] satisfies Mark[]
}

// A layout seen from above: the base, the motor, the blade and the
// carriage, placed for the variant.
function layout(
  heading: string,
  motor: { x: number; y: number },
  blade: { x: number; y: number; size: number },
  note: string
): Mark[] {
  return [
    title(heading),
    box(40, 90, 640, 360, "", { fill: "#f1f3f5" }),
    text(55, 100, "Base 640 × 360", 16),
    ellipse(blade.x, blade.y, blade.size, blade.size, "Blade"),
    box(motor.x, motor.y, 160, 90, "Motor", { fill: yellow }),
    box(80, 340, 240, 70, "Carriage", { fill: blue }),
    arrow(
      [200, 336],
      [blade.x + blade.size / 2 - 20, blade.y + blade.size - 10]
    ),
    text(40, 470, note, 18),
  ]
}

// A constructional group: its parts in a frame, with sizes where the layout
// is definitive.
function group(
  heading: string,
  parts: [string, number][],
  stage: "concept" | "preliminary" | "definitive"
): Mark[] {
  const width = 220

  return [
    title(heading),
    box(30, 80, parts.length * (width + 30) + 30, 200, undefined, {
      dashed: stage !== "definitive",
    }),
    ...parts.flatMap(([part, size], index) => {
      const x = 60 + index * (width + 30)

      return [
        box(x, 130, width, 90, part, {
          fill: stage === "concept" ? undefined : index % 2 ? blue : yellow,
        }),
        // Sizes: worked out on a definitive layout, roughly on a
        // preliminary one, none yet on a concept.
        ...(stage === "concept"
          ? []
          : [
              line([x, 250], [x + width, 250]),
              line([x, 240], [x, 260]),
              line([x + width, 240], [x + width, 260]),
              text(
                x + width / 2 - 34,
                260,
                `${stage === "preliminary" ? "≈ " : ""}${size} mm`,
                16
              ),
            ]),
      ]
    }),
  ]
}

const groupParts = {
  "Meat Holding Assembly": [
    ["Carriage", 300],
    ["Spikes", 40],
    ["Guide Rail", 450],
  ],
  "Slice Thickness Adjustment Assembly": [
    ["Gauge Plate", 220],
    ["Lead Screw", 160],
    ["Knob", 50],
  ],
  "Safety Assembly": [
    ["Blade Guard", 320],
    ["Hand Guard", 180],
    ["Stop Switch", 40],
  ],
  "Frame Assembly": [
    ["Base Frame", 640],
    ["Worktable", 600],
    ["Feet", 80],
  ],
} satisfies Record<string, [string, number][]>

const slug = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

// Every picture, by the name of its files in public/seed-files.
const pictures = {
  "p3b3-function-structure": functionStructure,
  ...Object.fromEntries(
    Object.entries(sliceThicknessOptions).map(([letter, marks]) => [
      `p4-1a-slice-thickness-${letter}`,
      marks,
    ])
  ),
  ...Object.fromEntries(
    Object.entries(holdingOptions).map(([name, marks]) => [
      `p4-1b-${name}`,
      marks,
    ])
  ),
  "p4-4a-topology": topology,
  "p4-4b-iconic-topology": iconicTopology,
  "p4-5a-organ-structure": organStructure("Organ structure — three organs", {
    holder: "Spiked Carriage",
    setter: "Lead Screw Guide",
    blade: "Guarded Blade",
    start: "Start Switch",
    motorBelow: false,
    belt: false,
  }),
  "p4-5b-variant-1": organStructure(
    "Synthesis 1 — spacer block and toggle switch",
    {
      holder: "Meat Guide",
      setter: "Wooden Spacer Block",
      blade: "Smooth Blade",
      start: "Toggle Switch",
      motorBelow: false,
      belt: false,
    }
  ),
  "p4-5b-variant-2": organStructure(
    "Synthesis 2 — threaded knob and push-button",
    {
      holder: "Meat Guide",
      setter: "Threaded Knob",
      blade: "Serrated Blade",
      start: "Push-Button",
      motorBelow: true,
      belt: false,
    }
  ),
  "p4-5b-variant-3": organStructure("Synthesis 3 — lever and spiked carriage", {
    holder: "Spiked Carriage",
    setter: "Thickness Lever",
    blade: "Rotating Blade",
    start: "Rocker Switch",
    motorBelow: true,
    belt: true,
  }),
  "p5a3-layout-v1": layout(
    "V1 — horizontal bench-top layout",
    { x: 480, y: 120 },
    { x: 340, y: 160, size: 140 },
    "Motor beside the blade, all on the bench top"
  ),
  "p5a3-layout-v2": layout(
    "V2 — side-mounted motor layout",
    { x: 500, y: 330 },
    { x: 360, y: 120, size: 150 },
    "Motor on the side wall, driving the blade by belt"
  ),
  "p5a3-layout-v3": layout(
    "V3 — direct-drive vertical layout",
    { x: 380, y: 260 },
    { x: 400, y: 110, size: 130 },
    "Motor under the blade on one shaft"
  ),
  "p5a3-layout-v4": layout(
    "V4 — worm-gear bench layout",
    { x: 470, y: 250 },
    { x: 300, y: 130, size: 140 },
    "Worm gear between motor and blade slows the cut"
  ),
  // P5a.4 draws only the first three groups; the frame comes in at P5a.5.
  ...Object.fromEntries(
    Object.entries(groupParts)
      .filter(([name]) => name !== "Frame Assembly")
      .map(([name, parts]) => [
        `p5a4-${slug(name)}`,
        group(`${name} — concept`, parts, "concept"),
      ])
  ),
  ...Object.fromEntries(
    Object.entries(groupParts).map(([name, parts]) => [
      `p5a5-${slug(name)}`,
      group(`${name} — preliminary layout`, parts, "preliminary"),
    ])
  ),
  ...Object.fromEntries(
    Object.entries(groupParts).map(([name, parts]) => [
      `p5b1-${slug(name)}`,
      group(`${name} — definitive layout`, parts, "definitive"),
    ])
  ),
  "p5b2-base-frame": group(
    "Base Frame MS-FR-001",
    [
      ["Long rail", 640],
      ["Cross rail", 360],
      ["Leg", 120],
    ],
    "definitive"
  ),
  "p5b2-worktable": group(
    "Worktable MS-WT-001",
    [
      ["Top plate", 600],
      ["Edge lip", 600],
      ["Fixing tab", 40],
    ],
    "definitive"
  ),
  "p5b2-guide-rails": group(
    "Guide Rails MS-GR-001",
    [
      ["Rail", 450],
      ["Carriage block", 80],
      ["End stop", 30],
    ],
    "definitive"
  ),
} satisfies Record<string, Mark[]>

{
  const folder = path.join(process.cwd(), "public", "seed-files")

  for (const [name, marks] of Object.entries(pictures)) {
    const scene = {
      type: "excalidraw",
      version: 2,
      source: "https://excalidraw.com",
      elements: sceneOf(marks),
      appState: {
        gridSize: 20,
        gridStep: 5,
        gridModeEnabled: false,
        viewBackgroundColor: "#ffffff",
      },
      files: {},
    }

    // The PNG is made first, beside the old one, and only once it is made
    // do the picture and its scene replace the old pair.
    const svg = path.join(folder, `${name}.svg`)
    const png = path.join(folder, `${name}.new.png`)

    writeFileSync(svg, svgOf(marks))

    try {
      execFileSync("magick", [svg, "-strip", png])
    } finally {
      rmSync(svg)
    }

    renameSync(png, path.join(folder, `${name}.png`))
    writeFileSync(path.join(folder, `${name}.json`), JSON.stringify(scene))

    console.log(name)
  }
}
