import { ChatCircleIcon } from "@phosphor-icons/react/ssr"

import { Avatar, AvatarFallback } from "@imhogen/ui/components/ui/avatar"
import { initialsOf } from "@imhogen/engine/fields/initials"
import { cn } from "@imhogen/ui/lib/utils"
import { PictureTable } from "@/components/website/pictures/picture-table"
import type { Pictures } from "@/lib/website-pictures"
import { reportSpecifications } from "@/lib/website-sample"

// The row a question is about, after the one above it, with the button that opens its
// comments.
function CommentedRow({ row }: { row: string }) {
  const rows = reportSpecifications(Infinity)
  const at = rows.findIndex(({ id }) => id === row)

  return (
    <PictureTable
      title="Master design specification"
      className="w-[34rem] md:max-xl:mr-(--look-pad) md:max-xl:w-auto"
      columns={[
        ["Spec ID", "9rem"],
        ["Specification Parameter", "minmax(0, 1fr)"],
        ["Target", "8.5rem"],
      ]}
      rows={rows.slice(at - 1, at + 1).map(({ id, parameter, target }) => ({
        key: id,
        cells: [
          <span key="id" className="flex h-5 items-center gap-2">
            {id}
            {id === row && (
              <>
                <ChatCircleIcon weight="fill" className="size-4" />
                <span className="nav-count">1</span>
              </>
            )}
          </span>,
          <span key="parameter" className="truncate text-foreground">
            {parameter}
          </span>,
          target,
        ],
      }))}
    />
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
      <div className="mr-(--look-pad) border border-(--look-piece-line) bg-background">
        <div className="border-b border-(--look-piece-line) px-5 py-4">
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
