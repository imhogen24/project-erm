import type { FieldError } from "@imhogen/engine/records/validate"

import { LONGEST_TITLE } from "@/lib/minutes/title"

export const titleProblem = (title: string): FieldError[] =>
  title.length > LONGEST_TITLE
    ? [{ field: "title", message: `Use at most ${LONGEST_TITLE} characters.` }]
    : []
