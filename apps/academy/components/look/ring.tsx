import { cn } from "@imhogen/ui/lib/utils"

const RADIUS = 6

const PIE = 1.9

// How far something is, as a small ring: empty, filled as far as it is, or done with a
// tick. Anything above nothing is orange.
export function LookRing({
  part,
  isSkipped = false,
  className,
}: {
  // From 0 to 1.
  part: number
  // Left out: a line runs through the empty ring.
  isSkipped?: boolean
  className?: string
}) {
  const isDone = part >= 1
  const colour = part > 0 ? "var(--look-mark)" : "currentColor"

  return (
    <svg
      aria-hidden
      viewBox="0 0 14 14"
      className={cn("size-3.5 shrink-0", className)}
      fill="none"
      stroke={colour}
    >
      {isDone ? (
        <>
          <circle cx="7" cy="7" r="7" fill={colour} stroke="none" />
          <path
            d="M4.1 7.3 6.1 9.3 10 5"
            stroke="var(--background)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="7"
            cy="7"
            r={RADIUS}
            strokeWidth="1.5"
            opacity={part > 0 ? 1 : 0.65}
          />
          {part > 0.05 && (
            // A thick line around a small circle fills it as a slice.
            <circle
              cx="7"
              cy="7"
              r={PIE}
              strokeWidth={PIE * 2}
              pathLength="1"
              strokeDasharray={`${part} 1`}
              transform="rotate(-90 7 7)"
            />
          )}
          {isSkipped && (
            <path d="M4 10 10 4" strokeWidth="1.5" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  )
}
