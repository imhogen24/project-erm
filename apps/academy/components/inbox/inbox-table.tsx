"use client"

import {
  ArrowsClockwiseIcon,
  ArrowUUpLeftIcon,
  BookOpenIcon,
  ChatCircleIcon,
  CheckSquareIcon,
  ListChecksIcon,
  NotebookIcon,
  PencilSimpleIcon,
  SealCheckIcon,
  type Icon,
} from "@phosphor-icons/react"
import Link from "next/link"
import { useEffect, useId, useState, type ReactNode } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { taskRing } from "@/lib/states"
import { LookState } from "@/components/look/state"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListPair,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { SavingSelect } from "@/components/minutes/saving-select"
import { Line } from "@/components/table-line"
import { useSend } from "@/components/use-send"
import { focusFirstOf } from "@/lib/focus"
import type { InboxAction, InboxKind, InboxRow } from "@/lib/inbox"
import { setTaskStatusAction, settleMentionAction } from "@/lib/inbox-actions"
import { itemStatuses } from "@/lib/minutes/steps"
import { INBOX_PATH } from "@/lib/project-paths"

const TITLE = "Waiting for you"

const TITLE_ID = "inbox-title"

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
        <FieldError id={errorId} role="alert" className="max-w-52">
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
      ringOf={taskRing}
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

const kindIcons = {
  sent_back: ArrowUUpLeftIcon,
  open_for_change: PencilSimpleIcon,
  mark: ArrowsClockwiseIcon,
  change_request: ArrowsClockwiseIcon,
  checked_mark: ArrowsClockwiseIcon,
  phase: SealCheckIcon,
  thesis: BookOpenIcon,
  test_plan: ListChecksIcon,
  minutes: NotebookIcon,
  mention: ChatCircleIcon,
  task: CheckSquareIcon,
} as const satisfies Record<InboxKind, Icon>

// What is known of the thing by the kind of its row. A comment has no state, and that of a
// task is in the list that changes it.
const kindStates = {
  sent_back: <LookState kind="phase" is="sent_back" />,
  open_for_change: <LookState kind="phase" is="open_for_change" />,
  mark: <LookState kind="mark" is="to_check" />,
  change_request: <LookState kind="change" is="waiting" />,
  checked_mark: <LookState kind="mark" is="waiting" />,
  phase: <LookState kind="phase" is="in_review" />,
  thesis: <LookState kind="chapter_review" is="waiting" />,
  test_plan: <LookState kind="test_plan" is="waiting" />,
  minutes: <LookState kind="meeting_minutes" is="finalized" />,
  mention: undefined,
  task: undefined,
} as const satisfies Record<InboxKind, ReactNode>

// A comment that waits for an answer is lit, and what was written stands in a panel of its
// own, as a comment does beside its row. Everything else is quiet.
function Kind({ kind }: { kind: InboxKind }) {
  const Sign = kindIcons[kind]
  const isLit = kind === "mention"

  return (
    <span data-lit={isLit} className="look-kind">
      <Sign weight={isLit ? "fill" : "regular"} />
    </span>
  )
}

function Row({
  row: { id, kind, what, path, text, project, from, since, due, action },
  onLeave,
}: {
  row: ShownRow
  onLeave: () => void
}) {
  return (
    <LookListRow
      opens
      name={
        <LookListName label="What" lead={<Kind kind={kind} />}>
          <Link href={path} className="look-list-title stretched-link">
            {what}
          </Link>
          {text && (
            <span className={kind === "mention" ? "look-quote" : undefined}>
              <Line typed className="line-clamp-3">
                {text}
              </Line>
            </span>
          )}
        </LookListName>
      }
      state={<LookListState label="State">{kindStates[kind]}</LookListState>}
      facts={
        <>
          <LookListPair>
            <LookListFact label="Project">
              <span className="[overflow-wrap:anywhere]">
                <span className="text-(--text-body)">{project.name}</span>{" "}
                <span className="whitespace-nowrap tabular-nums">
                  {project.code}
                </span>
              </span>
            </LookListFact>
            <LookListFact label="From" says>
              {from && <Line>{from}</Line>}
            </LookListFact>
          </LookListPair>
          <LookListPair>
            <LookListFact label="Due" says>
              {due && (
                <span
                  className={
                    due.isPassed
                      ? "look-ink-wrong whitespace-nowrap"
                      : "whitespace-nowrap"
                  }
                >
                  {due.day}
                  {due.isPassed && <span className="sr-only"> (passed)</span>}
                </span>
              )}
            </LookListFact>
            <LookListFact label="Since">
              <span>
                <span className="whitespace-nowrap">{since.day}</span>,{" "}
                {since.ago}
              </span>
            </LookListFact>
          </LookListPair>
        </>
      }
      action={
        <LookListAction label="Action">
          {action?.type === "done" && (
            <DoneButton
              id={actionId(id)}
              commentId={action.commentId}
              what={what}
              onLeave={onLeave}
            />
          )}
          {action?.type === "status" && (
            <div className="w-44 max-w-full md:w-36">
              <StatusList
                id={actionId(id)}
                task={action}
                what={what}
                onLeave={onLeave}
              />
            </div>
          )}
        </LookListAction>
      }
    />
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
    <LookBlock title={TITLE} titleId={TITLE_ID} isTitleHidden>
      {shown.length === 0 ? (
        <EmptyState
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
        <LookList
          isBare
          label={TITLE}
          columns={{
            name: "What",
            state: "State",
            facts: ["Project", "From", "Due", "Since"],
            action: "Action",
          }}
          template="minmax(0, 1.5fr) minmax(0, 1fr) max-content max-content minmax(min-content, auto)"
        >
          {shown.map((row) => (
            <Row key={row.id} row={row} onLeave={() => leave(row.id)} />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
