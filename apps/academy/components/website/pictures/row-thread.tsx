import { ChatCircleIcon } from "@phosphor-icons/react/ssr"

import { Avatar, AvatarFallback } from "@imhogen/ui/components/ui/avatar"
import { initialsOf } from "@imhogen/engine/fields/initials"
import { cn } from "@imhogen/ui/lib/utils"
import type { Pictures } from "@/lib/website-pictures"
import { reportSpecifications } from "@/lib/website-sample"

// The row a question is about, under the one before it, with the mark of its comments.
function CommentedRow({ row }: { row: string }) {
  const rows = reportSpecifications(Infinity)
  const at = rows.findIndex(({ id }) => id === row)

  return (
    <div className="mr-(--look-pad) flex flex-col text-sm">
      {rows.slice(at - 1, at + 1).map(({ id, parameter }) => (
        <div
          key={id}
          className={cn(
            "flex h-10 items-center gap-4 rounded-(--look-radius) px-3",
            id === row && "bg-(--look-fill) text-foreground"
          )}
        >
          <span className="tabular-nums">{id}</span>
          <span className="min-w-0 flex-1 truncate">{parameter}</span>
          {id === row && (
            <span className="flex items-center gap-2">
              <ChatCircleIcon weight="fill" className="size-4" />
              <span className="nav-count">1</span>
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

// A question on one row, and the panel of its comments as CommentThreads draws it.
export function RowThread({
  comment: { row, table, comments },
}: {
  comment: Pictures["comment"]
}) {
  return (
    <div className="flex flex-col gap-4">
      <CommentedRow row={row} />
      <div className="mr-(--look-pad) rounded-(--look-radius) bg-(--look-fill)">
        <div className="px-5 pt-4">
          <p className="text-base font-medium">{row}</p>
          <p className="text-sm text-muted-foreground">{table}</p>
        </div>
        <div className="flex flex-col gap-4 p-5">
          {comments.map(({ id, name, role, at, parts }, index) => (
            <div
              key={id}
              className={cn("flex gap-3", index > 0 && "inset-row ml-6")}
            >
              <Avatar className="size-9 shrink-0">
                <AvatarFallback className="avatar-soft text-xs">
                  {initialsOf(name)}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{name}</span>
                  <span className="text-muted-foreground">{role}</span>
                  <span className="text-xs text-muted-foreground">{at}</span>
                </p>
                <p>
                  {parts.map(({ text, isMention }, part) => (
                    <span
                      key={part}
                      className={cn(isMention && "font-medium text-foreground")}
                    >
                      {text}
                    </span>
                  ))}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
