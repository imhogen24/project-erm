// D10.3, Final Technical Data Package Manifest: the Assigned Engineer lists
// the five documents the client receives and confirms nothing confidential
// goes with them. The Lead Engineer signs, then the Head of Engineering,
// which approves and locks it.
export const TECHNICAL_DATA_PACKAGE = "D10.3"

export const VERIFIED = "Verified"

export const NOT_VERIFIED = "Not verified"

export const verifications = [VERIFIED, NOT_VERIFIED]

// The sheet's five deliverables, 2.1 to 2.5, each with what its file cell
// shows: the app's records as previews (the brief and the Pr-Set, which a
// Tier 3 project reads from T3.D1.15a alone, and the QA certificate), or
// "" for a PDF the AE uploads. The descriptions may be reworded.
export const deliverables = [
  {
    description: "Original Project Brief & Approved Pr-Set",
    preview: "D1.15 + P1.6",
  },
  {
    description: "As-Built General Arrangement Drawings (PDF Only)",
    preview: "",
  },
  { description: "Final QA Release Certificate", preview: "D9.7" },
  { description: "Official User Manual", preview: "" },
  {
    description: "Official Maintenance Guide & Spare Parts List",
    preview: "",
  },
]

export { NO, YES, yesNo } from "@/lib/routing-traveler"
