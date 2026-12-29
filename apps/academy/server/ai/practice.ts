import { z } from "zod"

import type { AiProvider } from "./provider"
import { readAnswer } from "./read-answer"

// What starts a line, and the table its row is for.
const starts = [
  ["Task:", "tasks"],
  ["Decision:", "decisions"],
  ["Open point:", "parked"],
] as const

function suggestionOf(typed: string) {
  const line = typed.trim()
  const found = starts.find(([word]) => line.startsWith(word))
  const text = found ? line.slice(found[0].length).trim() : ""

  return found && text !== ""
    ? [
        {
          table: found[1],
          row: null,
          text,
          reason: null,
          record: null,
          person: null,
          date: null,
          priority: null,
          quote: line,
        },
      ]
    : []
}

// Where the text of a check of a screen starts and lists its warnings
// (server/screen-ai/material.ts). Nothing a student typed can hold these marks.
const SCREEN = "<screen>"

const WARNINGS = /<warnings>\n([\s\S]*)\n<\/warnings>/

const adviceFor = (line: string) => {
  const key = /^\[(.+?)\] /.exec(line)?.[1]

  return key === undefined
    ? []
    : [{ key, advice: `Practice advice: look at ${key} again.` }]
}

const checkOf = (text: string) => ({
  advice: (WARNINGS.exec(text)?.[1] ?? "").split("\n").flatMap(adviceFor),
  notes: [],
  suggestions: [],
})

// Approved work as it is sent for a draft (approved-work/material.ts).
const approvedWork = z.object({
  parts: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      rows: z.array(
        z.object({
          key: z.string(),
          says: z.array(z.tuple([z.string(), z.string()])),
        })
      ),
    })
  ),
})

function approvedWorkIn(text: string) {
  try {
    return approvedWork.safeParse(JSON.parse(text)).data
  } catch {
    return undefined
  }
}

// A section for each of the first two parts with rows, which says the first thing its
// first row does.
const draftOf = ({ parts }: z.output<typeof approvedWork>) =>
  parts
    .flatMap(({ code, title, rows: [row] }) => {
      const [first] = row?.says ?? []

      return row && first
        ? [
            {
              heading: `Practice: ${title}`,
              paragraphs: [{ text: first.join(": "), sources: [row.key] }],
              parts: [code],
            },
          ]
        : []
    })
    .slice(0, 2)

// Stands in for the AI where no key is set and NODE_ENV is not production (ai-mode.ts).
// Each line that starts with one of the words above becomes one suggestion, in the shape
// the minutes ask for (server/minutes/suggestion-schema.ts), approved work becomes two
// sections, and each warning of a screen gets advice with its key. A helper with a shape of
// its own adds what it needs here.
export const practiceHelper: AiProvider = {
  model: "practice",
  async ask({ text, schema }) {
    const work = approvedWorkIn(text)

    const said = work
      ? { sections: draftOf(work) }
      : text.startsWith(SCREEN)
        ? checkOf(text)
        : { suggestions: text.split(/\r?\n/).flatMap(suggestionOf) }

    return {
      // So a wrong shape is refused here as it is from the AI.
      answer: readAnswer(schema, JSON.stringify(said)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}
