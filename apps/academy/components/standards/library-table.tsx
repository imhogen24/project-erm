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
  AddEntry,
  EditEntry,
  RemoveEntry,
} from "@/components/standards/entry-dialogs"
import { OpenEntry } from "@/components/standards/open-entry"
import { Line } from "@/components/table-line"
import { buttonAfter } from "@/lib/groups"
import {
  ADD_ENTRY_ID,
  SEE_PLANS_ID,
  type LibraryEntry,
} from "@/lib/own-standards"

const TITLE = "Standards and methods"

const kindNames = { standard: "Standard", method: "Method" }

const columns = ["Code", "Name", "Kind", "Used for", "Updated"]

const widths = ["standard", "text", "short", "long", "standard"] as const

// A workspace's own entries. Everybody in it reads them. Its owner adds and edits them
// while the plan includes the library, and can always remove one.
export function LibraryTable({
  workspaceId,
  entries,
  mayWrite,
  mayRemove,
}: {
  workspaceId: string
  entries: LibraryEntry[]
  mayWrite: boolean
  mayRemove: boolean
}) {
  return (
    <TableBox title={TITLE}>
      {entries.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          drawing="flange"
          title="No entries yet"
          description={
            mayWrite ? "Press Add entry to write the first one." : undefined
          }
        />
      ) : (
        <DataTable
          label={TITLE}
          columns={mayRemove ? [...columns, ""] : columns}
          widths={[
            widthsOf(widths),
            // Room for the two buttons side by side.
            ...(mayRemove ? ["max-content"] : []),
          ].join(" ")}
          keepsLast={mayRemove}
        >
          {entries.map((entry, index) => (
            <DataRow key={entry.id}>
              <DataCell label="Code">
                <Line typed>{entry.code ?? "-"}</Line>
              </DataCell>
              <DataCell label="Name">
                <OpenEntry entryId={entry.id} name={entry.name} />
              </DataCell>
              <DataCell label="Kind">
                <Line>{kindNames[entry.kind]}</Line>
              </DataCell>
              <DataCell label="Used for">
                <Line typed>{entry.usedFor}</Line>
              </DataCell>
              <DataCell label="Updated">
                <span className="whitespace-nowrap">
                  {shownDay(entry.changedAt.toISOString().slice(0, 10))}
                </span>
                <Line quiet typed>
                  {entry.changedBy}
                </Line>
              </DataCell>
              {mayRemove && (
                <DataCell label="Change">
                  <span className="flex gap-1">
                    {mayWrite && (
                      <EditEntry workspaceId={workspaceId} entry={entry} />
                    )}
                    <RemoveEntry
                      workspaceId={workspaceId}
                      entry={{
                        id: entry.id,
                        code: entry.code,
                        name: entry.name,
                      }}
                      focusAfter={buttonAfter(
                        entries,
                        index,
                        mayWrite ? ADD_ENTRY_ID : SEE_PLANS_ID
                      )}
                    />
                  </span>
                </DataCell>
              )}
            </DataRow>
          ))}
        </DataTable>
      )}
      {mayWrite && (
        <div className="border-t border-foreground/20 p-4">
          <AddEntry workspaceId={workspaceId} />
        </div>
      )}
    </TableBox>
  )
}
