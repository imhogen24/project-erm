"use server"

import { revalidatePath } from "next/cache"

import type { ContactFields, GroupFields } from "@/lib/group-fields"
import { refusalOf, type Refusal } from "@/lib/refusal"
import { requireSession } from "@/lib/session"
import type { LecturerFields, ListPersonFields } from "@/lib/supervisor-fields"
import { makeLecturer } from "@/server/accounts/make-lecturer"
import { getDatabase } from "@/server/database"
import { addContact, removeContact } from "@/server/supervisors/change-contacts"
import {
  addListPerson,
  removeListPerson,
} from "@/server/supervisors/change-list"
import { addGroup, changeGroup } from "@/server/supervisors/save-group"

export type SaveResult = { status: "saved" } | ({ status: "refused" } & Refusal)

// The person comes from the session, never from the caller, and each change
// checks on the server that they may make it: IMHOGEN's staff, or for a group's
// list its contacts too.
async function run(
  change: (ctx: {
    database: ReturnType<typeof getDatabase>
    actor: string
  }) => Promise<void>
): Promise<SaveResult> {
  const session = await requireSession()

  try {
    await change({ database: getDatabase(), actor: session.user.id })
  } catch (error) {
    const refusal = error instanceof Error ? refusalOf(error) : undefined

    if (!refusal) {
      throw error
    }

    return { status: "refused", ...refusal }
  }

  // The menu lists the departments and associations too.
  revalidatePath("/", "layout")

  return { status: "saved" }
}

export async function addGroupAction(input: GroupFields): Promise<SaveResult> {
  return run(async (ctx) => {
    await addGroup({ ctx, input })
  })
}

export async function changeGroupAction(
  groupId: string,
  input: GroupFields
): Promise<SaveResult> {
  return run((ctx) => changeGroup({ ctx, input: { ...input, groupId } }))
}

export async function addContactAction(
  groupId: string,
  input: ContactFields
): Promise<SaveResult> {
  return run((ctx) => addContact({ ctx, input: { ...input, groupId } }))
}

export async function removeContactAction(
  contactId: string
): Promise<SaveResult> {
  return run((ctx) => removeContact({ ctx, input: { contactId } }))
}

export async function addListPersonAction(
  groupId: string,
  input: ListPersonFields
): Promise<SaveResult> {
  return run((ctx) => addListPerson({ ctx, input: { ...input, groupId } }))
}

export async function removeListPersonAction(
  listPersonId: string
): Promise<SaveResult> {
  return run((ctx) => removeListPerson({ ctx, input: { listPersonId } }))
}

export async function makeLecturerAction(
  input: LecturerFields
): Promise<SaveResult> {
  return run((ctx) => makeLecturer({ ctx, input }))
}
