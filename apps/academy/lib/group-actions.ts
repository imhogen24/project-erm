"use server"

import type { ContactFields, GroupFields } from "@/lib/group-fields"
import { runChange, type SaveResult } from "@/lib/run-change"
import { addContact, removeContact } from "@/server/supervisors/change-contacts"
import { addGroup, changeGroup } from "@/server/supervisors/save-group"

// Each change checks on the server that they are IMHOGEN staff.

export async function addGroupAction(input: GroupFields): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await addGroup({ ctx, input })
  })
}

export async function changeGroupAction(
  groupId: string,
  input: GroupFields
): Promise<SaveResult> {
  return runChange((ctx) => changeGroup({ ctx, input: { ...input, groupId } }))
}

export async function addContactAction(
  groupId: string,
  input: ContactFields
): Promise<SaveResult> {
  return runChange((ctx) => addContact({ ctx, input: { ...input, groupId } }))
}

export async function removeContactAction(
  contactId: string
): Promise<SaveResult> {
  return runChange((ctx) => removeContact({ ctx, input: { contactId } }))
}
