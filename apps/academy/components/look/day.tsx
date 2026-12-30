import { cn } from "@imhogen/ui/lib/utils"

// The leaf of a calendar for a day such as "5 Jan 2027": the number under its month. The day
// is always said in words beside it.
export function LookDay({
  day,
  size = "small",
  isOver = false,
}: {
  // As the app shows a day, also with more after it: "5 Jan 2027, 10:00 - 11:00".
  day: string
  size?: "small" | "large"
  // One that will not come, or has been, steps back.
  isOver?: boolean
}) {
  const [number, month] = day.split(" ")

  return (
    <span
      aria-hidden
      data-size={size}
      data-over={isOver}
      className={cn("look-day")}
    >
      <span>{month}</span>
      <strong>{number}</strong>
    </span>
  )
}
