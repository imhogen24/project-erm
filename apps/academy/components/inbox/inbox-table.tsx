"use client"

import Link from "next/link"
import { useEffect, useId, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { SavingSelect } from "@/components/minutes/saving-select"
import { Line } from "@/components/table-line"
import { useSend } from "@/components/use-send"
import { focusFirstOf } from "@/lib/focus"
import type { InboxAction, InboxRow } from "@/lib/inbox"
import { setTaskStatusAction, settleMentionAction } from "@/lib/inbox-actions"
import { itemStatuses } from "@/lib/minutes/steps"
import { INBOX_PATH } from "@/lib/project-paths"

const TITLE = "Waiting for you"

const TITLE_ID = "inbox-title"

const NO_BREAK = "\u00a0"

const actionId = (rowId: string) => `inbox-action-${rowId}`

// A row with its dates as people read them, worked out on the server.
export type ShownRow = Omit<InboxRow, "since" | "due"> & {
  since: { day: string; ago: string }
  due?: { day: string; isPassed: boolean }
}

function DoneButton({
  id,
  commentId,
  what,
  onLeave,
}: {
  id: string
  commentId: string
  what: string
  onLeave: () => void
}) {
  const errorId = useId()
  const { busy, message, send } = useSend()

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Button
        id={id}
        type="button"
        variant="secondary"
        className="w-fit"
        aria-label={`Done: ${what}`}
        aria-describedby={message ? errorId : undefined}
        // Off while it is sent, without losing the focus.
        aria-disabled={busy || undefined}
        onClick={async () => {
          if (!busy && (await send(() => settleMentionAction(commentId)))) {
            onLeave()
          }
        }}
      >
        Done
      </Button>
      {message && (
        // It breaks between its words, so it never widens the kept column over Due.
        <FieldError
          id={errorId}
          role="alert"
          className="w-min min-w-full text-sm"
        >
          {message}
        </FieldError>
      )}
    </div>
  )
}

type Task = Extract<InboxAction, { type: "status" }>

function StatusList({
  id,
  task,
  what,
  onLeave,
}: {
  id: string
  task: Task
  what: string
  onLeave: () => void
}) {
  const { status, projectId, minutesId, rowId } = task

  // What was picked, or what somebody else set meanwhile. Reading the page again gives a
  // new task, also when its status is the one it had, and that one counts.
  const [now, setNow] = useState<{ read: Task; status: Task["status"] }>()

  return (
    <SavingSelect
      id={id}
      label={`Status of ${what}`}
      value={now?.read === task ? now.status : status}
      options={itemStatuses}
      save={async (value, seen) => {
        const result = await setTaskStatusAction({
          projectId,
          minutesId,
          rowId,
          value,
          seen,
        })

        // Only what this person resolved leaves at once. When somebody else did, the
        // row stays with the message that says so.
        if (result.status === "saved" && value === "Resolved") {
          onLeave()
        }

        return result
      }}
      onSaved={(value) => setNow({ read: task, status: value })}
    />
  )
}

function Row({
  row: { id, what, path, text, project, from, since, due, action },
  number,
  onLeave,
}: {
  row: ShownRow
  number: number
  onLeave: () => void
}) {
  return (
    <DataRow>
      <DataCell label="SN">
        <span className="tabular-nums">{number}</span>
      </DataCell>
      <DataCell label="What" className="@xl:min-w-40">
        <Link
          href={path}
          className="w-fit [overflow-wrap:anywhere] underline underline-offset-4"
        >
          {what}
        </Link>
        {text && (
          <Line quiet typed className="line-clamp-3">
            {text}
          </Line>
        )}
      </DataCell>
      <DataCell label="Project">
        <Line>{project.name}</Line>
        <Line quiet className="whitespace-nowrap tabular-nums">
          {project.code}
        </Line>
      </DataCell>
      <DataCell label="From">
        <Line>{from ?? "-"}</Line>
      </DataCell>
      <DataCell label="Since">
        <Line className="whitespace-nowrap">{since.day}</Line>
        <Line quiet className="whitespace-nowrap">
          {since.ago}
        </Line>
      </DataCell>
      <DataCell label="Due">
        <Line className={due?.isPassed ? "text-destructive" : undefined}>
          {/* The year may go on to a second line, so on a laptop the column is in view
              beside the kept Action. */}
          {due?.day.replace(" ", NO_BREAK) ?? "-"}
          {due?.isPassed && <span className="sr-only"> (passed)</span>}
        </Line>
      </DataCell>
      <DataCell
        label="Action"
        // A card has no empty line for it.
        className={action ? undefined : "@max-xl:hidden"}
      >
        {action?.type === "done" && (
          <DoneButton
            id={actionId(id)}
            commentId={action.commentId}
            what={what}
            onLeave={onLeave}
          />
        )}
        {action?.type === "status" && (
          <StatusList
            id={actionId(id)}
            task={action}
            what={what}
            onLeave={onLeave}
          />
        )}
      </DataCell>
    </DataRow>
  )
}

// What waits for the person, of the kind that is chosen. A row leaves as soon as its
// work is saved, and the focus goes on to the action of the next one.
export function InboxTable({
  rows,
  isAnyWaiting,
}: {
  rows: ShownRow[]
  // Whether anything waits, of whatever kind.
  isAnyWaiting: boolean
}) {
  // Those that left since these rows were read. The next read no longer has them, and
  // one that came back is shown again.
  const [left, setLeft] = useState<{
    from: ShownRow[]
    ids: string[]
    // Where the focus goes on, the first that is still there.
    next: string[]
  }>()

  const gone = left?.from === rows ? left.ids : []
  const shown = rows.filter(({ id }) => !gone.includes(id))

  // Only once the row is gone from the page: until then its own control has the focus.
  useEffect(() => {
    if (left) {
      focusFirstOf(left.next)
    }
  }, [left])

  function leave(id: string) {
    const at = rows.findIndex((row) => row.id === id)

    setLeft((was) => ({
      from: rows,
      ids: [...(was?.from === rows ? was.ids : []), id],
      // Those that are gone, or have no action, are not on the page.
      next: [
        ...rows.slice(at + 1).map((row) => actionId(row.id)),
        ...rows
          .slice(0, at)
          .toReversed()
          .map((row) => actionId(row.id)),
        TITLE_ID,
      ],
    }))
  }

  return (
    <TableBox title={TITLE} titleId={TITLE_ID}>
      {shown.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          drawing={isAnyWaiting ? "bracket" : "flange"}
          title={
            isAnyWaiting
              ? "Nothing of this kind waits for you"
              : "Nothing waits for you"
          }
          action={
            isAnyWaiting && (
              <Button asChild variant="secondary">
                <Link href={INBOX_PATH} scroll={false}>
                  Show all
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          label={TITLE}
          columns={["SN", "What", "Project", "From", "Since", "Due", "Action"]}
          widths={widthsOf([
            "serial",
            "long",
            "text",
            "standard",
            "standard",
            "standard",
            "short",
          ])}
          keepsLast
        >
          {shown.map((row, index) => (
            <Row
              key={row.id}
              row={row}
              number={index + 1}
              onLeave={() => leave(row.id)}
            />
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
