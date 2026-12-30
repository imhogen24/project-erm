import { cn } from "@imhogen/ui/lib/utils"

// `failed` is only for what somebody looked at and turned out wrong.
export type DialPart = "done" | "open" | "waiting" | "failed"

const RADIUS = 46

const waiting = "var(--look-line-strong)"

const failed = "var(--destructive)"

const colours = {
  large: {
    done: "var(--look-mark)",
    open: "color-mix(in oklab, var(--look-mark) 48%, transparent)",
    waiting,
    failed,
  },
  // In a list every row has one, so what is approved is in ink there and the light is only
  // where people work now.
  small: {
    done: "color-mix(in oklab, var(--foreground) 72%, transparent)",
    open: "var(--look-mark)",
    waiting,
    failed,
  },
} satisfies Record<string, Record<DialPart, string>>

// A project's road as a dial, with one arc for each phase of it, or for each part of its
// set-up: lit once it is done and where people work, faint before that. The large one
// says the number in its middle. The small one is a sign beside a project's name, and
// what it says stands beside it in words.
export function LookDial({
  parts,
  size = "small",
  className,
  children,
}: {
  parts: readonly DialPart[]
  size?: "small" | "large"
  className?: string
  // What it comes to, in the middle of the large one.
  children?: React.ReactNode
}) {
  const part = 1 / parts.length
  // Between two arcs, as a part of the whole circle: the line's round of the small one is
  // thicker, so it needs more.
  const gap = parts.length > 1 ? (size === "large" ? 0.018 : 0.034) : 0

  return (
    <div data-size={size} className={cn("look-dial", className)}>
      <svg aria-hidden viewBox="-50 -50 100 100" fill="none">
        {parts.map((state, index) => (
          <circle
            key={index}
            r={RADIUS}
            pathLength="1"
            stroke={colours[size][state]}
            strokeDasharray={`${part - gap} 1`}
            transform={`rotate(${-90 + (index * part + gap / 2) * 360})`}
          />
        ))}
      </svg>
      {children && <div className="look-dial-words">{children}</div>}
    </div>
  )
}
