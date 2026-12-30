import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { AddContact, RemoveContact } from "@/components/groups/contact-dialogs"
import { EditGroup } from "@/components/groups/group-forms"
import { SupervisorList } from "@/components/groups/supervisor-list"
import { LookBlock, LookNothing } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { Email } from "@/components/projects/team-cells"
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
            placeholder="Name or email"
            query={search}
          />
        }
      >
        <div className="look-page">
          <ContactVouchers groupId={group.id} />
          <LookBlock
            title="Contacts"
            count={contacts.length || undefined}
            foot={
              canChange && <AddContact groupId={group.id} kind={group.kind} />
            }
          >
            {contacts.length === 0 ? (
              <LookNothing
                title="No contacts yet"
                description={
                  canChange
                    ? "Press Add contact to list the first one."
                    : undefined
                }
              />
            ) : (
              <LookList
                label="Contacts"
                columns={{
                  name: "Name",
                  facts: ["Email", "Position", "Added"],
                  action: canChange ? "Remove" : undefined,
                }}
                template={`minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.8fr) 10rem ${canChange ? "max-content" : ""}`}
              >
                {contacts.map((contact, index) => (
                  <LookListRow
                    key={contact.id}
                    name={
                      <LookListName
                        label="Name"
                        lead={<LookFace name={contact.name} size="large" />}
                      >
                        <span className="look-list-title">{contact.name}</span>
                        {contact.howChecked && (
                          <span className="[overflow-wrap:anywhere]">
                            {contact.howChecked}
                          </span>
                        )}
                      </LookListName>
                    }
                    facts={
                      <>
                        <LookListFact label="Email">
                          <Email>{contact.email}</Email>
                          {!contact.hasAccount && (
                            <span className="text-(--text-body)">
                              Not signed up yet
                            </span>
                          )}
                        </LookListFact>
                        <LookListFact label="Position">
                          {positionNames[contact.position]}
                        </LookListFact>
                        <LookListFact label="Added" says>
                          <span className="whitespace-nowrap">
                            {shownDay(
                              contact.addedAt.toISOString().slice(0, 10)
                            )}
                          </span>
                          <span className="[overflow-wrap:anywhere]">
                            {contact.addedBy}
                          </span>
                        </LookListFact>
                      </>
                    }
                    action={
                      canChange && (
                        <LookListAction label="Remove">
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
                        </LookListAction>
                      )
                    }
                  />
                ))}
              </LookList>
            )}
          </LookBlock>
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
