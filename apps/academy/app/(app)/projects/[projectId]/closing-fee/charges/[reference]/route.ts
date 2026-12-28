import { redirect } from "next/navigation"

import { closingFeePath } from "@/lib/project-paths"
import { myContext, orNotFound } from "@/lib/projects"
import { checkCharge } from "@/server/closing-fee/check-charge"

// Where a person comes back to from the payment page. It asks the provider how the
// charge went, whatever the address says, and leads on to Closing fee, which shows it.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; reference: string }> }
) {
  const { projectId, reference } = await params

  await orNotFound(
    checkCharge({ ctx: await myContext(), input: { projectId, reference } })
  )

  redirect(closingFeePath(projectId, reference))
}
