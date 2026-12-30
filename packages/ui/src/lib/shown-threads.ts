import type { Comment, Thread } from "@imhogen/engine/comments/comments"
import type { ShownThread } from "@imhogen/ui/components/comment-threads"
import { headingOf } from "@imhogen/ui/lib/headings"

type Initials = (name: string) => string

// A comment as the screen shows it, with its time as text.
function shownComment(comment: Comment, initialsOf?: Initials) {
  return {
    id: comment.id,
    authorName: comment.authorName,
    authorRole: comment.authorRole,
    authorInitials: initialsOf?.(comment.authorName),
    body: comment.body,
    mentions: comment.mentions,
    createdAt: comment.createdAt.toISOString(),
  }
}

// A record's comments as RecordComments and RowComments take them. `initialsOf` is an app's
// own rule for the letters on a face.
export function shownThreads(
  threads: readonly Thread[],
  initialsOf?: Initials
): ShownThread[] {
  return threads.map((thread) => ({
    ...shownComment(thread, initialsOf),
    replies: thread.replies.map((reply) => shownComment(reply, initialsOf)),
    // The table by its title on the sheet.
    row: thread.row && { ...thread.row, table: headingOf(thread.row.table) },
    resolved: thread.resolvedAt !== null,
    resolvedByName: thread.resolvedByName,
  }))
}
