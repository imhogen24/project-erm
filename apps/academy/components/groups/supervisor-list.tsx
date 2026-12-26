import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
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
    <TableBox title={title}>
      {people.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          drawing={searched ? "bracket" : "flange"}
          title={searched ? "Nobody matches the search" : `No ${many} yet`}
          description={
            searched ? undefined : `Press Add ${one} to start the list.`
          }
        />
      ) : (
        <DataTable
          label={title}
          columns={["SN", "Name", "Email", "Phone", "Added", ""]}
          widths={widthsOf([
            "serial",
            "text",
            "long",
            "short",
            "standard",
            "action",
          ])}
        >
          {people.map((person, index) => (
            <DataRow key={person.id}>
              <DataCell label="SN">
                <span className="tabular-nums">{index + 1}</span>
              </DataCell>
              <DataCell label="Name">
                <span className="[overflow-wrap:anywhere]">{person.name}</span>
                <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                  {person.title}
                </span>
              </DataCell>
              <DataCell label="Email">
                <span className="[overflow-wrap:anywhere]">{person.email}</span>
                {person.isOtherEmail && (
                  <span className="text-sm text-muted-foreground">
                    Other email
                  </span>
                )}
              </DataCell>
              <DataCell label="Phone">
                <span className="tabular-nums">{person.phone ?? "-"}</span>
              </DataCell>
              <DataCell label="Added">
                <span className="whitespace-nowrap">
                  {shownDay(person.addedAt.toISOString().slice(0, 10))}
                </span>
                <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                  {person.addedBy}
                </span>
              </DataCell>
              <DataCell label="Remove" className="@xl:items-center">
                <RemoveListPerson
                  listPersonId={person.id}
                  name={person.name}
                  focusAfter={buttonAfter(people, index, ADD_LIST_PERSON_ID)}
                />
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
      <div className="border-t border-foreground/20 p-4">
        <AddListPerson groupId={groupId} kind={kind} />
      </div>
    </TableBox>
  )
}
