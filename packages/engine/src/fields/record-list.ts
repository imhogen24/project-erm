import type { RecordState } from "../db/schema"

// One record of a tool of many records as its list shows it: its cycle, which
// addresses it, its state and the values of the tool's `listed` fields.
export type ListedRecord = {
  cycle: number
  state: Exclude<RecordState, "void">
  values: { label: string; value: string }[]
}

// The records raised for one row of the earlier tool, such as D7.3's RFQs
// for one D7.2 category, oldest first. Records raised for a picked day,
// such as D8.2's shifts, are one group with no row (""), newest day first.
export type RecordGroup = { raisedFor: string; records: ListedRecord[] }
