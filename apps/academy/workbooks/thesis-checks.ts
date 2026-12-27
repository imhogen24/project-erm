import {
  THESIS_PAGE,
  type GateCheck,
  type GateWork,
  type ThesisSummary,
} from "@/lib/gate"
import { named } from "@/lib/minutes/approval"

const nothing: ThesisSummary = { chapters: [], feedback: [] }

const problemOf = (says: string, ids: readonly string[]) =>
  ids.length === 0 ? {} : { problem: `${says}: ${named(ids)}.` }

const thesisOf = ({ thesis = nothing }: Pick<GateWork, "thesis">) => thesis

// The two checks of every last phase, about what the supervisor said of the thesis.
// Whoever closes a route adds them to the gate of its last workbook.
export const thesisChecks: readonly GateCheck[] = [
  {
    id: "T-1",
    check: "Every thesis chapter is approved",
    screen: THESIS_PAGE,
    limits: [],
    needed: (_, work = {}) => {
      const { length } = thesisOf(work).chapters

      return `${length} / ${length} approved`
    },
    run: (work) => {
      const { chapters } = thesisOf(work)
      const missing = chapters.filter(({ isApproved }) => !isApproved)

      return {
        found: `${chapters.length - missing.length} / ${chapters.length} approved`,
        ...(chapters.length === 0
          ? { problem: "There are no chapters yet." }
          : problemOf(
              "Not approved yet",
              missing.map(({ id }) => id)
            )),
      }
    },
  },
  {
    id: "T-2",
    check: "All defence feedback is closed",
    screen: THESIS_PAGE,
    limits: [],
    needed: () => "0 open",
    run: (work) => {
      const open = thesisOf(work).feedback.filter(({ isClosed }) => !isClosed)

      return {
        found: `${open.length} open`,
        ...problemOf(
          "Still open",
          open.map(({ id }) => id)
        ),
      }
    },
  },
]
