// D8.2, Tooling & Setup Checklist: the Workshop Supervisor's check of the
// shop floor's machines and tools before each shift, one record per shift.
export const TOOLING_CHECKLIST = "D8.2"

export const PASS = "Pass"

export const FAIL = "Fail"

export const checkStatuses = [PASS, FAIL, "N/A"]

export const YES = "Yes"

export const yesNo = [YES, "No"]

// The sheet's five checks, which 2.0 starts on; the Workshop Supervisor may
// change, remove or add to them.
export const startingChecks = [
  {
    category: "Welding Stations",
    check: "Shielding gas levels sufficient (>20%)?",
  },
  {
    category: "Welding Stations",
    check: "Wire feed smooth and tip clean?",
  },
  {
    category: "Cutting (Bandsaw/Grinders)",
    check: "Blades/Discs sharp and free of cracks?",
  },
  {
    category: "Measurement Tools",
    check: "Calipers/Squares zeroed and calibrated?",
  },
  {
    category: "Fixtures & Jigs",
    check: "Jigs clear of debris and clamps functioning?",
  },
]
