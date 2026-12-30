import { readdirSync, readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  DIFFERS,
  DRAWS,
  isLeftOut,
  isUnder,
  MEASURES,
} from "@/e2e/support/family-lists"
import { scale } from "@/e2e/support/scale"

// What is written: the screens and stylesheets of Academy take every height, size, corner
// and colour from the names of app/look-scale.css, and draw every state with its ring. What
// is drawn is measured in e2e/family.spec.ts. What to do when this fails stands in
// docs/UI_CONTEXT/_.md, "The one family".

const filesIn = (folder: string, end: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(end) && !file.includes(".test."))
    .map((file) => `${folder}/${file}`)

const code = [...filesIn("app", ".tsx"), ...filesIn("components", ".tsx")]

const sheets = filesIn("app", ".css")

const noComments = (text: string) =>
  text
    .replaceAll(/\/\*[\s\S]*?\*\//g, (each) => each.replaceAll(/[^\n]/g, ""))
    .replaceAll(/^\s*\/\/.*$/gm, "")

const NUMBER = String.raw`(?:\d*\.?\d+(?:rem|px|em)|[1-9]\d*(?:\.\d+)?)`

const COLOURS =
  "primary|primary-foreground|foreground|muted|muted-foreground|secondary|secondary-foreground|accent|destructive|background|card|popover|border|input|ring|white|black|(?:gray|stone|zinc|neutral|slate|red|orange|amber|yellow|green|blue)-\\d+"

// A utility class that stands for a size or a colour, after any `md:` or `hover:`.
const UTILITIES = [
  {
    is: "height",
    as: String.raw`(?:min-h|max-h|h)-(?:[1-9][\d.]*|0?\.\d+|px|\[[^\]]*\d[^\]]*\])`,
  },
  { is: "size", as: String.raw`size-(?:[1-9][\d.]*|\[[^\]]*\d[^\]]*\])` },
  {
    is: "text size",
    as: String.raw`text-(?:xs|sm|base|lg|\d?xl|\[[^\]]*\d[^\]]*\])(?:\/\S+)?`,
  },
  {
    is: "corner",
    as: String.raw`rounded(?:-[tblrse]{1,2})?(?:-(?:xs|sm|md|lg|\d?xl|\[[^\]]+\]))?`,
  },
  {
    is: "colour",
    as: String.raw`(?:text|bg|border|fill|stroke|ring|outline|decoration)-(?:${COLOURS}|\[#[^\]]+\])(?:\/\d+)?`,
  },
].map(({ is, as }) => ({
  is,
  // As a whole class: `min-h-0`, `rounded-full` and `h-full` are none of these.
  as: new RegExp(String.raw`(?<=^|[\s:])!?${as}!?(?=$|\s)`, "g"),
}))

// The words and signs of a state, which only the ring may bring (lib/states.ts).
const OLD_STATES =
  /\b(?:status-chip|result-chip|state-badge)\b|\b(?:StateBadge|StateChip|PhaseChip|LookMark|LookRing|MinutesRing|phaseStateNames|reviewDecisionNames|projectStateNames|markStatusNames|minutesStateNames|stateLabel)\b/g

function wrongInCode(text: string) {
  const plain = noComments(text)
  const wrong: string[] = []

  for (const [, one, other] of plain.matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
    for (const { is, as } of UTILITIES) {
      for (const [found] of (one ?? other ?? "").matchAll(as)) {
        wrong.push(`the ${is} "${found.trim()}" is no name of the scale`)
      }
    }
  }

  for (const [found] of plain.matchAll(
    new RegExp(
      String.raw`\b(?:height|minHeight|maxHeight|fontSize|borderRadius):\s*["'\x60]?${NUMBER}`,
      "g"
    )
  )) {
    wrong.push(`"${found}" is a number`)
  }

  for (const [found] of plain.matchAll(OLD_STATES)) {
    wrong.push(`"${found}" draws a state without its ring`)
  }

  for (const [found] of plain.matchAll(/\bnote-panel\b/g)) {
    if (!plain.includes("export function LookMessage")) {
      wrong.push(`"${found}" is a message, which is LookMessage`)
    }
  }

  if (
    /\bwordOf\(/.test(plain) &&
    !/<(?:RingSign|StateRing|LookState|PhaseStateLine)\b|\bring\b/.test(plain)
  ) {
    wrong.push("a state has its word and no ring")
  }

  return wrong
}

const SIZED =
  /^(?:height|min-height|max-height|font-size|font|border(?:-[a-z]+)*-radius)$/

// Every declaration of a sheet, with the selector it stands under.
function declarationsOf(sheet: string) {
  const all: { selector: string; name: string; value: string }[] = []
  const open: string[] = []
  let text = ""

  for (const sign of noComments(sheet)) {
    if (sign === "{") {
      open.push(text.trim().replaceAll(/\s+/g, " "))
      text = ""
    } else if (sign === "}" || sign === ";") {
      const [, name, value] =
        /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(text.trim()) ?? []

      if (name && value) {
        all.push({ selector: open.join(" "), name, value })
      }

      if (sign === "}") {
        open.pop()
      }

      text = ""
    } else {
      text += sign
    }
  }

  return all
}

const LENGTH = /(?<![\w.-])\d*\.?\d+(?:rem|px|em|vh|svh|dvh)\b/

const usedIn = (value: string) =>
  [...value.matchAll(/var\((--[\w-]+)/g)].map(([, used]) => used!)

// A size that was first given to a name of its own, also over a second name.
function numberBehind(
  name: string,
  given: ReadonlyMap<string, readonly string[]>,
  seen: readonly string[] = []
): string | undefined {
  if (scale.all.includes(name) || name in MEASURES || seen.includes(name)) {
    return
  }

  for (const value of given.get(name) ?? []) {
    const found = LENGTH.test(value)
      ? value
      : usedIn(value)
          .map((used) => numberBehind(used, given, [...seen, name]))
          .find((each) => each !== undefined)

    if (found !== undefined) {
      return found
    }
  }
}

function wrongInSheet(sheet: string) {
  const wrong: string[] = []
  const all = declarationsOf(sheet)
  const given = namesOf([...allDeclarations, ...all])

  for (const { selector, name, value } of all) {
    const isDrawn = Object.keys(DRAWS).some((start) => selector.includes(start))

    // The window is no step, and what is read out only is one pixel.
    const plain = value.replaceAll(/\b100[sd]?vh\b/g, "")

    if (SIZED.test(name) && !isDrawn && plain !== "1px" && LENGTH.test(plain)) {
      wrong.push(
        `${selector}: ${name} is ${value}, which is no name of the scale`
      )
    }

    if (scale.all.includes(name) && LENGTH.test(value)) {
      wrong.push(`${selector}: ${name} is given ${value} outside the scale`)
    }

    if (SIZED.test(name) && !isDrawn) {
      for (const used of usedIn(value)) {
        const number = numberBehind(used, given)

        if (number !== undefined) {
          wrong.push(
            `${selector}: ${name} takes ${used}, which is ${number} and no name of the scale`
          )
        }
      }
    }

    if (
      !name.startsWith("mask") &&
      /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i.test(value)
    ) {
      wrong.push(`${selector}: ${name} is a colour of its own, ${value}`)
    }

    for (const [, used] of value.matchAll(
      /var\((--look-(?:control|corner|text|icon|ink|tone|side|space|press|row)-[\w-]+)/g
    )) {
      if (!known.has(used!)) {
        wrong.push(`${selector}: ${name} takes ${used}, which nobody named`)
      }
    }
  }

  return wrong
}

// What each name is given, wherever it is.
function namesOf(all: readonly { name: string; value: string }[]) {
  const given = new Map<string, string[]>()

  for (const { name, value } of all) {
    if (name.startsWith("--")) {
      given.set(name, [...(given.get(name) ?? []), value])
    }
  }

  return given
}

// What a sheet gives to the app. A scene of the landing page (DIFFERS) keeps the names it gives
// under a class of its own, such as `.phases`: the same name in the app is another one. What
// it gives to the whole page, or to a part others take over (`.look-…`), counts.
const givenByA = (file: string, sheet: string) =>
  declarationsOf(sheet).filter(
    ({ selector }) =>
      !Object.keys(DIFFERS).some((place) => isUnder(file, place)) ||
      /:root|\.dark\b|\.look\b/.test(selector)
  )

const allDeclarations = sheets.flatMap((file) =>
  givenByA(file, readFileSync(file, "utf8"))
)

const known = new Set([
  ...scale.all,
  // Names that are given somewhere else, and are no step.
  ...sheets.flatMap((sheet) =>
    [...readFileSync(sheet, "utf8").matchAll(/^\s*(--look-[\w-]+):/gm)].map(
      ([, name]) => name!
    )
  ),
])

describe("the code of the screens", () => {
  it.each(code.filter((file) => !isLeftOut(file)))(
    "%s takes its sizes, corners, colours and states from the family",
    (file) => {
      expect(wrongInCode(readFileSync(file, "utf8"))).toEqual([])
    }
  )

  it("fails for a button of another height, a chip with a corner of its own and a bare state", () => {
    expect(
      wrongInCode('<Button className="h-9 md:h-[2.1rem]">Save</Button>')
    ).toEqual([
      'the height "h-9" is no name of the scale',
      'the height "h-[2.1rem]" is no name of the scale',
    ])

    expect(
      wrongInCode('<LookChip className="rounded-md text-xs">P1</LookChip>')
    ).toEqual([
      'the text size "text-xs" is no name of the scale',
      'the corner "rounded-md" is no name of the scale',
    ])

    expect(
      wrongInCode('<i className="size-5 text-primary/80" />')
    ).toHaveLength(2)
    // Said louder it is no other size.
    expect(
      wrongInCode('<i className="h-9! rounded-md! !text-xs sm:size-5!" />')
    ).toHaveLength(4)
    expect(wrongInCode("<i style={{ height: 30 }} />")).toHaveLength(1)
    expect(wrongInCode('<b className="status-chip">Open</b>')).toHaveLength(1)
    expect(wrongInCode('<b>{wordOf("phase", state)}</b>')).toHaveLength(1)
    expect(
      wrongInCode("<Line>{reviewDecisionNames.approved}</Line>")
    ).toHaveLength(1)
    expect(wrongInCode('<p className="note-panel">Paid</p>')).toHaveLength(1)
  })

  it("lets the width of a column and the layout alone", () => {
    expect(
      wrongInCode(
        '<div className="flex h-full min-h-0 w-40 gap-3 rounded-full p-4" />'
      )
    ).toEqual([])
  })
})

describe("the stylesheets", () => {
  it.each(
    sheets.filter((file) => !isLeftOut(file) && file !== "app/globals.css")
  )("%s writes no size, corner or colour of its own", (file) => {
    expect(wrongInSheet(readFileSync(file, "utf8"))).toEqual([])
  })

  it("fails for a height, a corner and a colour of its own, and for a name nobody gave", () => {
    expect(
      wrongInSheet(`
        .look-chip { border-radius: 0.3rem; color: #ff0; }
        .look-bar { height: calc(var(--look-control-normal) + 3px); }
        .look-tab { height: var(--look-control-middle); width: 12rem; }
      `)
    ).toHaveLength(4)
  })

  it("fails for a number that was first given to a name", () => {
    expect(
      wrongInSheet(`
        .look-bar { --my-height: 2.1rem; height: var(--my-height); }
        .look-tab { --my-line: var(--my-height); min-height: calc(var(--my-line) * 2); }
      `)
    ).toEqual([
      ".look-bar: height takes --my-height, which is 2.1rem and no name of the scale",
      ".look-tab: min-height takes --my-line, which is 2.1rem and no name of the scale",
    ])

    expect(
      wrongInSheet(
        ".look-bar { --my-height: var(--look-control-small); height: var(--my-height); }"
      )
    ).toEqual([])

    expect(wrongInSheet(".look-bar { --look-control-small: 2.1rem; }")).toEqual(
      [".look-bar: --look-control-small is given 2.1rem outside the scale"]
    )
  })
})

describe("the names a sheet gives", () => {
  const names = (file: string, sheet: string) =>
    givenByA(file, sheet).map(({ name }) => name)

  const sheet = `
    @media (min-width: 40rem) { .phases { --step: 60svh; } }
    @media (min-width: 40rem) { :root { --everywhere: 3rem; } }
    .look-panel { --shared: 2rem; }
  `

  it("stay in the scene of the landing page that gives them to itself", () => {
    expect(names("app/showpiece.css", sheet)).toEqual([
      "--everywhere",
      "--shared",
    ])
  })

  it("all count in a sheet of the app", () => {
    expect(names("app/look-lists.css", sheet)).toEqual([
      "--step",
      "--everywhere",
      "--shared",
    ])
  })
})

describe("the lists of what is left out", () => {
  it("name only what is there", () => {
    const all = [...code, ...sheets]

    expect(
      Object.keys(DIFFERS).filter(
        (place) => !all.some((file) => isUnder(file, place))
      )
    ).toEqual([])

    const given = namesOf(allDeclarations)

    expect(Object.keys(MEASURES).filter((name) => !given.has(name))).toEqual([])
  })

  it("do not name what this family was made for", () => {
    for (const file of [
      "app/design/page.tsx",
      "app/demo/page.tsx",
      "app/demo/phases/[workbook]/page.tsx",
      "app/(app)/projects/[projectId]/page.tsx",
      "app/(app)/projects/[projectId]/phases/[workbook]/page.tsx",
      "components/look/shell.tsx",
      "components/look/phase-tree.tsx",
      "components/app-frame.tsx",
    ]) {
      expect(code).toContain(file)
      expect(isLeftOut(file)).toBe(false)
    }
  })
})
