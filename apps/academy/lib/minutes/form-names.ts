import type { MinutesFormCode } from "@/db/minutes-lists"

export { minutesForms, type MinutesFormCode } from "@/db/minutes-lists"

// The forms by name, in the order New minutes lists them.
export const formNames = {
  MIN_DISCOVERY: "Stakeholder & Problem Discovery",
  MIN_KICKOFF: "Sprint Cycle & Team Kick-Off",
  MIN_TEAM_SYNC: "Weekly Design Huddle & Lab Sync",
  MIN_TECH_REVIEW: "Technical & Stage-Gate Review",
  MIN_SUPERVISOR_DEFENSE: "Lecturer Critique & Defense",
  MIN_BLANK_PAD: "Blank page",
} as const satisfies Record<MinutesFormCode, string>
