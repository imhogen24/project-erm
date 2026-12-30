"use client"

import { CaretRightIcon, CheckIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"

import {
  CommentForm,
  type MentionablePerson,
} from "@imhogen/ui/components/comment-form"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Avatar, AvatarFallback } from "@imhogen/ui/components/ui/avatar"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@imhogen/ui/components/ui/collapsible"
import { initialsOf } from "@imhogen/engine/fields/initials"
import { mentionParts } from "@imhogen/engine/fields/mentions"
import { leaveCommentLink } from "@imhogen/ui/lib/use-comment-link"

type Result = { status: "done" } | { status: "error"; message: string }

export type ShownComment = {
  id: string
  authorName: string
  authorRole: string
  // What the author's face says, for an app with a rule of its own. Left out, the first
  // letters of the name.
  authorInitials?: string
  body: string
  // The names it mentions, as they stood when it was written.
  mentions: string[]
  // ISO time, so the server and the browser show the same.
  createdAt: string
}

// A row of a table that takes comments, and what the screen calls it.
export type ShownRow = {
  field: string
  key: string
  name: string
  table: string
}

export type ShownThread = ShownComment & {
  replies: ShownComment[]
  // The row it is about, or undefined for one about the whole screen. `isThere`
  // is false once the row was removed.
  row?: ShownRow & { isThere: boolean }
  resolved: boolean
  resolvedByName: string | null
}

type RoleTitles = Readonly<Partial<Record<string, string>>>

// What the comments of one screen need from its page, wherever they are drawn.
export type CommentSource = {
  recordId: string
  threads: ShownThread[]
  add: (values: {
    recordId: string
    body: string
    parentId?: string
    row?: { field: string; key: string }
  }) => Promise<Result>
  resolve: (values: { commentId: string }) => Promise<Result>
  // False for someone who only reads the comments: nothing to write in, and no
  // Reply or Resolve. The server checks it too.
  canWrite?: boolean
  // Each role's name in full, from the app definition, such as Project
  // Manager for PM. A role with none shows as itself.
  roleTitles: RoleTitles
  // Who can be mentioned with @, without the reader. Nobody when left out.
  mentionable?: readonly MentionablePerson[]
}

// What was typed and not sent yet, by the box it is in. Whoever keeps it decides how
// long it lasts.
export type Drafts = Readonly<Record<string, string>>

type SetDraft = (name: string, text: string | undefined) => void

export function useDrafts(): [Drafts, SetDraft] {
  const [drafts, setDrafts] = useState<Drafts>({})

  return [
    drafts,
    (name, text) =>
      setDrafts((all) =>
        text === undefined
          ? Object.fromEntries(
              Object.entries(all).filter(([each]) => each !== name)
            )
          : { ...all, [name]: text }
      ),
  ]
}

const replyTo = (threadId: string) => `reply:${threadId}`

export const isAbout = (thread: ShownThread, commentId: string) =>
  thread.id === commentId ||
  thread.replies.some((reply) => reply.id === commentId)

const NOT_SENT = "It was not sent. Try again."

// Ghana keeps UTC all year, so one zone serves everyone.
function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })
}

// Threads, the open ones first and then the resolved ones, each folded to one line,
// and the box for a new one. The box under a sheet has every thread of the screen
// (RecordComments), and the panel of a row only its own (RowComments).
export function CommentThreads({
  recordId,
  threads,
  add,
  resolve,
  canWrite = true,
  roleTitles,
  mentionable = [],
  row,
  drafts,
  setDraft,
  target,
  hasAddress = () => true,
  above,
}: CommentSource & {
  // The row a new comment is about, or the whole screen when left out.
  row?: ShownRow
  drafts: Drafts
  setDraft: SetDraft
  // The comment a link leads to. A resolved thread holding it starts open, and it
  // is scrolled to.
  target: string
  // Whether a thread's comments have their `id` here. A thread can be on the page
  // twice, and an `id` only once.
  hasAddress?: (thread: ShownThread) => boolean
  // What stands over a thread, such as the row it is about.
  above?: (thread: ShownThread) => ReactNode
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [problem, setProblem] = useState<{ at: string; message: string }>()
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const [followed, setFollowed] = useState<string>()
  const list = useRef<HTMLDivElement>(null)
  // Where the keyboard goes on once a step is done, as its button is gone or off.
  const next = useRef<string>(undefined)

  const newName = row ? `new:${row.field}:${row.key}` : "new"
  const linked = threads.find((thread) => isAbout(thread, target))
  const isTargetHere = linked !== undefined && hasAddress(linked)

  // A link unfolds its thread, which stays so when a refresh takes the comment out of the
  // address.
  if (linked?.id !== followed) {
    setFollowed(linked?.id)

    if (linked) {
      setOpened(new Set(opened).add(linked.id))
    }
  }

  useEffect(() => {
    if (isTargetHere) {
      requestAnimationFrame(() =>
        document.getElementById(`comment-${target}`)?.scrollIntoView()
      )
    }
  }, [target, isTargetHere])

  // Asked after every drawing, because what it waits for comes with the page's next
  // answer.
  useEffect(() => {
    if (!next.current || pending) {
      return
    }

    const at = document.activeElement

    // The person went on somewhere else meanwhile.
    if (
      at &&
      list.current &&
      !at.contains(list.current) &&
      !list.current.contains(at)
    ) {
      next.current = undefined

      return
    }

    const found = list.current?.querySelector<HTMLElement>(next.current)

    if (found) {
      found.focus()
      next.current = undefined
    }
  })

  function isOpen(threadId: string) {
    return opened.has(threadId)
  }

  function setOpen(threadId: string, isNowOpen: boolean) {
    const changed = new Set(opened)

    if (isNowOpen) {
      changed.add(threadId)
    } else {
      changed.delete(threadId)

      // Folded by hand, the linked thread stays so until a link is pressed again,
      // be it the same one.
      if (threadId === linked?.id) {
        leaveCommentLink()
      }
    }

    setOpened(changed)
  }

  // Sends one step. A refusal shows at the place it was sent from, and what was
  // typed stays.
  function run(
    at: string,
    send: () => Promise<Result>,
    focus: { done: string; refused: string },
    after?: () => void
  ) {
    setProblem(undefined)
    startTransition(async () => {
      // A lost connection throws.
      const result = await send().catch((): Result => ({
        status: "error",
        message: NOT_SENT,
      }))

      if (result.status === "error") {
        setProblem({ at, message: result.message })
        next.current = focus.refused

        return
      }

      after?.()
      next.current = focus.done
      router.refresh()
    })
  }

  function write(name: string, text: string | undefined) {
    setDraft(name, text)

    if (problem?.at === name) {
      setProblem(undefined)
    }
  }

  const said = (at: string) =>
    problem?.at === at ? problem.message : undefined

  const boxOf = (name: string) => `[data-comment-box="${CSS.escape(name)}"]`

  function sendReply(threadId: string) {
    const name = replyTo(threadId)
    const body = drafts[name] ?? ""

    run(
      name,
      () => add({ recordId, body, parentId: threadId }),
      { done: `[data-reply-to="${threadId}"]`, refused: boxOf(name) },
      () => setDraft(name, undefined)
    )
  }

  function sendNew() {
    run(
      newName,
      () =>
        add({
          recordId,
          body: drafts[newName] ?? "",
          ...(row && { row: { field: row.field, key: row.key } }),
        }),
      { done: boxOf(newName), refused: boxOf(newName) },
      () => setDraft(newName, undefined)
    )
  }

  const view = (thread: ShownThread, isWritable: boolean) => {
    const name = replyTo(thread.id)

    return (
      <ThreadView
        thread={thread}
        hasAddress={hasAddress(thread)}
        pending={pending}
        roleTitles={roleTitles}
        writing={
          isWritable
            ? {
                people: mentionable,
                name,
                reply: drafts[name],
                problem: said(name),
                onChange: (text) => write(name, text),
                onCancel: () => {
                  write(name, undefined)
                  next.current = `[data-reply-to="${thread.id}"]`
                },
                onSend: () => sendReply(thread.id),
                notResolved: said(`resolve:${thread.id}`),
                onResolve: () =>
                  run(
                    `resolve:${thread.id}`,
                    () => resolve({ commentId: thread.id }),
                    {
                      done: `[data-resolved="${thread.id}"]`,
                      refused: `[data-resolve="${thread.id}"]`,
                    }
                  ),
              }
            : undefined
        }
      />
    )
  }

  const open = threads.filter((thread) => !thread.resolved)
  const resolved = threads.filter((thread) => thread.resolved)

  return (
    <div ref={list} className="flex flex-col gap-6 px-4 py-4">
      {threads.length === 0 && (
        <EmptyState
          size="inline"
          title="No comments yet"
          description={canWrite ? "Write the first one below." : undefined}
        />
      )}
      {open.length > 0 && (
        <ul className="flex flex-col gap-6">
          {open.map((thread) => (
            <li key={thread.id}>
              {above?.(thread)}
              {view(thread, canWrite)}
            </li>
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <ul className="flex flex-col gap-2">
          {resolved.map((thread) => (
            <li key={thread.id}>
              {above?.(thread)}
              <Collapsible
                open={isOpen(thread.id)}
                onOpenChange={(isNowOpen) => setOpen(thread.id, isNowOpen)}
              >
                <CollapsibleTrigger
                  data-resolved={thread.id}
                  className="group inset-row flex w-full min-w-0 items-center gap-2 text-left text-sm text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <CaretRightIcon
                    aria-hidden
                    className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
                  />
                  <CheckIcon aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    Resolved
                    {thread.resolvedByName &&
                      ` by ${thread.resolvedByName}`}: {thread.body}
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                  {view(thread, false)}
                </CollapsibleContent>
              </Collapsible>
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <CommentForm
          label="Add a comment"
          name={newName}
          value={drafts[newName] ?? ""}
          rows={3}
          people={mentionable}
          pending={pending}
          problem={said(newName)}
          className="flex flex-col gap-3 border-t border-foreground/20 pt-4"
          onChange={(text) => write(newName, text)}
          onSend={sendNew}
        >
          {(mention, canSend) => (
            <div className="flex items-center gap-3 max-sm:flex-wrap sm:self-end">
              {mention}
              <Button
                type="submit"
                size="lg"
                disabled={!canSend}
                className="h-12 flex-1 px-8 text-base sm:flex-none"
              >
                Comment
              </Button>
            </div>
          )}
        </CommentForm>
      )}
    </div>
  )
}

function CommentView({
  comment,
  hasAddress,
  roleTitles,
}: {
  comment: ShownComment
  hasAddress: boolean
  roleTitles: RoleTitles
}) {
  return (
    <article
      id={hasAddress ? `comment-${comment.id}` : undefined}
      aria-label={`Comment by ${comment.authorName}`}
      className="flex scroll-mt-48 gap-3"
    >
      <Avatar className="size-9 shrink-0">
        <AvatarFallback className="avatar-soft text-xs">
          {comment.authorInitials ?? initialsOf(comment.authorName)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{comment.authorName}</span>
          <span className="text-muted-foreground">
            {roleTitles[comment.authorRole] ?? comment.authorRole}
          </span>
          <time
            dateTime={comment.createdAt}
            className="text-xs text-muted-foreground"
          >
            {when(comment.createdAt)}
          </time>
        </p>
        <p className="text-sm break-words whitespace-pre-wrap">
          {mentionParts(comment.body, comment.mentions).map((part, index) =>
            part.isMention ? (
              <span key={index} className="font-medium text-foreground">
                {part.text}
              </span>
            ) : (
              <Fragment key={index}>{part.text}</Fragment>
            )
          )}
        </p>
      </div>
    </article>
  )
}

// A comment, its replies indented under it, and, while it is open, Reply and
// Resolve.
function ThreadView({
  thread,
  hasAddress,
  pending,
  roleTitles,
  writing,
}: {
  thread: ShownThread
  hasAddress: boolean
  pending: boolean
  roleTitles: RoleTitles
  // Left out for a resolved thread, and for someone who only reads.
  writing?: {
    people: readonly MentionablePerson[]
    name: string
    // What is typed so far, or undefined while nobody replies.
    reply: string | undefined
    problem?: string
    onChange: (text: string) => void
    onCancel: () => void
    onSend: () => void
    notResolved?: string
    onResolve: () => void
  }
}) {
  return (
    <div className="flex flex-col gap-3">
      <CommentView
        comment={thread}
        hasAddress={hasAddress}
        roleTitles={roleTitles}
      />
      {thread.replies.length > 0 && (
        <ul className="ml-12 flex flex-col gap-3">
          {thread.replies.map((each) => (
            <li key={each.id} className="inset-row">
              <CommentView
                comment={each}
                hasAddress={hasAddress}
                roleTitles={roleTitles}
              />
            </li>
          ))}
        </ul>
      )}
      {writing && (
        <div className="ml-12 flex flex-col gap-3">
          {writing.reply !== undefined ? (
            <CommentForm
              label={`Reply to ${thread.authorName}`}
              name={writing.name}
              value={writing.reply}
              rows={2}
              people={writing.people}
              pending={pending}
              problem={writing.problem}
              // Asked for with Reply, so it starts empty. One left unsent is there
              // from the start, and takes no focus.
              autoFocus={writing.reply === ""}
              className="flex flex-col gap-3"
              onChange={writing.onChange}
              onSend={writing.onSend}
            >
              {(mention, canSend) => (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={!canSend}>
                    Send reply
                  </Button>
                  {mention}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={writing.onCancel}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </CommentForm>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                data-reply-to={thread.id}
                aria-label={`Reply to ${thread.authorName}`}
                onClick={() => writing.onChange("")}
              >
                Reply
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                data-resolve={thread.id}
                onClick={writing.onResolve}
              >
                Resolve
              </Button>
            </div>
          )}
          {writing.notResolved && (
            <p role="alert" className="text-sm text-destructive">
              {writing.notResolved}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
