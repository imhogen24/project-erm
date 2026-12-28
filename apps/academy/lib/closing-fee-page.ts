import { cache } from "react"

import { myContext, type EnteredProject } from "@/lib/projects"
import { closingFeeLinkOf } from "@/server/closing-fee/read-closing-fee"

// Whether the signed-in person has the page Closing fee, and whether the fee is still
// owed, for the menu and the last phase. `opened` is what enterProject gave the page,
// the same for one request, so this is asked once.
export const closingFeeLink = cache(async (opened: EnteredProject) =>
  closingFeeLinkOf(await myContext(), opened)
)
