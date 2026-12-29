// The parts of what is sent for a check of a screen. The practice helper finds the warnings
// by their marks (server/ai/practice.ts).
const PARTS = [
  "screen",
  "context",
  "worked_results",
  "project_limits",
  "warnings",
] as const

export type SentPart = (typeof PARTS)[number]

const MARK = new RegExp(`<[<\\s/]*(${PARTS.join("|")})\\b[^<>]*>+`, "giu")

// What somebody typed without the marks between the parts, so it can start no part.
export const withoutMarks = (typed: string) => typed.replace(MARK, "$1")

// The same on one line, so it can add none.
export const onOneLine = (typed = "") =>
  withoutMarks(typed).replace(/\s+/g, " ").trim()

export const partOf = (name: SentPart, body: string) =>
  `<${name}>\n${body}\n</${name}>`
