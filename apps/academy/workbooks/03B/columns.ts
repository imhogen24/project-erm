import {
  DOWNTIME_MISSING,
  HIGH_VARIANCE,
  LINE_OK,
  NORMAL,
  OVER_TAKT,
} from "@/lib/line-capacity"
import { CAPACITY_BASIS } from "@/lib/tool-id"
import {
  keptId,
  longText,
  pick,
  pickStudents,
  text,
  YES,
  type ColumnInput,
} from "@/workbooks/process-parts"

// The columns of 03B. The screens are made of them, and the sums and the checks read the
// same ones (lib/timed-line.ts).

// What the table of stations opens on. How many it needs is a limit of the project.
export const FIRST_STATIONS = 5

export const LEAST_LIMITATIONS = 2

// What is not allowed says so in lib/capacity-screens.ts, so a draft that holds it still
// saves.
const number = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "number",
  required: true,
})

// A number or a percentage the app works out, as text, "-" while there is none.
const workedOut = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
  isShort: true,
})

export const stationColumns: ColumnInput[] = [
  keptId("WS ID", "WS-", "lastStation"),
  text("name", "Workstation / Process Stage"),
  workedOut("run", "Observed Run (min/batch)"),
  number("setup", "Setup / Chg (min/batch)"),
  number("downtime", "Unplanned DT (min/batch)"),
  number("wait", "Wait / Queue (min/batch)"),
  workedOut("cycle", "Effective Cycle (min/batch)"),
  pick("isIncluded", "Downtime Included?", [YES, "No"], "No"),
  {
    key: "check",
    label: "Line Balance Check",
    type: "select",
    options: [LINE_OK, OVER_TAKT, DOWNTIME_MISSING],
    systemFilled: true,
    tones: {
      [LINE_OK]: "good",
      [OVER_TAKT]: "bad",
      [DOWNTIME_MISSING]: "bad",
    },
    warnsOn: [OVER_TAKT, DOWNTIME_MISSING],
  },
]

// The first columns of a table with a row for each station of P2.1.
const ofStation: ColumnInput[] = [
  {
    key: "id",
    label: "WS ID",
    type: "text",
    systemFilled: true,
    isShort: true,
  },
  { key: "station", label: "Workstation", type: "text", systemFilled: true },
]

export const trialKeys = [
  "trial1",
  "trial2",
  "trial3",
  "trial4",
  "trial5",
] as const

export const trialColumns: ColumnInput[] = [
  ...ofStation,
  ...trialKeys.map((key, index) =>
    number(key, `Trial ${index + 1} (min/batch)`)
  ),
  workedOut("mean", "Mean (min)"),
  workedOut("spread", "Spread (%)"),
  {
    key: "flag",
    label: "Variation Flag",
    type: "select",
    options: [NORMAL, HIGH_VARIANCE],
    systemFilled: true,
    tones: { [NORMAL]: "good", [HIGH_VARIANCE]: "bad" },
    warnsOn: [HIGH_VARIANCE],
  },
]

export const oeeColumns: ColumnInput[] = [
  ...ofStation,
  workedOut("planned", "Planned (min)"),
  number("loss", "DT Loss (min)"),
  number("ideal", "Ideal Cyc (min)"),
  number("batchesRun", "Batches Run"),
  number("goodBatches", "Good Batches"),
  workedOut("availability", "Avail. (%)"),
  workedOut("performance", "Perf. (%)"),
  workedOut("quality", "Quality (%)"),
  workedOut("oee", "OEE (%)"),
]

export const limitationColumns: ColumnInput[] = [
  keptId("Lim ID", "LIM-", "lastLimitation"),
  {
    key: "stations",
    label: "Affected Station",
    type: "select",
    multiple: true,
    options: [],
    optionsFrom: [
      {
        tool: CAPACITY_BASIS,
        field: "stations",
        column: "id",
        describedBy: "name",
      },
    ],
    required: true,
  },
  longText("limitation", "Data Limitation / Uncertainty Observed"),
  text("impact", "Impact on Capacity Model"),
  longText("mitigation", "Mitigation / Sampling Plan"),
  pickStudents("owner", "Owner"),
  pick("isLogged", "Logged?", [YES, "No"], "No"),
]

export type { ColumnInput }
