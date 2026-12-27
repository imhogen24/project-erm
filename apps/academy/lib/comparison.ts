// A few things side by side, as the public website compares the routes and the plans.
// The table itself runs in the browser (components/website/comparison-table.tsx), so
// what it needs is here, apart from the data it is given.

export const COMING_SOON = "Coming soon"

export const YES = "Yes"

export const NO = "-"

// One thing compared, such as a route or a plan.
export type ComparedColumn<Key extends string = string> = {
  key: Key
  name: string
  // One short word for it, on the switch of a phone.
  shortName: string
  isComing: boolean
}

export type ComparedRow = {
  name: string
  isComing?: boolean
  // One for each column, in order. A list is steps that follow each other.
  cells: (string | string[])[]
}

export type Comparison<Key extends string = string> = {
  columns: ComparedColumn<Key>[]
  rows: ComparedRow[]
}
