// D12.1, Operator Training Syllabus & Schedule: the Field Engineer plans
// the client's operator training, and the Project Manager signs it.
export const TRAINING_SYLLABUS = "D12.1"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

// The four modules the sheet starts 2.0 on, each with its key topics from
// the user manual, which the Field Engineer may reword.
export const trainingModules = [
  {
    module: "Safety & Hazards",
    topics: "E-Stops, Pinch Points, PPE Requirements, Lockout/Tagout.",
  },
  {
    module: "Startup & Initialization",
    topics: "Powering on, HMI navigation, VFD parameters, sensor checks.",
  },
  {
    module: "Standard Operation",
    topics: "Loading materials, engaging clamps, running a standard cycle.",
  },
  {
    module: "Basic Maintenance",
    topics: "Daily cleaning, grease points, identifying abnormal noises.",
  },
]
