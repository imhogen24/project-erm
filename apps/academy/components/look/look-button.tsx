import type { ComponentProps } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { cn } from "@imhogen/ui/lib/utils"

const tones = {
  // The main button: the ink as its ground and the ground as its ink, so it is white on a
  // dark page and turns round on a light one. Never orange.
  first:
    "bg-foreground text-background hover:bg-foreground/85 hover:text-background dark:hover:bg-foreground/85",
  quiet:
    "bg-(--look-fill) text-foreground hover:bg-(--look-fill-hover) hover:text-foreground dark:hover:bg-(--look-fill-hover)",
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
      // The sizes of the landing page, which app/look-button.css leaves alone.
      data-look="website"
      className={cn(
        "look-focus rounded-full border-0 leading-none focus-visible:ring-0",
        tones[tone],
        sizes[size],
        className
      )}
      {...props}
    />
  )
}
