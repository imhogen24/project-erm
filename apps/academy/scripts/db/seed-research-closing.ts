import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { toolIdOf } from "@/lib/tool-id"

import {
  researchClosingScreens,
  researchFeedback,
} from "./research-closing-answers"
import type { SeedPerson } from "./seed-data"
import { fillScreens } from "./seed-screens"
import type { IdOf } from "./seed-supervisors"
import { seedThesisReview } from "./seed-thesis-review"
import { CHAPTER_IDS } from "./short-chapters"

// Brings a research project whose last phase is open shortly before its closing: P8.3,
// its chapters with their reviews, and the feedback. Each step is one of the app's own,
// and runs only on what is not there yet.
export async function seedResearchClosing(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    requestId,
    leader,
    supervisor,
  }: {
    projectId: string
    requestId: string
    leader: SeedPerson
    supervisor: SeedPerson
  }
): Promise<void> {
  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  await fillScreens(
    database,
    { projectId, requestId, records: researchClosingScreens(leader) },
    idOf
  )

  await seedThesisReview(projectId, {
    team: await as(leader),
    lecturer: await as(supervisor),
    reviewed: CHAPTER_IDS.map((id, index) => ({
      toolId: toolIdOf("04H", id),
      handedOver: 4,
      ...(index < 6 && { approved: 3 }),
    })),
    feedback: researchFeedback,
  })
}
