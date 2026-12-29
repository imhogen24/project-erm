import { holdsEveryWord, plain } from "@imhogen/ui/lib/search-options"
import type { standardKinds } from "@/db/standard-lists"

// The standards and methods that Academy's screens name, as people look them up
// in the panel (components/standards/). How to add one, or its text, is in
// docs/ACADEMY_STUDIOS/_.md.
//
// COPYRIGHT: published standards are protected. Every text here is IMHOGEN's own
// words. Never copy a passage, a table or a clause of a standard into this file.

export type StandardKind = (typeof standardKinds)[number]

export type Standard = {
  // Never changes and is never used again, also when the name or code does.
  key: string
  kind: StandardKind
  // Its number, or the short name people know a method by. Left out without one.
  code?: string
  name: string
  usedFor: string
  // What it says, as plain text with an empty line between paragraphs. While it is
  // left out the entry is marked Placeholder.
  text?: string
  // The name of the workspace whose own entry it is (lib/own-standards.ts). Left out for
  // IMHOGEN's.
  workspace?: string
}

export const standards: readonly Standard[] = [
  {
    key: "iso-iec-ieee-29148",
    kind: "standard",
    code: "ISO/IEC/IEEE 29148",
    name: "Requirements engineering",
    usedFor: "Writing requirements that can be checked, each traced to a need",
  },
  {
    key: "iso-12100",
    kind: "standard",
    code: "ISO 12100",
    name: "Safety of machinery: risk assessment and risk reduction",
    usedFor: "Guards on belts, pulleys and drums",
  },
  {
    key: "iec-60204",
    kind: "standard",
    code: "IEC 60204",
    name: "Safety of machinery: electrical equipment of machines",
    usedFor: "The emergency stop and the electrical box",
  },
  {
    key: "iso-7010",
    kind: "standard",
    code: "ISO 7010",
    name: "Safety signs",
    usedFor: "Hazard labels on a machine",
  },
  {
    key: "iso-2768",
    kind: "standard",
    code: "ISO 2768",
    name: "General tolerances",
    usedFor: "Tolerances in the parts list and on drawings",
  },
  {
    key: "iso-128",
    kind: "standard",
    code: "ISO 128",
    name: "Technical drawings: views and sections",
    usedFor: "Drawing views and sections",
  },
  {
    key: "iso-129-1",
    kind: "standard",
    code: "ISO 129-1",
    name: "Technical drawings: dimensions and tolerances",
    usedFor: "Putting dimensions on drawings",
  },
  {
    key: "asme-vv-10",
    kind: "standard",
    code: "ASME V&V 10",
    name: "Verification and validation of simulation models",
    usedFor: "Checking the mesh, and simulation against hand calculations",
  },
  {
    key: "iso-22400",
    kind: "standard",
    code: "ISO 22400",
    name: "Key performance indicators for manufacturing",
    usedFor: "Capacity and OEE of a line",
  },
  {
    key: "isa-5-1",
    kind: "standard",
    code: "ISA-5.1",
    name: "Instrumentation symbols and identification",
    usedFor: "Tags on piping and instrumentation diagrams",
  },
  {
    key: "iec-61882",
    kind: "standard",
    code: "IEC 61882",
    name: "Hazard and operability studies (HAZOP)",
    usedFor: "Finding what can go wrong in a process, and scoring the risk",
  },
  {
    key: "iec-61511",
    kind: "standard",
    code: "IEC 61511",
    name: "Safety instrumented systems for the process industry",
    usedFor: "Automatic protection against critical hazards",
  },
  {
    key: "iso-45001",
    kind: "standard",
    code: "ISO 45001",
    name: "Occupational health and safety management",
    usedFor: "Protective equipment and lockout checks before work starts",
  },
  {
    key: "iso-10012",
    kind: "standard",
    code: "ISO 10012",
    name: "Measurement management systems",
    usedFor: "Calibrating instruments before field measurements",
  },
  {
    key: "iso-iec-17025",
    kind: "standard",
    code: "ISO/IEC 17025",
    name: "Testing and calibration laboratories",
    usedFor: "The uncertainty of measured results",
  },
  {
    key: "iso-16290",
    kind: "standard",
    code: "ISO 16290",
    name: "Technology readiness levels",
    usedFor: "Judging how mature a proof of concept is",
  },
  {
    key: "iso-9001",
    kind: "standard",
    code: "ISO 9001",
    name: "Quality management systems",
    usedFor: "Releasing design documents",
  },
  {
    key: "life-phase-analysis",
    kind: "method",
    name: "Life phase analysis",
    usedFor: "Finding needs in every stage of a product's life",
  },
  {
    key: "function-structure",
    kind: "method",
    name: "Function structure",
    usedFor: "Describing what a product must do, as verb and noun",
  },
  {
    key: "morphological-matrix",
    kind: "method",
    name: "Morphological matrix",
    usedFor: "Listing possible solutions for each function",
  },
  {
    key: "believe-matrix",
    kind: "method",
    name: "Believe matrix",
    usedFor: "Scoring how far knowledge and confidence support a concept",
  },
  {
    key: "weighted-pugh-matrix",
    kind: "method",
    name: "Weighted Pugh matrix",
    usedFor: "Choosing the best concept by scored criteria",
  },
  {
    key: "sipoc",
    kind: "method",
    code: "SIPOC",
    name: "Suppliers, inputs, process, outputs, customers",
    usedFor: "Setting the limits of a process",
  },
  {
    key: "value-stream-mapping",
    kind: "method",
    code: "VSM",
    name: "Value stream mapping",
    usedFor: "Finding waiting and waste in a process",
  },
  {
    key: "overall-equipment-effectiveness",
    kind: "method",
    code: "OEE",
    name: "Overall equipment effectiveness",
    usedFor: "Availability, performance and quality of a machine in one number",
  },
  {
    key: "theory-of-constraints",
    kind: "method",
    code: "TOC",
    name: "Theory of constraints",
    usedFor: "Finding the bottleneck of a line",
  },
  {
    key: "mass-and-energy-balance",
    kind: "method",
    code: "MEB",
    name: "Mass and energy balance",
    usedFor: "Checking that what enters a process also leaves it",
  },
  {
    key: "systematic-layout-planning",
    kind: "method",
    code: "SLP",
    name: "Systematic layout planning",
    usedFor: "Placing areas and machines on a floor plan",
  },
  {
    key: "discrete-event-simulation",
    kind: "method",
    code: "DES",
    name: "Discrete-event simulation",
    usedFor: "Testing a line's throughput on a computer",
  },
  {
    key: "design-of-experiments",
    kind: "method",
    code: "DOE",
    name: "Design of experiments",
    usedFor: "Planning which tests to run",
  },
  {
    key: "uncertainty-budget",
    kind: "method",
    name: "Uncertainty budget",
    usedFor: "Adding up the errors of a measurement",
  },
]

export const showOptions = ["All", "Standards", "Methods"] as const

export type Show = (typeof showOptions)[number]

const kindShown: Record<Show, StandardKind | undefined> = {
  All: undefined,
  Standards: "standard",
  Methods: "method",
}

// The paragraphs of an entry's text. None while it is not written.
export function paragraphsOf({ text = "" }: Pick<Standard, "text">): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
}

export const isPlaceholder = (entry: Pick<Standard, "text">) =>
  paragraphsOf(entry).length === 0

export const lettersAndDigits = (text: string) =>
  plain(text).replace(/[^\p{L}\p{N}]/gu, "")

// The entries that hold every word of a search, in the order they came. A word
// also counts when its letters and digits are in the code's, so "iso12100" finds
// ISO 12100. One with neither, such as "&", is in every code, so it is ignored.
export function findStandards(
  entries: readonly Standard[],
  search: string,
  show: Show
): Standard[] {
  const kind = kindShown[show]

  return entries.filter((entry) => {
    const { code = "", name, usedFor, text = "" } = entry
    const bareCode = lettersAndDigits(code)

    return (
      (kind === undefined || entry.kind === kind) &&
      holdsEveryWord([code, name, usedFor, text].join(" "), search, (word) =>
        bareCode.includes(lettersAndDigits(word))
      )
    )
  })
}
