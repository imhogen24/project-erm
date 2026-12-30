import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import {
  AddEntry,
  EditEntry,
  RemoveEntry,
} from "@/components/standards/entry-dialogs"
import { OpenEntry } from "@/components/standards/open-entry"
import { buttonAfter } from "@/lib/groups"
import {
  ADD_ENTRY_ID,
  SEE_PLANS_ID,
  type LibraryEntry,
} from "@/lib/own-standards"

const TITLE = "Standards and methods"

const kindNames = { standard: "Standard", method: "Method" }

const columns = {
  name: "Name and used for",
  facts: ["Code", "Kind", "Updated"],
}

const template = "minmax(14rem, 1fr) minmax(5rem, 7rem) max-content max-content"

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
    <LookBlock
      title={TITLE}
      count={entries.length || undefined}
      end={mayWrite && <AddEntry workspaceId={workspaceId} />}
    >
      {entries.length === 0 ? (
        <EmptyState
          size="inline"
          className="px-2 py-3"
          drawing="flange"
          title="No entries yet"
          description={
            mayWrite ? "Press Add entry to write the first one." : undefined
          }
        />
      ) : (
        <LookList
          label={TITLE}
          columns={mayRemove ? { ...columns, action: "Change" } : columns}
          template={mayRemove ? `${template} max-content` : template}
        >
          {entries.map((entry, index) => (
            <LookListRow
              key={entry.id}
              opens
              name={
                <LookListName label={columns.name}>
                  <OpenEntry entryId={entry.id} name={entry.name} />
                  <span className="[overflow-wrap:anywhere]">
                    {entry.usedFor}
                  </span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Code">
                    {entry.code !== null && (
                      <span className="[overflow-wrap:anywhere] tabular-nums">
                        {entry.code}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Kind">
                    {kindNames[entry.kind]}
                  </LookListFact>
                  <LookListFact label="Updated">
                    <span className="whitespace-nowrap tabular-nums">
                      {shownDay(entry.changedAt.toISOString().slice(0, 10))}
                    </span>
                    <span>{entry.changedBy}</span>
                  </LookListFact>
                </>
              }
              action={
                mayRemove && (
                  <LookListAction label="Change">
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
                  </LookListAction>
                )
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
