import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr"
import type { ComponentProps } from "react"

import { Input } from "@imhogen/ui/components/ui/input"
import { cn } from "@imhogen/ui/lib/utils"

// The field that narrows a list, with its sign before what is typed. Its label is what it
// searches in full, and the placeholder is short enough for the narrowest phone.
export function LookSearchField({
  label,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "type" | "aria-label"> & {
  label: string
}) {
  return (
    <div className={cn("look-search", className)}>
      <MagnifyingGlassIcon aria-hidden className="look-icon" />
      <Input type="search" aria-label={label} className="pl-8" {...props} />
    </div>
  )
}
