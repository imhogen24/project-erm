import type { MinutesFormCode } from "@/db/minutes-lists"

import { blankPage } from "./blank-page"
import { defense } from "./defense"
import { discovery } from "./discovery"
import type { MinutesForm } from "./form"
import { kickoff } from "./kickoff"
import { teamSync } from "./team-sync"
import { techReview } from "./tech-review"

const forms: Record<MinutesFormCode, MinutesForm> = {
  MIN_DISCOVERY: discovery,
  MIN_KICKOFF: kickoff,
  MIN_TEAM_SYNC: teamSync,
  MIN_TECH_REVIEW: techReview,
  MIN_SUPERVISOR_DEFENSE: defense,
  MIN_BLANK_PAD: blankPage,
}

export const formOf = (code: MinutesFormCode): MinutesForm => forms[code]
