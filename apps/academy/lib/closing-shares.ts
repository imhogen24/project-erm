import { leftOf, pesewasText } from "./closing-payment"

// How a team splits its closing fee. Everything is in whole pesewas, and nothing of it is
// stored: a share follows from who is on the team now and what has counted.

export type ShareRow = {
  personId: string
  // What this person's money counted for.
  paid: number
  // What they are asked for now, 0 once they have paid something.
  share: number
}

export type Shares = {
  rows: ShareRow[]
  paidCount: number
  // What is left and belongs to nobody, as everyone on the team has paid.
  nobodys: number
}

// Divides `amount` equally. The pesewas that do not divide go one each to the first.
export const dividedBetween = (amount: number, people: number): number[] =>
  Array.from(
    { length: people },
    (_, place) =>
      Math.floor(amount / people) + (place < amount % people ? 1 : 0)
  )

// What is left is divided between the students on the team who have not paid anything
// towards it. `counted` has everyone who paid, also someone who left the team since.
export function sharesOf({
  amount,
  team,
  counted,
}: {
  amount: number
  // The IDs of the students on the team, in the order of the list.
  team: readonly string[]
  counted: ReadonlyMap<string, number>
}): Shares {
  const total = [...counted.values()].reduce((sum, each) => sum + each, 0)
  const left = leftOf({ amount, counted: total })
  const paidBy = (id: string) => counted.get(id) ?? 0
  const waiting = team.filter((id) => paidBy(id) === 0)
  const shares = dividedBetween(left, waiting.length)

  return {
    rows: team.map((personId) => ({
      personId,
      paid: paidBy(personId),
      share: shares[waiting.indexOf(personId)] ?? 0,
    })),
    paidCount: team.length - waiting.length,
    nobodys: waiting.length === 0 ? left : 0,
  }
}

// "4 students, GHS 50 each". Two amounts when the pesewas do not divide.
export function splitText(students: number, amount: number): string {
  const shares = new Set(dividedBetween(amount, students).map(pesewasText))

  return `${students} students, ${[...shares].join(" or ")} each`
}

export const sharesPaidText = (paid: number, students: number) =>
  `${paid} of ${students} shares paid`

export const nobodysText = (nobodys: number) =>
  `Left to pay ${pesewasText(nobodys)}. Any student can pay it.`

// Checking: the student's own charge is not finished yet.
export const shareStateNames = {
  paid: "Paid",
  waiting: "Waiting",
  checking: "Checking",
} as const

export type ShareState = keyof typeof shareStateNames

// A row of the box Shares, as people read it.
export type ShownShare = {
  id: string
  student: string
  share: string
  state: ShareState
}

export type ShownShares = {
  heading: string
  rows: ShownShare[]
  // What is left and belongs to nobody.
  nobodys?: string
}
