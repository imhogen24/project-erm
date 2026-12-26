"use server"

import type { ContactFields, GroupFields } from "@/lib/group-fields"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { LecturerFields, ListPersonFields } from "@/lib/supervisor-fields"
import { makeLecturer } from "@/server/accounts/make-lecturer"
import { addContact, removeContact } from "@/server/supervisors/change-contacts"
import {
  addListPerson,
  removeListPerson,
} from "@/server/supervisors/change-list"
import { addGroup, changeGroup } from "@/server/supervisors/save-group"

// Each change checks on the server that the person may make it: IMHOGEN's staff,
// or for a group's list its contacts too.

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

export async function addListPersonAction(
  groupId: string,
  input: ListPersonFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    addListPerson({ ctx, input: { ...input, groupId } })
  )
}

export async function removeListPersonAction(
  listPersonId: string
): Promise<SaveResult> {
  return runChange((ctx) => removeListPerson({ ctx, input: { listPersonId } }))
}

export async function makeLecturerAction(
  input: LecturerFields
): Promise<SaveResult> {
  return runChange((ctx) => makeLecturer({ ctx, input }))
}
