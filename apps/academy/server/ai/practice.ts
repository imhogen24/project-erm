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

// Stands in for the AI where no key is set and NODE_ENV is not production (ai-mode.ts).
// Each line that starts with one of the words above becomes one suggestion, in the shape
// the minutes ask for (server/minutes/suggestion-schema.ts). A helper with a shape of its
// own adds what it needs here.
export const practiceHelper: AiProvider = {
  model: "practice",
  async ask({ text, schema, practice }) {
    const raw = practice
      ? practice()
      : { suggestions: text.split(/\r?\n/).flatMap(suggestionOf) }

    return {
      // So a wrong shape is refused here as it is from the AI.
      answer: readAnswer(schema, JSON.stringify(raw)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}
