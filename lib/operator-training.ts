import type { Role } from "@/db/schema"

// D12.1, Operator Training Syllabus & Schedule: the Field Engineer plans the
// operator training modules and date, and the Project Manager signs to confirm
// the client agreed (opens Workbook 12).
export const OPERATOR_TRAINING = "D12.1"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

// The four starting modules. Names are fixed on the starting rows; topics are
// the sheet's starting values (yellow, editable).
export const trainingModules = [
  {
    moduleName: "Safety & Hazards",
    keyTopics: "E-Stops, Pinch Points, PPE Requirements, Lockout/Tagout.",
  },
  {
    moduleName: "Startup & Initialization",
    keyTopics:
      "Pre-start checks, Power-on sequence, Warm-up and safety interlock checks.",
  },
  {
    moduleName: "Standard Operation",
    keyTopics:
      "Loading, Normal run cycle, Monitoring, Unloading and shutdown procedure.",
  },
  {
    moduleName: "Basic Maintenance",
    keyTopics:
      "Daily cleaning, Lubrication points, Routine wear checks and reporting faults.",
  },
] as const

// The Field Engineer role holds the lead trainer.
export const trainerRoles: Role[] = ["LFE"]
