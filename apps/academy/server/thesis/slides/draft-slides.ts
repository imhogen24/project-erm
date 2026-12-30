import type { ActionContext } from "@imhogen/engine/context"

import { routes } from "@/lib/project-routes"
import {
  LONGEST_POINT,
  SLIDE_HEADING,
  slideMessages,
  slidesOf,
} from "@/lib/slides"
import { toolIdOf } from "@/lib/tool-id"
import { slidesRunning } from "@/server/ai/chapter-requests"
import { approvedWorkIn } from "@/server/ai/practice"
import type { AiProvider } from "@/server/ai/provider"
import {
  materialFor,
  type ChapterMaterial,
} from "@/server/thesis/draft/chapter-material"
import {
  draftFromWork,
  notAvailable,
  type DraftInput,
  type DraftKind,
} from "@/server/thesis/draft/draft-from-work"

import { checkedSlides, roomFor } from "./slides-checks"
import {
  SLIDES_INSTRUCTIONS,
  slidesSchema,
  type AiSlides,
} from "./slides-schema"

// A text that is too long ends after a whole word, so no number in it is another.
export function shortened(text: string, most: number): string {
  if (text.length <= most) {
    return text
  }

  const cut = text.slice(0, most)
  const end = cut.lastIndexOf(" ")

  return `${(end > 0 ? cut.slice(0, end) : cut.slice(0, most - 1)).trimEnd()}…`
}

// What the practice helper answers: a slide for each of the first two parts with rows,
// which says the first thing its first row does.
export function practiceSlides(text: string): AiSlides {
  const { parts } = approvedWorkIn(text) ?? { parts: [] }

  return {
    slides: parts
      .flatMap(({ code, title, rows: [row] }) => {
        const [first] = row?.says ?? []

        return row && first
          ? [
              {
                heading: shortened(`Practice: ${title}`, SLIDE_HEADING),
                points: [
                  {
                    text: shortened(first.join(": "), LONGEST_POINT),
                    sources: [row.key],
                  },
                ],
                part: code,
                say: { text: "", sources: [] },
              },
            ]
          : []
      })
      .slice(0, 2),
  }
}

const slidesDraft = (toolId: string): DraftKind<AiSlides, ChapterMaterial> => ({
  assertHas: (_database, { project }) => {
    const { workbook } = routes[project.serviceTrack].phases.at(-1)!

    return toolIdOf(workbook, "SLIDES") === toolId
      ? Promise.resolve()
      : Promise.reject(notAvailable())
  },
  read: (database, project) =>
    materialFor(database, project, {
      toolId,
      from: [],
      namesLimitations: true,
      headOf: (payload, isPrivate) => ({
        slides: slidesOf(payload)
          .map(({ heading }) => heading)
          .filter((heading) => heading !== "" && !isPrivate(heading)),
      }),
    }),
  instructions: SLIDES_INSTRUCTIONS,
  schema: slidesSchema,
  practice: ({ text }) => practiceSlides(text),
  running: slidesRunning,
  whyFull: (payload, earlier) =>
    roomFor(payload, earlier) === 0 ? slideMessages.full : undefined,
  checked: (answer, { material: { rowByKey, offered }, payload, earlier }) =>
    checkedSlides(answer, { rowByKey, offered, payload, earlier }),
})

// Asks the AI to draft slides for the defence from approved work. Nothing on the sheet
// changes: each slide waits until a student decides it.
export const draftSlides = (asked: {
  ctx: ActionContext
  input: DraftInput
  provider?: AiProvider
  now?: Date
}): Promise<{ count: number }> =>
  draftFromWork(slidesDraft(asked.input.toolId), asked)
