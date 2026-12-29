import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import { getTool } from "@imhogen/engine/tools/registry"

import { aiSuggestions } from "@/db/schema"
import { screenCheckMessages, type WorkbookAiCheck } from "@/lib/ai-check"
import { phaseOfRoute } from "@/lib/project-routes"
import { AiError } from "@/server/ai/ai-error"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { endRequest } from "@/server/ai/requests"
import { startScreenCheck } from "@/server/ai/screen-requests"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { phaseOfTool } from "@/server/phases/read-phases"
import { writeRefusal } from "@/server/phases/write-refusal"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  openProject,
  type InProject,
} from "@/server/projects/with-project"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"
import { screenAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"

import { assertScreenStudent } from "./access"
import { checkedScreenSuggestions, newAppFindings } from "./checks"
import {
  materialOfScreen,
  snapshotOfScreen,
  type ScreenMaterial,
} from "./material"
import { readScreenForCheck } from "./read-screen"
import { instructionsForScreen, screenCheckSchema } from "./schema"

export type CheckScreenInput = {
  projectId: string
  toolId: string
  // When the copy on the asking page was saved, null for one with no record yet. Left out,
  // the screen is checked as it is stored.
  expectedUpdatedAt?: Date | null
}

const couldNotBeChecked = () =>
  new EngineError("INVALID_STATE", screenCheckMessages.failed)

const assertStudent = (roles: InProject["roles"]) =>
  assertScreenStudent(roles.some(isStudentRole))

async function assertOpenScreen(
  transaction: Transaction,
  actor: string,
  { projectId, toolId }: CheckScreenInput
) {
  const refused = await writeRefusal(
    transaction,
    actor,
    { projectId, toolId },
    { hold: true }
  )

  if (refused !== undefined) {
    throw new EngineError("INVALID_STATE", refused)
  }

  // Also ensure the phase itself is open even if a future student role lacks write on a tool.
  const phase = await phaseOfTool(transaction, projectId, toolId, {
    hold: true,
  })

  if (phase?.state !== "open") {
    throw new EngineError("INVALID_STATE", screenCheckMessages.phaseNotOpen)
  }
}

type Started = {
  requestId: string
  recordId: string
  material: ScreenMaterial
}

// Transaction 1: locks the project, re-checks student role, open phase, plan and count,
// reads what will be sent, and records the request as running.
const start = (
  ctx: ActionContext,
  input: CheckScreenInput,
  resolved: ResolvedScreenAiCheck,
  model: string,
  now: Date
): Promise<Started> =>
  changeProject(
    { ctx, projectId: input.projectId, allows: () => true },
    async ({ transaction, actor, project, details, roles }) => {
      assertStudent(roles)
      await assertOpenScreen(transaction, actor, input)
      await assertPlanIncludes(transaction, details.workspaceId, "aiHelpers")

      const { recordId, updatedAt, screen, otherScreens } =
        await readScreenForCheck(transaction, {
          actor,
          project,
          rule: resolved.rule,
        })

      if (
        input.expectedUpdatedAt !== undefined &&
        input.expectedUpdatedAt?.getTime() !== updatedAt?.getTime()
      ) {
        throw new EngineError("INVALID_STATE", screenCheckMessages.stale)
      }

      const material = recordId
        ? materialOfScreen({ screen, otherScreens, rule: resolved.rule })
        : undefined

      if (!recordId || !material) {
        throw new EngineError(
          "INVALID_INPUT",
          screenCheckMessages.nothingFilled
        )
      }

      const requestId = await startScreenCheck(transaction, {
        projectId: project.id,
        toolId: input.toolId,
        askedBy: actor,
        model,
        now,
      })

      return { requestId, recordId, material }
    }
  )

// Transaction 2: re-checks role and open phase, ends the request, compares the answer
// with what is stored now, runs app findings, stores what is left and writes the audit line.
const store = (
  ctx: ActionContext,
  input: CheckScreenInput,
  resolved: ResolvedScreenAiCheck,
  { requestId, recordId, material }: Started,
  { answer, tokens }: Awaited<ReturnType<typeof askFor>>,
  model: string,
  now: Date
): Promise<number> =>
  changeProject(
    { ctx, projectId: input.projectId, allows: () => true },
    async ({ transaction, actor, project, roles }) => {
      assertStudent(roles)
      await assertOpenScreen(transaction, actor, input)

      const current = await readScreenForCheck(transaction, {
        actor,
        project,
        rule: resolved.rule,
      })

      if (current.recordId !== recordId) {
        throw projectNotFound()
      }

      // One that ran for more than 3 minutes was given up meanwhile.
      if (!(await endRequest(transaction, requestId, { tokens }))) {
        throw new AiError("timeout", tokens)
      }

      const nowSnapshot = snapshotOfScreen({
        screen: current.screen,
        otherScreens: current.otherScreens,
        rule: resolved.rule,
      })

      const earlier = await suggestionsOnRecord(transaction, recordId)
      const findings = resolved.rule.appFindings?.(nowSnapshot.sent) ?? []

      const checkedAi = checkedScreenSuggestions(answer, {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now: nowSnapshot,
        findings,
        earlier,
      })

      const checkedApp = newAppFindings(findings, earlier)
      const all = [...checkedAi, ...checkedApp]

      if (all.length === 0) {
        return 0
      }

      const stored = await transaction
        .insert(aiSuggestions)
        .values(
          all.map((each, place) => ({
            ...each,
            place,
            requestId,
            recordId,
            minutesId: null,
          }))
        )
        .returning()

      await writeAudit(
        transaction,
        { recordId, projectId: project.id, actor, action: "created", at: now },
        [
          {
            field: "suggestions",
            oldValue: null,
            newValue: {
              request: requestId,
              model,
              suggestions: stored.map(
                ({
                  id,
                  kind,
                  mode,
                  source,
                  tableKey,
                  rowId,
                  secondRowId,
                  cells,
                }) => {
                  const entry: JsonObject = {
                    id,
                    kind,
                    mode,
                    source,
                    table: tableKey,
                    row: rowId,
                    cells,
                  }

                  if (secondRowId !== null) {
                    entry.secondRow = secondRowId
                  }

                  return entry
                }
              ),
            },
          },
        ]
      )

      return stored.length
    }
  )

const askFor = (
  provider: AiProvider,
  resolved: ResolvedScreenAiCheck,
  { text, sent }: ScreenMaterial
) => {
  const { practice } = resolved.rule

  return provider.ask({
    instructions: instructionsForScreen(resolved.rule, resolved.kinds),
    text,
    schema: screenCheckSchema,
    ...(practice && { practice: () => ({ suggestions: practice(sent) }) }),
  })
}

// Runs an AI check on one screen. Nothing on the screen changes: every finding waits as a
// suggestion. No transaction is open while the AI reads.
export async function checkScreen({
  ctx,
  input,
  provider = currentAi(),
  checks,
  now = new Date(),
}: {
  ctx: ActionContext
  input: CheckScreenInput
  provider?: AiProvider
  // Optional workbook rules override (used in tests with made-up rules).
  checks?: readonly WorkbookAiCheck[]
  now?: Date
}): Promise<{ count: number }> {
  const opened = await openProject({
    ctx,
    input: { projectId: input.projectId },
  })

  assertStudent(opened.roles)

  const defined = getTool(input.toolId)

  const phase = phaseOfRoute(
    opened.project.serviceTrack,
    defined?.workbook ?? ""
  )

  if (!defined || !phase) {
    throw projectNotFound()
  }

  const resolved = screenAiCheckOf(input.toolId, checks)

  if (!provider || !resolved) {
    throw new EngineError("INVALID_STATE", screenCheckMessages.off)
  }

  const { model } = provider
  const started = await start(ctx, input, resolved, model, now)

  try {
    const answered = await askFor(provider, resolved, started.material)

    return {
      count: await store(ctx, input, resolved, started, answered, model, now),
    }
  } catch (error) {
    const failed = error instanceof AiError ? error : undefined
    // Phase closed meanwhile: the student hears that.
    const refused = isEngineError(error) ? error : undefined
    const failureCode = failed?.code ?? refused?.code.toLowerCase() ?? "fault"

    await endRequest(ctx.database, started.requestId, {
      failureCode,
      tokens: failed?.tokens,
    })
    // Never the error itself: it may quote the screen or the AI's answer.
    console.error(
      `An AI screen check gave no suggestions: ${failureCode} (${started.requestId})`
    )

    throw refused ?? couldNotBeChecked()
  }
}
