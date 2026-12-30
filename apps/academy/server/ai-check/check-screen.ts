import { isDeepStrictEqual } from "node:util"

import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import { getTool } from "@imhogen/engine/tools/registry"

import { aiSuggestions } from "@/db/schema"
import {
  otherHeldKey,
  screenCheckMessages,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { phaseOfRoute } from "@/lib/project-routes"
import { AiError, type AiTokens } from "@/server/ai/ai-error"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { endRequest } from "@/server/ai/requests"
import { startScreenCheck } from "@/server/ai/screen-requests"
import { decide, suggestionsOnRecord } from "@/server/ai/suggestions"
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

import { checkedScreenSuggestions, newAppFindings } from "./checks"
import {
  materialOfScreen,
  snapshotOfScreen,
  type ScreenMaterial,
} from "./material"
import { readScreenForCheck } from "./read-screen"
import {
  gridCheckSchema,
  gridWarningCheckSchema,
  instructionsForScreen,
  screenCheckSchema,
  warningCheckSchema,
  type ScreenAiAnswer,
  type WarningAdvice,
} from "./schema"
import {
  askedWarnings,
  checkedWarnings,
  reportedWarnings,
  type AskedWarnings,
} from "./warnings"

export type CheckScreenInput = {
  projectId: string
  toolId: string
  // When the copy on the asking page was saved, null for one with no record yet. Left out,
  // the screen is checked as it is stored.
  expectedUpdatedAt?: Date | null
}

const couldNotBeChecked = () =>
  new EngineError("INVALID_STATE", screenCheckMessages.failed)

export function assertStudent(roles: InProject["roles"]) {
  if (!roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", screenCheckMessages.onlyStudents)
  }
}

export async function assertOpenScreen(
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
  warnings: AskedWarnings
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

      const { recordId, updatedAt, screen, around, otherScreens } =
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
        ? materialOfScreen({
            screen,
            otherScreens,
            rule: resolved.rule,
            around,
          })
        : undefined

      if (!recordId || !material) {
        throw new EngineError(
          "INVALID_INPUT",
          screenCheckMessages.nothingFilled
        )
      }

      const { tool, values } = screen
      const found = resolved.rule.warnings?.find({ values, around }) ?? []

      const reported = reportedWarnings(
        found,
        await suggestionsOnRecord(transaction, recordId)
      )

      const warnings = askedWarnings(reported, {
        kinds: resolved.kinds,
        material,
        values,
        tool,
      })

      const requestId = await startScreenCheck(transaction, {
        projectId: project.id,
        toolId: input.toolId,
        askedBy: actor,
        model,
        now,
      })

      return { requestId, recordId, material, warnings }
    }
  )

// Transaction 2: re-checks role and open phase, ends the request, compares the answer
// with what is stored now, runs app findings, stores what is left and writes the audit line.
const store = (
  ctx: ActionContext,
  input: CheckScreenInput,
  resolved: ResolvedScreenAiCheck,
  { requestId, recordId, material, warnings: asked }: Started,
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

      const onRecord = await suggestionsOnRecord(transaction, recordId)
      const earlier = onRecord.filter(({ warningKey }) => warningKey === null)
      const { tool, values } = current.screen

      const failing =
        resolved.rule.warnings?.find({ values, around: current.around }) ?? []

      const warnings = checkedWarnings(answer.advice ?? [], {
        warnings: reportedWarnings(failing, onRecord),
        asked,
        refusedWords: resolved.rule.refusedWords,
        values,
        tool,
      })

      // Every warning is stored anew, so one that passes now waits no longer.
      for (const { id, warningKey, state } of onRecord) {
        if (warningKey !== null && state === "pending") {
          await decide(transaction, { id, by: actor, now }, { state: "lapsed" })
        }
      }

      // Lapse waiting AI notes whose referenced values on other screens have changed.
      const lapsedIds = new Set<string>()
      const { restsOn } = resolved.rule

      if (restsOn) {
        const otherPrefix = otherHeldKey("")

        for (const entry of earlier) {
          if (
            entry.source !== "ai" ||
            entry.state !== "pending" ||
            entry.mode !== "note" ||
            entry.kind === null ||
            entry.reason === null
          ) {
            continue
          }

          const storedOther = Object.fromEntries(
            Object.entries(entry.held).flatMap(([key, value]) =>
              key.startsWith(otherPrefix)
                ? [[key.slice(otherPrefix.length), value]]
                : []
            )
          )

          const currentOther =
            restsOn[entry.kind]?.elsewhere?.(
              { rowId: entry.rowId, reason: entry.reason },
              nowSnapshot.sent
            ) ?? {}

          if (!isDeepStrictEqual(storedOther, currentOther)) {
            await decide(
              transaction,
              { id: entry.id, by: actor, now },
              { state: "lapsed" }
            )
            lapsedIds.add(entry.id)
          }
        }
      }

      const activeEarlier = earlier.filter(({ id }) => !lapsedIds.has(id))
      const findings = resolved.rule.appFindings?.(nowSnapshot.sent) ?? []

      const checkedAi = checkedScreenSuggestions(answer, {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now: nowSnapshot,
        findings,
        earlier: activeEarlier,
        warnings: failing,
      })

      const checkedApp = newAppFindings(findings, activeEarlier)
      const all = [...warnings, ...checkedAi, ...checkedApp]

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
                  secondTableKey,
                  itemId,
                  cells,
                  warningKey,
                  reason,
                  advice,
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

                  if (warningKey === null && itemId !== null) {
                    entry.item = itemId
                  }

                  if (warningKey === null && secondTableKey !== null) {
                    entry.secondTable = secondTableKey
                  }

                  if (warningKey !== null) {
                    entry.key = warningKey
                    entry.reason = reason
                    entry.advice = advice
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

async function askFor(
  provider: AiProvider,
  { rule, kinds }: ResolvedScreenAiCheck,
  { material, warnings }: Started
): Promise<{
  answer: ScreenAiAnswer & { advice?: WarningAdvice[] }
  tokens: AiTokens
}> {
  // Neither a warning to advise on nor a kind to look for.
  if (rule.kinds.length === 0 && warnings.text === "") {
    return {
      answer: { suggestions: [] },
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  }

  const asked = {
    instructions: instructionsForScreen(rule, kinds),
    text: [material.text, warnings.text]
      .filter((part) => part !== "")
      .join("\n\n"),
  }

  const { practice } = rule

  if (rule.warnings) {
    return provider.ask({
      ...asked,
      schema: rule.grids ? gridWarningCheckSchema : warningCheckSchema,
      ...(practice && {
        practice: () => ({
          suggestions: practice(material.sent),
          advice: [...warnings.asked.values()].map(({ key }) => ({
            key,
            advice: `Practice advice: look at ${key} again.`,
          })),
        }),
      }),
    })
  }

  return provider.ask({
    ...asked,
    schema: rule.grids ? gridCheckSchema : screenCheckSchema,
    ...(practice && {
      practice: () => ({ suggestions: practice(material.sent) }),
    }),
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
    const answered = await askFor(provider, resolved, started)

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
