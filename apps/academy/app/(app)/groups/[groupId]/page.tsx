import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { AddContact, RemoveContact } from "@/components/groups/contact-dialogs"
import { EditGroup } from "@/components/groups/group-forms"
import type { GroupFields } from "@/lib/group-fields"
import {
  ADD_CONTACT_ID,
  groupName,
  groupPath,
  GROUPS_PATH,
  positionNames,
  removeContactId,
} from "@/lib/groups"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import type { Group } from "@/server/supervisors/groups-of"
import { openGroup, type OpenedContact } from "@/server/supervisors/read-groups"

// The group as its dialog fills it in.
function fieldsOf(group: Group): GroupFields {
  return group.kind === "department"
    ? {
        kind: "department",
        university: group.university ?? "",
        department: group.department ?? "",
        emailDomains: group.emailDomains.join(", "),
      }
    : { kind: "association", name: group.name ?? "" }
}

async function enterGroup(groupId: string) {
  const session = await requireSession()

  try {
    return await openGroup({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: { groupId },
    })
  } catch (error) {
    if (isEngineError(error, "NOT_FOUND")) {
      notFound()
    }

    throw error
  }
}

// Where the keyboard goes on once a contact is removed: the next one's bin, or
// the one before for the last, or Add contact when none is left.
function buttonAfter(contacts: OpenedContact[], index: number): string {
  const near = contacts[index + 1] ?? contacts[index - 1]

  return near ? removeContactId(near.id) : ADD_CONTACT_ID
}

const columns = ["SN", "Name", "Email", "Position", "Added"]

// One department or association with its contacts. IMHOGEN's staff change it;
// its own contacts read it; anyone else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>
}) {
  const { groupId } = await params
  const { group, canChange, contacts } = await enterGroup(groupId)
  const name = groupName(group)

  return (
    <AppFrame current={canChange ? GROUPS_PATH : groupPath(group.id)}>
      <PageSheet
        above={
          canChange && (
            <BackLink href={GROUPS_PATH}>Departments and associations</BackLink>
          )
        }
        title={name}
        below={
          group.kind === "department" && (
            <div className="flex flex-col gap-1 text-sm [overflow-wrap:anywhere] text-muted-foreground">
              <p>{group.university}</p>
              <p>Email domains: {group.emailDomains.join(", ")}</p>
            </div>
          )
        }
        actions={
          canChange && <EditGroup groupId={group.id} group={fieldsOf(group)} />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Contacts">
            {contacts.length === 0 ? (
              <EmptyState
                size="inline"
                className="p-4"
                title="No contacts yet"
                description="Press Add contact to list the first one."
              />
            ) : (
              <DataTable
                label="Contacts"
                columns={canChange ? [...columns, ""] : columns}
                widths={widthsOf([
                  "serial",
                  "text",
                  "long",
                  "standard",
                  "standard",
                  ...(canChange ? (["action"] as const) : []),
                ])}
              >
                {contacts.map((contact, index) => (
                  <DataRow key={contact.id}>
                    <DataCell label="SN">
                      <span className="tabular-nums">{index + 1}</span>
                    </DataCell>
                    <DataCell label="Name">
                      <span className="[overflow-wrap:anywhere]">
                        {contact.name}
                      </span>
                      {contact.howChecked && (
                        <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                          {contact.howChecked}
                        </span>
                      )}
                    </DataCell>
                    <DataCell label="Email">
                      <span className="[overflow-wrap:anywhere]">
                        {contact.email}
                      </span>
                      {!contact.hasAccount && (
                        <span className="text-sm text-muted-foreground">
                          Not signed up yet
                        </span>
                      )}
                    </DataCell>
                    <DataCell label="Position">
                      <span>{positionNames[contact.position]}</span>
                    </DataCell>
                    <DataCell label="Added">
                      <span className="whitespace-nowrap">
                        {shownDay(contact.addedAt.toISOString().slice(0, 10))}
                      </span>
                      <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                        {contact.addedBy}
                      </span>
                    </DataCell>
                    {canChange && (
                      <DataCell label="Remove" className="@xl:items-center">
                        <RemoveContact
                          contactId={contact.id}
                          name={contact.name}
                          group={name}
                          focusAfter={buttonAfter(contacts, index)}
                        />
                      </DataCell>
                    )}
                  </DataRow>
                ))}
              </DataTable>
            )}
            {canChange && (
              <div className="border-t border-foreground/20 p-4">
                <AddContact groupId={group.id} kind={group.kind} />
              </div>
            )}
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
