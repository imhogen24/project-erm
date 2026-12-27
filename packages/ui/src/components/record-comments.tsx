"use client"

import {
  CommentThreads,
  useDrafts,
  type CommentSource,
  type ShownThread,
} from "@imhogen/ui/components/comment-threads"
import { useRowComments } from "@imhogen/ui/components/row-comments"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { useCommentLink } from "@imhogen/ui/lib/use-comment-link"

// The comments the team writes about a tool at any stage, under its sheet.
// A comment can be answered, and resolved once it is dealt with; a resolved
// thread folds to one line and opens again to be read. A thread on one row of a
// table is here too, under a line that names the row. The client never gets
// this section.
export function RecordComments(source: CommentSource) {
  const [drafts, setDraft] = useDrafts()
  const target = useCommentLink()

  return (
    <div data-comments tabIndex={-1} className="outline-none">
      <TableBox title="Comments">
        <CommentThreads
          {...source}
          drafts={drafts}
          setDraft={setDraft}
          target={target}
          // The link to a comment on a row that is there opens the row's panel.
          hasAddress={({ row }) => !row?.isThere}
          above={(thread) => thread.row && <RowLine row={thread.row} />}
        />
      </TableBox>
    </div>
  )
}

// The row a thread is about: a button that goes to it, or only its name once the row
// was removed.
function RowLine({ row }: { row: NonNullable<ShownThread["row"]> }) {
  const comments = useRowComments()
  const text = [row.name, row.table].filter(Boolean).join(" · ")
  const className = "mb-2 text-left text-sm text-muted-foreground wrap-anywhere"

  return row.isThere && comments ? (
    <button
      type="button"
      className={`${className} block rounded-[var(--radius-control)] underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50`}
      onClick={() => comments.show(row)}
    >
      {text}
    </button>
  ) : (
    <p className={className}>{text} · Row removed</p>
  )
}
