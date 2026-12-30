import Link from "next/link"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { StateRing } from "@/components/look/state"
import { PhaseFacts } from "@/components/phases/phase-state-line"
import type { NamedPart } from "@/lib/next-step"
import type { ShownPhaseState } from "@/lib/phase-state"
import type { Phase } from "@/lib/project-routes"
import { wordOf } from "@/lib/states"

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
// target date.
export function PhaseRows({ phases }: { phases: readonly RoadPhase[] }) {
  return (
    <LookBlock title="Phases" count={phases.length}>
      <LookList
        label="Phases"
        columns={{
          name: "Phase",
          state: "State",
          facts: ["Gate", "Target date"],
        }}
        template="minmax(0, 1fr) max-content 3rem 6rem"
        className="look-list-signs look-list-lined"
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
              <LookListRow
                key={phase.number}
                opens={href !== undefined}
                isQuiet={state === "not_open" || state === "skipped"}
                name={
                  <LookListName
                    label="Phase"
                    lead={<StateRing kind="phase" is={state} />}
                  >
                    <span className="flex min-w-0 flex-wrap gap-x-3">
                      {href ? (
                        <Link
                          href={href}
                          className="look-list-title stretched-link"
                        >
                          {name}
                        </Link>
                      ) : (
                        <span className="look-list-title">{name}</span>
                      )}
                      {opensWhen && <span>{opensWhen}</span>}
                    </span>
                  </LookListName>
                }
                state={
                  <LookListState label="State">
                    <span className="look-list-stack">
                      <span>{wordOf("phase", state)}</span>
                      <PhaseFacts
                        state={state}
                        version={version}
                        isMarked={isMarked}
                      />
                    </span>
                  </LookListState>
                }
                facts={
                  <>
                    <LookListFact label="Gate" className="tabular-nums">
                      {phase.gate}
                    </LookListFact>
                    <LookListFact
                      label="Target date"
                      className="look-phase-date"
                    >
                      {targetDate && shownDay(targetDate)}
                    </LookListFact>
                  </>
                }
              />
            )
          }
        )}
      </LookList>
    </LookBlock>
  )
}

// The four parts that must be ready before the first phase opens.
export function SetupRows({ parts }: { parts: readonly NamedPart[] }) {
  return (
    <LookBlock title="Setup" count={parts.length}>
      <LookList
        label="Setup"
        columns={{
          name: "Part",
          state: "Status",
          texts: ["What is missing"],
        }}
        template="minmax(0, 1fr) max-content"
        className="look-list-signs"
      >
        {parts.map(({ name, href, part }) => {
          const is = part.isDone ? "done" : "to_do"

          return (
            <LookListRow
              key={name}
              opens
              name={
                <LookListName
                  label="Part"
                  lead={<StateRing kind="setup" is={is} />}
                >
                  <Link href={href} className="look-list-title stretched-link">
                    {name}
                  </Link>
                </LookListName>
              }
              state={
                <LookListState label="Status">
                  {wordOf("setup", is)}
                </LookListState>
              }
              texts={
                (part.missing ?? part.reason) && (
                  <LookListText label="What is missing">
                    {part.missing}
                    {part.reason && (
                      <span className="block whitespace-pre-line look-ink-full">
                        {part.reason}
                      </span>
                    )}
                  </LookListText>
                )
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}
