"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { ValidationError } from "@imhogen/engine/records/validate"
import type { SaveResult as AutosaveResult } from "@imhogen/ui/lib/use-autosave"
import { z } from "zod"

import { minutesForms } from "@/db/minutes-lists"
import { workbooks } from "@/db/workbook-list"
import type { Answer, MinutesList, ShownMinutes } from "@/lib/minutes/shown"
import { myContext } from "@/lib/projects"
import type { SaveResult } from "@/lib/run-change"
// The screens, which the record pick lists.
import "@/lib/tools"
import { createMinutes } from "@/server/minutes/create-minutes"
import { deleteMinutes } from "@/server/minutes/delete-minutes"
import {
  NoDraftError,
  StaleMinutesError,
} from "@/server/minutes/minutes-errors"
import { listMinutes, readMinutes } from "@/server/minutes/read-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"

// What the panel Meeting minutes asks and sends. Typed for callers, but checked again
// here: an action can be called by anyone. None reads the page behind the panel again,
// as nothing on it shows the minutes.

async function answer<Found>(
  ask: () => Promise<Found>
): Promise<Answer<Found>> {
  try {
    return { status: "found", found: await ask() }
  } catch (error) {
    if (!isEngineError(error)) {
      throw error
    }

    return { status: "refused", message: error.message }
  }
}

const listInput = z.object({
  projectId: z.string(),
  behind: z
    .object({
      workbook: z.string().optional(),
      toolId: z.string().optional(),
      page: z.string().optional(),
    })
    .optional(),
})

export async function listMinutesAction(
  input: z.input<typeof listInput>
): Promise<Answer<MinutesList>> {
  const ctx = await myContext()

  return answer(() => listMinutes({ ctx, input: listInput.parse(input) }))
}

const oneInput = z.object({ projectId: z.string(), minutesId: z.string() })

export async function readMinutesAction(
  input: z.input<typeof oneInput>
): Promise<Answer<ShownMinutes>> {
  const ctx = await myContext()

  return answer(() => readMinutes({ ctx, input: oneInput.parse(input) }))
}

const newInput = z.object({
  projectId: z.string(),
  workbook: z.enum(workbooks).nullable(),
  form: z.enum(minutesForms),
  zone: z.string().optional(),
})

export async function createMinutesAction(
  input: z.input<typeof newInput>
): Promise<Answer<{ id: string }>> {
  const ctx = await myContext()

  return answer(() => createMinutes({ ctx, input: newInput.parse(input) }))
}

const saveInput = oneInput.extend({
  values: z.record(z.string(), z.json()),
  expectedSavedAt: z.iso.datetime(),
})

export async function saveMinutesAction(
  input: z.input<typeof saveInput>
): Promise<AutosaveResult> {
  const ctx = await myContext()
  const parsed = saveInput.safeParse(input)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const { expectedSavedAt, ...rest } = parsed.data

  try {
    const { id, savedAt, givenIds } = await saveMinutes({
      ctx,
      input: { ...rest, expectedSavedAt: new Date(expectedSavedAt) },
    })

    return {
      status: "done",
      recordId: id,
      updatedAt: savedAt.toISOString(),
      givenIds,
    }
  } catch (error) {
    // Final meanwhile, they are read again too.
    if (error instanceof StaleMinutesError || error instanceof NoDraftError) {
      return { status: "stale" }
    }

    if (error instanceof ValidationError) {
      return { status: "invalid", errors: error.errors }
    }

    if (!isEngineError(error)) {
      throw error
    }

    return { status: "error", message: error.message }
  }
}

export async function deleteMinutesAction(
  input: z.input<typeof oneInput>
): Promise<SaveResult> {
  const ctx = await myContext()

  const done = await answer(() =>
    deleteMinutes({ ctx, input: oneInput.parse(input) })
  )

  return done.status === "found"
    ? { status: "saved" }
    : { status: "refused", message: done.message, errors: {} }
}
