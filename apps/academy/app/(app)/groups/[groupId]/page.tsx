import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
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
import { SupervisorList } from "@/components/groups/supervisor-list"
import { ContactVouchers } from "@/components/vouchers/contact-vouchers"
import type { GroupFields } from "@/lib/group-fields"
import {
  ADD_CONTACT_ID,
  buttonAfter,
  groupName,
  groupPath,
  GROUPS_PATH,
  listNames,
  positionNames,
} from "@/lib/groups"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import type { Group } from "@/server/supervisors/groups-of"
import { openGroup } from "@/server/supervisors/read-groups"
import { listPeopleOf } from "@/server/supervisors/read-list"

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

async function enterGroup(groupId: string, search: string) {
  const session = await requireSession()
  const ctx = { database: getDatabase(), actor: session.user.id }

  try {
    const [opened, people] = await Promise.all([
      openGroup({ ctx, input: { groupId } }),
      listPeopleOf({ ctx, input: { groupId, search } }),
    ])

    return { ...opened, people }
  } catch (error) {
    if (isEngineError(error, "NOT_FOUND")) {
      notFound()
    }

    throw error
  }
}

const columns = ["SN", "Name", "Email", "Position", "Added"]

// One department or association with its contacts and the supervisors it knows.
// IMHOGEN's staff change all of it; its own contacts change only the list of
// supervisors; anyone else gets the 404.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const { groupId } = await params
  const { q } = await searchParams
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? ""

  const { group, canChange, contacts, people } = await enterGroup(
    groupId,
    search
  )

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
        toolbar={
          <ListSearch
            label={`Search ${listNames[group.kind].many}`}
            placeholder="Search by name or email"
            query={search}
          />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <ContactVouchers groupId={group.id} />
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
                          focusAfter={buttonAfter(
                            contacts,
                            index,
                            ADD_CONTACT_ID
                          )}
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
          <SupervisorList
            groupId={group.id}
            kind={group.kind}
            people={people}
            searched={search !== ""}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
