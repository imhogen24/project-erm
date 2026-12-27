import { z } from "zod"

export const LONGEST_CORRECTION = 2000

// What the dialog Add correction holds. The server reads it again.
export const correctionFields = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write the correction first.")
    .max(LONGEST_CORRECTION, "Use at most 2,000 characters."),
})

export type CorrectionFields = z.infer<typeof correctionFields>
