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
// (lib/screen-ai/material.ts). Nothing a student typed can hold these marks.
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

// Stands in for the AI where no key is set and NODE_ENV is not production (ai-mode.ts).
// For minutes, each line starting with "Task:", "Decision:" or "Open point:" becomes one
// suggestion. For a screen check, each warning in <warnings> gets practice advice with its
// key, which then goes through the same checks as an AI answer.
export const practiceHelper: AiProvider = {
  model: "practice",
  async ask({ text, schema }) {
    const raw = text.startsWith(SCREEN)
      ? checkOf(text)
      : { suggestions: text.split(/\r?\n/).flatMap(suggestionOf) }

    return {
      // So a wrong shape is refused here as it is from the AI.
      answer: readAnswer(schema, JSON.stringify(raw)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}
