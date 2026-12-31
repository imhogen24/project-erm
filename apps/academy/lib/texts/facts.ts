import { plans } from "@/db/plans"
import { closingFees } from "@/lib/closing-fee"
import { paidPlans, passLengths, planPrices } from "@/lib/plan-prices"
import { routes } from "@/lib/project-routes"

import { listText, priceText } from "./text-page"

// Sentences that more than one page of text says, with the numbers of the app in them.

const free = plans.academy_free.limits

export const FREE_PROJECT = `${free.activeProjects} project for a team of up to ${free.studentsInTeam} students`

// "GHS 200, or GHS 320 for research with a linked design".
export const CLOSING_FEE = `${priceText(closingFees.project)}, or ${priceText(closingFees.researchWithDesign)} for research with a linked design`

// "Capstone Pro (GHS 400 for 16 weeks, GHS 700 for 32 weeks) and Studio AI (…)".
export const PAID_PLANS = listText(
  paidPlans.map(
    (plan) =>
      `${plans[plan].name} (${passLengths
        .map(
          (weeks) => `${priceText(planPrices[plan][weeks])} for ${weeks} weeks`
        )
        .join(", ")})`
  )
)

// "Product design (7 phases), …".
export const ROUTES = listText(
  Object.values(routes).map(
    ({ name, phases }) => `${name} (${phases.length} phases)`
  )
)

export const PAY_WITH =
  "Mobile Money (MTN, Telecel, AirtelTigo) or a bank card, through Paystack"

export const REUSE =
  "IMHOGEN may put general engineering parts of a finished project in its educational library only if every student on the team has agreed to it in Academy, and only after names, contact details, the institution and the host company's data are removed. A student can take that back until a template is made from the work."
