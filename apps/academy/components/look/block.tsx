import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { RingSign } from "@/components/look/state"
import type { Ring } from "@/lib/states"

// One part of a page: its name with how many it holds, what stands at its right, and what is
// in it. A reader finds it as a region of that name.
export function LookBlock({
  title,
  label = title,
  level = 2,
  count,
  ring,
  id,
  titleId,
  isTitleHidden = false,
  isQuiet = false,
  end,
  foot,
  className,
  children,
}: {
  title: string
  // What it is read out as, where its count must be said too.
  label?: string
  // 3 for one of the parts under a LookGroup.
  level?: 2 | 3
  count?: number
  // Where all of its rows have one state, which its title names.
  ring?: Ring
  // For a part that takes the focus itself once the last of its rows is gone.
  id?: string
  // The same, for its title.
  titleId?: string
  // Where the page's own title says it.
  isTitleHidden?: boolean
  // What is over and done steps back.
  isQuiet?: boolean
  end?: ReactNode
  foot?: ReactNode
  className?: string
  children: ReactNode
}) {
  const Title = `h${level}` as const

  return (
    <section
      aria-label={label}
      id={id}
      tabIndex={id === undefined ? undefined : -1}
      data-quiet={isQuiet}
      className={cn("look-block", className)}
    >
      <div className={isTitleHidden ? "sr-only" : "look-block-head"}>
        <Title
          id={titleId}
          tabIndex={titleId === undefined ? undefined : -1}
          className="look-block-title"
        >
          {ring && <RingSign ring={ring} />}
          {title}
          {count !== undefined && <span aria-hidden>{count}</span>}
        </Title>
        {end}
      </div>
      {children}
      {foot && <div className="look-block-foot">{foot}</div>}
    </section>
  )
}

// A part with nothing in it, beside others that have something: one quiet line. A whole page
// with nothing on it has EmptyState.
export function LookNothing({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="look-nothing">
      <p>
        <span className="look-nothing-title">{title}</span>
        {description && <> {description}</>}
      </p>
      {action}
    </div>
  )
}
