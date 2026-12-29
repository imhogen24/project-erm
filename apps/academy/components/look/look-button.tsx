import type { ComponentProps } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"

const tones = {
  // Orange. At most one is in view at any scroll position, the top bar's included.
  first:
    "bg-(--look-button) text-primary-foreground hover:bg-(--look-button)/85",
  quiet:
    "bg-(--look-fill) text-foreground hover:bg-(--look-fill-hover) hover:text-foreground",
}

const sizes = {
  default: "h-10 px-4 text-[0.9375rem]",
  small: "h-8 px-3.5 text-[0.8125rem]",
}

// A fully round button of this look.
export function LookButton({
  tone = "quiet",
  size = "default",
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size"> & {
  tone?: keyof typeof tones
  size?: keyof typeof sizes
}) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "look-focus rounded-full border-0 leading-none focus-visible:ring-0 dark:hover:bg-(--look-fill-hover)",
        tones[tone],
        tone === "first" && "dark:hover:bg-(--look-button)/85",
        sizes[size],
        className
      )}
      {...props}
    />
  )
}
