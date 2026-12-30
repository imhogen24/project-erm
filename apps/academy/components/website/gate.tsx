import { cn } from "@imhogen/ui/lib/utils"

// What stands between two phases, in the words a screen reader hears.
export const GATE = "Your supervisor approves"

export const Gate = ({ className }: { className?: string }) => (
  <span role="img" aria-label={GATE} className={cn("gate", className)} />
)
