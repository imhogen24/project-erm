// What a team pays once per project to close it, in GHS. The public website shows
// these, and the stage that builds payments reads them here too. Which plans pay it
// is `paysClosingFee` in db/plans.ts.
export const closingFees = {
  project: 200,
  // Research and the design project linked to it, together.
  researchWithDesign: 320,
  // Each team, when a department pays for at least LEAST_DEPARTMENT_TEAMS.
  departmentTeam: 150,
} as const

export const LEAST_DEPARTMENT_TEAMS = 10

// How many students the website splits a fee between.
const STUDENTS_SHARING = 4

export const shareOf = (fee: number) => fee / STUDENTS_SHARING

// "GHS 1,500", with two decimals only when needed: "GHS 37.50".
export const ghsText = (amount: number) =>
  `GHS ${amount.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
