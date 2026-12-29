import { ArrowRightIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"
import { LookLink } from "@/components/look/look-link"

import { cn } from "@imhogen/ui/lib/utils"

// One frame around cells that belong together. The columns are the caller's.
export function LookFrame({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("look-frame", className)}>{children}</div>
}

export function LookCell({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn("look-cell", className)}>{children}</div>
}

// Under a picture: its name in full ink, then one sentence in grey on the same line. At
// the right is the round arrow that opens the thing itself, from anywhere on the cell,
// or what the caller gives in its place.
export function LookCaption({
  name,
  mark,
  link,
  end,
  isWide = false,
  className,
  children,
}: {
  name: string
  mark?: ReactNode
  // What the arrow opens, in words for a screen reader.
  link?: { href: string; label: string }
  end?: ReactNode
  // In a cell as wide as the frame, where the sentence has room for one line.
  isWide?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "mt-auto flex items-end justify-between gap-6 p-(--look-pad)",
        className
      )}
    >
      <div className={cn("look-caption", isWide || "max-w-[30rem]")}>
        <h3 className="look-name inline">{name}.</h3>{" "}
        {mark && <span className="mr-1 inline-flex align-middle">{mark}</span>}
        <p className="inline">{children}</p>
      </div>
      {link && (
        <LookLink href={link.href} className="look-arrow look-focus">
          <ArrowRightIcon aria-hidden className="size-4" />
          <span className="sr-only">{link.label}</span>
        </LookLink>
      )}
      {end}
    </div>
  )
}
