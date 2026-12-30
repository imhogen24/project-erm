import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  LookEntry,
  LookEntryAction,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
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

const columns = ["Code", "Name and used for", "Kind", "Updated"]

const widths = "minmax(5rem, 7rem) minmax(14rem, 1fr) max-content max-content"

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
    <LookPart
      title={TITLE}
      count={entries.length || undefined}
      action={mayWrite && <AddEntry workspaceId={workspaceId} />}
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
          columns={mayRemove ? [...columns, "Change"] : columns}
          widths={mayRemove ? `${widths} max-content` : widths}
        >
          {entries.map((entry, index) => (
            <LookEntry key={entry.id} className="look-coded">
              <LookEntryFact isLong isNone={entry.code === null}>
                {entry.code}
              </LookEntryFact>
              <LookEntryName under={entry.usedFor}>
                <OpenEntry entryId={entry.id} name={entry.name} />
              </LookEntryName>
              <LookEntryFact>{kindNames[entry.kind]}</LookEntryFact>
              <LookEntryFact>
                <span className="whitespace-nowrap tabular-nums">
                  {shownDay(entry.changedAt.toISOString().slice(0, 10))}
                </span>{" "}
                <span className="look-under-wide">{entry.changedBy}</span>
              </LookEntryFact>
              {mayRemove && (
                <LookEntryAction className="look-beside">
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
                </LookEntryAction>
              )}
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}
