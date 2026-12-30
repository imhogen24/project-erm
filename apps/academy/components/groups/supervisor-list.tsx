import { shownDay } from "@imhogen/engine/fields/shown-day"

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
import {
  ADD_LIST_PERSON_ID,
  buttonAfter,
  listNames,
  type ListedPerson,
  type SupervisorGroupKind,
} from "@/lib/groups"

import { AddListPerson, RemoveListPerson } from "./list-dialogs"

// The lecturers of a department, or the outside experts of an association, who
// are confirmed at once. Whoever opens the page may add and remove them.
export function SupervisorList({
  groupId,
  kind,
  people,
  searched,
}: {
  groupId: string
  kind: SupervisorGroupKind
  people: ListedPerson[]
  searched: boolean
}) {
  const { title, one, many } = listNames[kind]

  return (
    <LookBlock
      title={title}
      count={people.length || undefined}
      foot={<AddListPerson groupId={groupId} kind={kind} />}
    >
      {people.length === 0 ? (
        <LookNothing
          title={searched ? "Nobody matches the search" : `No ${many} yet`}
          description={
            searched ? undefined : `Press Add ${one} to start the list.`
          }
        />
      ) : (
        <LookList
          label={title}
          columns={{
            name: "Name",
            facts: ["Email", "Phone", "Added"],
            action: "Remove",
          }}
          template="minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.8fr) 10rem max-content"
        >
          {people.map((person, index) => (
            <LookListRow
              key={person.id}
              name={
                <LookListName
                  label="Name"
                  lead={<LookFace name={person.name} size="large" />}
                >
                  <span className="look-list-title">{person.name}</span>
                  <span className="[overflow-wrap:anywhere]">
                    {person.title}
                  </span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Email">
                    <Email>{person.email}</Email>
                    {person.isOtherEmail && (
                      <span className="text-(--text-body)">Other email</span>
                    )}
                  </LookListFact>
                  <LookListFact label="Phone">
                    {person.phone && (
                      <span className="tabular-nums">{person.phone}</span>
                    )}
                  </LookListFact>
                  <LookListFact label="Added" says>
                    <span className="whitespace-nowrap">
                      {shownDay(person.addedAt.toISOString().slice(0, 10))}
                    </span>
                    <span className="[overflow-wrap:anywhere]">
                      {person.addedBy}
                    </span>
                  </LookListFact>
                </>
              }
              action={
                <LookListAction label="Remove">
                  <RemoveListPerson
                    listPersonId={person.id}
                    name={person.name}
                    focusAfter={buttonAfter(people, index, ADD_LIST_PERSON_ID)}
                  />
                </LookListAction>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
