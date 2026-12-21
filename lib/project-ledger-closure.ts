export const PROJECT_CLOSURE = "D12.5"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const DONE = "Done"

export const PENDING = "Pending"

export const closureStatuses = [DONE, PENDING]

export const closureChecklist = [
  {
    department: "Finance",
    requiredAction:
      "Confirm Final Invoice has been paid in full and reconciled.",
  },
  {
    department: "Engineering",
    requiredAction:
      "Confirm the archive is locked and lessons are extracted (D10.4 and D10.5 locked).",
  },
  {
    department: "Client Relations",
    requiredAction: "Confirm the client received the support-closure email.",
  },
  {
    department: "Operations",
    requiredAction: "Confirm every support ticket is resolved (D12.3 locked).",
  },
] as const

export const closureDeclaration =
  "By signing below, management confirms this project is 100% complete physically, commercially, and administratively. The project ledger is now permanently closed."
