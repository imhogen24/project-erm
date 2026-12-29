import Link from "next/link"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import { PhaseRing } from "@/components/look/phase-ring"
import { LookRing } from "@/components/look/ring"
import { LookFact, LookGroup, LookItem, LookRows } from "@/components/look/rows"
import { LookBar } from "@/components/look/skeleton"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import type { NamedPart } from "@/lib/next-step"
import type { ShownPhaseState } from "@/lib/phase-state"
import type { Phase } from "@/lib/project-routes"

export type RoadPhase = {
  phase: Phase
  state: ShownPhaseState
  // Left out where the phase has no page yet, as in the sample.
  href?: string
  version?: number
  isMarked?: boolean
  // What the first phase that is not open waits for.
  opensWhen?: string
  targetDate?: string
}

// The phases of a project's route, each with its ring, its state in words, its gate and its
// target date. While the dates are still read, a bar as high as a date stands for each.
export function PhaseRows({
  phases,
  areDatesRead = true,
}: {
  phases: readonly RoadPhase[]
  areDatesRead?: boolean
}) {
  return (
    <LookGroup title="Phases" count={phases.length}>
      <LookRows
        label="Phases"
        columns={["Phase", "State", "Gate", "Target date"]}
      >
        {phases.map(
          ({
            phase,
            state,
            href,
            version = 1,
            isMarked,
            opensWhen,
            targetDate,
          }) => {
            const name = (
              <>
                <span className="look-item-code">P{phase.number}</span>{" "}
                {phase.name}
              </>
            )

            return (
              <LookItem
                key={phase.number}
                isQuiet={state === "not_open" || state === "skipped"}
                className="look-phase"
              >
                <LookFact className="flex items-start gap-2.5">
                  <PhaseRing state={state} className="mt-1" />
                  <span className="flex min-w-0 flex-wrap gap-x-3">
                    {href ? (
                      <Link
                        href={href}
                        className="look-item-name stretched-link"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="look-item-name">{name}</span>
                    )}
                    {opensWhen && <span>{opensWhen}</span>}
                  </span>
                </LookFact>
                <LookFact className="look-phase-state">
                  <PhaseStateLine
                    state={state}
                    version={version}
                    isMarked={isMarked}
                  />
                </LookFact>
                <LookFact className="look-phase-gate">{phase.gate}</LookFact>
                <LookFact className="look-phase-date">
                  {!areDatesRead ? (
                    <LookBar className="my-1 w-20" />
                  ) : targetDate ? (
                    shownDay(targetDate)
                  ) : (
                    <span className="sr-only">-</span>
                  )}
                </LookFact>
              </LookItem>
            )
          }
        )}
      </LookRows>
    </LookGroup>
  )
}

// The four parts that must be ready before the first phase opens.
export function SetupRows({
  parts,
  isActive,
}: {
  parts: readonly NamedPart[]
  // Whether anyone still works on it. If not, no part is lit.
  isActive: boolean
}) {
  const next = isActive ? parts.find(({ part }) => !part.isDone) : undefined

  return (
    <LookGroup title="Setup" count={parts.length}>
      <LookRows label="Setup" columns={["Part", "Status", "What is missing"]}>
        {parts.map((each) => {
          const { name, href, part } = each

          return (
            <LookItem key={name} className="look-part">
              <LookFact className="flex items-center gap-2.5">
                <LookRing part={part.isDone ? 1 : 0} />
                <Link href={href} className="look-item-name stretched-link">
                  {name}
                </Link>
              </LookFact>
              <LookFact className="look-part-status">
                <span data-open={each === next} className="status-chip w-fit">
                  {part.isDone ? "Done" : "To do"}
                </span>
              </LookFact>
              <LookFact className="look-part-missing">
                {part.missing ?? <span className="sr-only">-</span>}
                {part.reason && (
                  <span className="block [overflow-wrap:anywhere] whitespace-pre-line text-foreground">
                    {part.reason}
                  </span>
                )}
              </LookFact>
            </LookItem>
          )
        })}
      </LookRows>
    </LookGroup>
  )
}
