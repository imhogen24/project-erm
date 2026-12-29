import { pgEnum } from "drizzle-orm/pg-core"

import { minutesForms } from "../minutes-lists"

// In a file of its own, as the minutes and the meetings they are of both use it.
export const minutesFormEnum = pgEnum("minutes_form", minutesForms)
