import { cache } from "react"

import { RECEIVED_FEEDBACK_PATH } from "@/lib/app-feedback"
import type { ImhogenLink } from "@/lib/menu-links"
import { amStaff } from "@/lib/my-groups"
import { myContext } from "@/lib/projects"
import { hasPersonAccount } from "@/server/app-feedback/feedback-choices"
import { countNewFeedback } from "@/server/app-feedback/read-feedback"

// Whether the signed-in person has a student's or a lecturer's account, and so the page
// Feedback. Asked once per request.
export const mayGiveFeedback = cache(async () => {
  const { database, actor } = await myContext()

  return hasPersonAccount(database, actor)
})

// The links of the menu's group IMHOGEN. None for anyone but IMHOGEN's staff, who sees no
// such group.
export const listImhogenLinks = cache(async (): Promise<ImhogenLink[]> => {
  if (!(await amStaff())) {
    return []
  }

  const { database } = await myContext()

  return [
    {
      href: RECEIVED_FEEDBACK_PATH,
      label: "Received feedback",
      count: await countNewFeedback(database),
    },
  ]
})
