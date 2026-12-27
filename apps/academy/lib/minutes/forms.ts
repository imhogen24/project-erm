import type { MinutesFormCode } from "@/db/minutes-lists"

import { blankPage } from "./blank-page"
import type { MinutesForm } from "./form"

const forms: readonly MinutesForm[] = [blankPage]

// The form with this code. None for one that is not built yet.
export const formOf = (code: MinutesFormCode): MinutesForm | undefined =>
  forms.find((form) => form.code === code)
