// What the sheets of 02B fix, and what its screens, their rules (lib/concept-work.ts)
// and its checks (gate.ts) share.

// What goes into the transformation and comes out of it, one row for each.
export const operands = [
  "Material (M)",
  "Energy (E)",
  "Information (I)",
  "Living Thing (L)",
] as const

// Everything that takes part in the transformation. `key` is its column in the
// table of operands.
export const operators = [
  { code: "HuS", name: "Human System", key: "humanSystem" },
  { code: "TS", name: "Technical System", key: "technicalSystem" },
  { code: "AEnv", name: "Active Environment", key: "environment" },
  { code: "IS", name: "Information System", key: "informationSystem" },
  { code: "MgtS", name: "Management System", key: "managementSystem" },
] as const

type Operator = (typeof operators)[number]

// "Human System (HuS)".
export const operatorName = ({ name, code }: Pick<Operator, "name" | "code">) =>
  `${name} (${code})`

// The two operators that share a column in the sheet: a row needs one of them.
export const EITHER = [
  "environment",
  "informationSystem",
] as const satisfies readonly Operator["key"][]

// The columns of an operand that every row fills in, beside one of EITHER.
export const operandColumns = [
  { key: "input", label: "Input Operand (Od1)" },
  { key: "process", label: "Transformation Process" },
  { key: "output", label: "Output Operand (Od2)" },
] as const

// A pick of one or more operators, each named in full in the list.
export const operatorPicks = {
  type: "select" as const,
  multiple: true,
  options: operators.map(({ code }) => code),
  optionNames: Object.fromEntries(
    operators.map((operator) => [operator.code, operatorName(operator)])
  ),
  required: true,
}

// Under Prev SID the first stage has this, and the last one under Next SID.
export const NO_STAGE = "-"

// The fewest rows. The sheet writes the first three as rules. For the matrix and
// the organs it is the number of rows it has.
export const LEAST = {
  stages: 5,
  functions: 10,
  evoked: 4,
  matrix: 8,
  organs: 8,
} as const

export const LEAST_OPTIONS = 3

// What one option of a row of the matrix holds.
export const optionParts = [
  {
    key: "solution",
    label: "Solution",
    type: "longText" as const,
    required: true,
  },
]

export const FROZEN = "Yes"

export const MAPPED = "Mapped"
