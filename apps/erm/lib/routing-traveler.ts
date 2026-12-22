// D8.4, Fabrication Routing Traveler: the tag that goes with one batch of
// parts across the shop floor, one record per batch, named as the Workshop
// Supervisor types it. Its six stages are signed off in order.
export const ROUTING_TRAVELER = "D8.4"

// D8.5, In-Process QC Log: the QA Officer's check of a batch partway
// through fabrication. A batch's result is its latest locked inspection,
// read from the inspection's `batchName` (the traveler's name) and whether it
// is `cleared` to proceed.
export const IN_PROCESS_QC = "D8.5"

export const QC_BATCH = "batchName"

export const QC_CLEARED = "cleared"

export const YES = "Yes"

export const NO = "No"

export const yesNo = [YES, NO]

// The six stages from the raw steel to the final coat, each with the work
// it takes and the tools it uses, which the Workshop Supervisor may change.
export const stages = [
  {
    stage: "1. Prepped Material Batch",
    process: "Cut all raw steel to length per Cut List.",
    tools: "Bandsaw / Grinders",
  },
  {
    stage: "2. Cleaned Material Batch",
    process: "Remove mill scale; deburr all cut edges.",
    tools: "Angle Grinders",
  },
  {
    stage: "3. Fixtured Assembly",
    process: "Clamp parts in jig; tack weld only.",
    tools: "Welding Table / MIG",
  },
  {
    stage: "4. Semi-Finished Structure",
    process: "Complete all structural seam welds.",
    tools: "MIG / TIG Welder",
  },
  {
    stage: "5. Fully Assembled Structure",
    process: "Bolt on all sub-assemblies and panels.",
    tools: "Hand Tools",
  },
  {
    stage: "6. Coated Final Product",
    process: "Apply primer and final safety yellow coat.",
    tools: "Spray Booth",
  },
]

// Stage 6, the coat, which waits for QC when the batch needs a check first.
export const COATING = stages.length - 1
