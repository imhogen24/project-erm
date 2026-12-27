"use server"

import { isEngineError } from "@imhogen/engine/errors"
import {
  ValidationError,
  type FieldError,
} from "@imhogen/engine/records/validate"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { itemStatuses, signOffs } from "@/db/minutes-lists"
import { FILL_IN_FIRST } from "@/lib/minutes/complete"
import type { Answer, ProjectItems } from "@/lib/minutes/shown"
import { myContext } from "@/lib/projects"
import { refusalOf, type Refusal } from "@/lib/refusal"
import { runChange, type SaveResult } from "@/lib/run-change"
// The screens, whose records the minutes link to.
import "@/lib/tools"
import { approveMinutes } from "@/server/minutes/approve-minutes"
import { correctMinutes } from "@/server/minutes/correct-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { listItems } from "@/server/minutes/list-items"
import { SetMeanwhileError } from "@/server/minutes/minutes-errors"
import { setItemStatus, setSignOff } from "@/server/minutes/set-status"

// What the panel sends about minutes that are, or become, final. Typed for callers, but
// checked again here: an action can be called by anyone.

const one = z.object({ projectId: z.string(), minutesId: z.string() })

const finalizeInput = one.extend({ expectedSavedAt: z.iso.datetime() })

type Refused = { status: "refused" } & Refusal

// Undefined for an error that is a fault and not an answer.
function refusedWith(error: Error): Refused | undefined {
  const refusal = refusalOf(error)

  return refusal && { status: "refused", ...refusal }
}

export async function finalizeMinutesAction(
  input: z.input<typeof finalizeInput>
): Promise<{ status: "saved" } | (Refused & { marks?: FieldError[] })> {
  const ctx = await myContext()
  const { expectedSavedAt, ...rest } = finalizeInput.parse(input)

  try {
    await finalizeMinutes({
      ctx,
      input: { ...rest, expectedSavedAt: new Date(expectedSavedAt) },
    })

    revalidatePath(`/projects/${rest.projectId}/phases`, "layout")

    return { status: "saved" }
  } catch (error) {
    if (error instanceof ValidationError) {
      return {
        status: "refused",
        message: FILL_IN_FIRST,
        errors: {},
        marks: error.errors,
      }
    }

    const refused = error instanceof Error ? refusedWith(error) : undefined

    if (!refused) {
      throw error
    }

    return refused
  }
}

// Reads the page again too: the bell line that waited is read.
export async function approveMinutesAction(
  input: z.input<typeof one>
): Promise<SaveResult> {
  return runChange((ctx) => approveMinutes({ ctx, input: one.parse(input) }))
}

const correctionInput = one.extend({ text: z.string() })

export async function correctMinutesAction(
  input: z.input<typeof correctionInput>
): Promise<SaveResult> {
  const ctx = await myContext()

  try {
    await correctMinutes({ ctx, input: correctionInput.parse(input) })

    return { status: "saved" }
  } catch (error) {
    const refused = error instanceof Error ? refusedWith(error) : undefined

    if (!refused) {
      throw error
    }

    return refused
  }
}

// `now` is the answer somebody else gave meanwhile.
export type PickResult =
  { status: "saved" } | { status: "refused"; message: string; now?: string }

async function picked(change: () => Promise<void>): Promise<PickResult> {
  try {
    await change()

    return { status: "saved" }
  } catch (error) {
    if (!isEngineError(error)) {
      throw error
    }

    return {
      status: "refused",
      message: error.message,
      ...(error instanceof SetMeanwhileError && { now: error.now }),
    }
  }
}

const row = one.extend({ rowId: z.string() })

const statusInput = row.extend({
  value: z.enum(itemStatuses),
  seen: z.enum(itemStatuses),
})

export async function setItemStatusAction(
  input: z.input<typeof statusInput>
): Promise<PickResult> {
  const ctx = await myContext()
  const parsed = statusInput.parse(input)

  const result = await picked(() => setItemStatus({ ctx, input: parsed }))

  if (result.status === "saved") {
    revalidatePath(`/projects/${parsed.projectId}/phases`, "layout")
  }

  return result
}

const signOffInput = row.extend({
  value: z.enum(signOffs),
  seen: z.enum(signOffs),
})

export async function setSignOffAction(
  input: z.input<typeof signOffInput>
): Promise<PickResult> {
  const ctx = await myContext()
  const parsed = signOffInput.parse(input)

  const result = await picked(() => setSignOff({ ctx, input: parsed }))

  if (result.status === "saved") {
    revalidatePath(`/projects/${parsed.projectId}/phases`, "layout")
  }

  return result
}

export async function listItemsAction(input: {
  projectId: string
}): Promise<Answer<ProjectItems>> {
  const ctx = await myContext()

  try {
    return {
      status: "found",
      found: await listItems({
        ctx,
        input: z.object({ projectId: z.string() }).parse(input),
      }),
    }
  } catch (error) {
    if (!isEngineError(error)) {
      throw error
    }

    return { status: "refused", message: error.message }
  }
}
