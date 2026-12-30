import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

// One part of a page: its name with how many there are, what can be done with it at the
// right, then what it holds. No frame and no line around it.
export function LookPart({
  title,
  level = 2,
  titleId,
  count,
  note,
  action,
  className,
  children,
}: {
  title: string
  // 3 for a part of a group that has a title of its own.
  level?: 2 | 3
  // For a part whose title takes the focus once the last of its rows is gone.
  titleId?: string
  count?: number
  // A few quiet words after the name.
  note?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  const Title = level === 3 ? "h3" : "h2"

  return (
    <section aria-label={title} className={cn("look-part-box", className)}>
      <div className="look-part-head">
        <Title
          id={titleId}
          tabIndex={titleId === undefined ? undefined : -1}
          className="look-part-title"
        >
          {title}
        </Title>
        {count !== undefined && (
          <span aria-hidden className="tabular-nums">
            {count}
          </span>
        )}
        {note && <span className="min-w-0">{note}</span>}
        {action && <div className="look-part-action">{action}</div>}
      </div>
      {children}
    </section>
  )
}
