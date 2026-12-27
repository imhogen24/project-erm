import type { MinutesFormCode } from "@/db/minutes-lists"
import type { Workbook } from "@/db/workbook-list"
import type { PhaseWorkbook } from "@/lib/phase-signers"

// The form New minutes starts on in each place. Any other can be picked instead.

type Usual = Record<"open" | "inReview", MinutesFormCode>

const first: Usual = { open: "MIN_DISCOVERY", inReview: "MIN_TECH_REVIEW" }

const middle: Usual = { open: "MIN_TEAM_SYNC", inReview: "MIN_TECH_REVIEW" }

const last: Usual = {
  open: "MIN_TECH_REVIEW",
  inReview: "MIN_SUPERVISOR_DEFENSE",
}

// A new phase needs its own here, or the type check fails.
export const usualForms: Record<PhaseWorkbook, Usual> = {
  "02A": first,
  "02B": middle,
  "02C": middle,
  "02D": middle,
  "02E": middle,
  "02F": middle,
  "02G": last,
  "03A": first,
  "03B": middle,
  "03C": middle,
  "03D": middle,
  "03E": middle,
  "03F": middle,
  "03G": middle,
  "03H": last,
  "04A": first,
  "04B": middle,
  "04C": middle,
  "04D": middle,
  "04E": middle,
  "04F": middle,
  "04G": middle,
  "04H": last,
}

// The page of a project whose panel starts a kick-off during the setup.
export const CALENDAR_PAGE = "calendar"

// The usual form for a place: a phase with its state, or Project setup, whose usual
// form depends on the page the panel was opened on.
export function usualForm(
  workbook: Workbook | null,
  { state, page }: { state?: string; page?: string }
): MinutesFormCode {
  if (workbook === null || workbook === "01") {
    return page === CALENDAR_PAGE ? "MIN_KICKOFF" : "MIN_DISCOVERY"
  }

  return usualForms[workbook][state === "in_review" ? "inReview" : "open"]
}
