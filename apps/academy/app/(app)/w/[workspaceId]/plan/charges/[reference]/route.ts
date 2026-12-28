import { redirect } from "next/navigation"

import { planPath } from "@/lib/plan-page"
import { myContext, orNotFound } from "@/lib/projects"
import { checkCharge } from "@/server/closing-fee/check-charge"

// Where a member comes back to from the payment page of a plan. It asks the provider how
// the charge went, whatever the address says, and leads on to Plan, which shows it.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string; reference: string }> }
) {
  const { workspaceId, reference } = await params

  await orNotFound(
    checkCharge({ ctx: await myContext(), input: { workspaceId, reference } })
  )

  redirect(planPath(workspaceId, { charge: reference }))
}
