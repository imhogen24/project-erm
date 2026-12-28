import { z } from "zod"

import { closingPurchases, type ClosingPurchase } from "@/db/closing-lists"

// The dialog in which the leader starts the payment of a closing fee, or changes it. The
// form and the server check it with the same rules. It holds no amount.

export type { ClosingPurchase }

// What a student pays: their own share, or all that is left.
export const payWhats = ["share", "left"] as const

export type PayWhat = (typeof payWhats)[number]

export const payingWays = ["one", "split"] as const

export type PayingWay = (typeof payingWays)[number]

export const payingWayNames: Record<PayingWay, string> = {
  one: "One person pays it all",
  split: "Split equally",
}

export const closingChoice = z.object({
  bought: z.enum(closingPurchases, { error: "Choose what you pay for." }),
  how: z.enum(payingWays, { error: "Choose how you pay." }),
})

export type ClosingChoice = z.infer<typeof closingChoice>

// What the leader is asked. A question that is not there has only one answer.
export type ClosingQuestions = {
  bought?: readonly ClosingPurchase[]
  // How many students there are to split it.
  students?: number
}
