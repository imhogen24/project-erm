import { z } from "zod"

import { requiredText } from "@/lib/account-details"

// What the dialog Cancel meeting asks.
export const cancelMeetingFields = z.object({
  reason: requiredText("Give a reason.", 500),
})

export type CancelMeetingFields = z.input<typeof cancelMeetingFields>
