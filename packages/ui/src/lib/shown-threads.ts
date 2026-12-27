import type { Comment, Thread } from "@imhogen/engine/comments/comments"
import type { ShownThread } from "@imhogen/ui/components/comment-threads"
import { headingOf } from "@imhogen/ui/lib/headings"

// A comment as the screen shows it, with its time as text.
function shownComment(comment: Comment) {
  return {
    id: comment.id,
    authorName: comment.authorName,
    authorRole: comment.authorRole,
    body: comment.body,
    mentions: comment.mentions,
    createdAt: comment.createdAt.toISOString(),
  }
}

// A record's comments as RecordComments and RowComments take them.
export function shownThreads(threads: readonly Thread[]): ShownThread[] {
  return threads.map((thread) => ({
    ...shownComment(thread),
    replies: thread.replies.map(shownComment),
    // The table by its title on the sheet.
    row: thread.row && { ...thread.row, table: headingOf(thread.row.table) },
    resolved: thread.resolvedAt !== null,
    resolvedByName: thread.resolvedByName,
  }))
}
