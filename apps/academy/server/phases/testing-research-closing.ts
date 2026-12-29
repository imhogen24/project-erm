import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import type { SigningRole } from "@/lib/phase-signers"
import { passingResearchAnswers } from "@/lib/research-parity"
import { passingResearchVaultAnswers } from "@/lib/research-vault"
import { isChapter } from "@/lib/thesis"
import { RESEARCH_PARITY, RESEARCH_VAULT } from "@/lib/tool-id"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"

import { approvePhase } from "./decide-phase"
import { readPhase } from "./read-phase"
import { saveScreen } from "./save-screen"
import { signPhase, tickRelease } from "./sign-phase"
import { submitPhase } from "./submit-phase"
import { approveChapters } from "./testing-thesis"

type Closing = {
  projectId: string
  leader: string
  supervisor: string
  // Who signs for each row.
  signers: readonly (readonly [SigningRole, string])[]
  now: Date
  // Answers of P8.3 beside those it needs, such as what should follow.
  vault?: JsonObject
  // What happens while it waits for the final approval, such as paying the fee.
  beforeApproval?: () => Promise<void>
}

// Takes a research project whose last phase is open, and that has no answers in it yet,
// to its final approval: every screen it needs is saved, signed for, submitted and
// approved through the app's own steps. Only the review of each chapter is put there.
export async function closeResearch(
  database: Database,
  {
    projectId,
    leader,
    supervisor,
    signers,
    now,
    vault,
    beforeApproval,
  }: Closing
): Promise<{ screens: string[]; checks: [id: string, found: string][] }> {
  const at = { projectId, workbook: "04H" as const }

  const ctx = (actor: string) => ({
    database,
    actor,
    transport: createFakeTransport(),
  })

  const view = () => readPhase({ ctx: ctx(leader), input: at, now })
  const screens = (await view()).screens.map(({ toolId }) => toolId)
  const work = await approvedWorkForLastPhase(database, { id: projectId })

  const answersOf = async (toolId: string): Promise<JsonObject> => {
    if (toolId === RESEARCH_PARITY) {
      return passingResearchAnswers(work)
    }

    if (toolId === RESEARCH_VAULT) {
      return { ...passingResearchVaultAnswers(work), ...vault }
    }

    const offered = await offeredTo(database, projectId, toolId)

    return {
      sections: [
        {
          heading: "Summary",
          text: "It was written up.",
          ...(offered?.needsPart && { approved: offered.parts[0] }),
        },
      ],
    }
  }

  for (const toolId of screens) {
    await saveScreen({
      ctx: ctx(leader),
      input: { projectId, toolId, values: await answersOf(toolId) },
    })
  }

  if (screens.some(isChapter)) {
    await approveChapters(database, {
      projectId,
      track: "AC-RD",
      by: supervisor,
      at: now,
    })
  }

  for (const { id: item } of (await view()).releases) {
    await tickRelease({
      ctx: ctx(leader),
      input: { ...at, item, isChecked: true },
    })
  }

  const { checks, version } = await view()

  for (const [role, signer] of signers) {
    await signPhase({
      ctx: ctx(signer),
      input: { ...at, role, version, comment: "" },
      now,
    })
  }

  await submitPhase({ ctx: ctx(leader), input: at, now })

  const { waitingId } = await readPhase({
    ctx: ctx(supervisor),
    input: at,
    now,
  })

  await beforeApproval?.()
  await approvePhase({
    ctx: ctx(supervisor),
    input: { ...at, submissionId: waitingId! },
    now,
  })

  return { screens, checks: checks.map(({ id, found }) => [id, found]) }
}
