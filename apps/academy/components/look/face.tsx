import type { ComponentProps } from "react"

import { initialsOf } from "@imhogen/engine/fields/initials"
import { cn } from "@imhogen/ui/lib/utils"

// A person in a list, by the initials of their name.
export function LookFace({
  name,
  size = "small",
  className,
  ...props
}: Omit<ComponentProps<"span">, "children"> & {
  name: string
  size?: "small" | "large"
}) {
  return (
    <span
      aria-hidden
      data-size={size}
      className={cn("look-face", className)}
      {...props}
    >
      {initialsOf(name.replace(/^Dr\. /, ""))}
    </span>
  )
}
