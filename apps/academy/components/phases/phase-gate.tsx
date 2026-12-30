import Link from "next/link"
import type { ReactNode } from "react"

import { LookDial } from "@/components/look/dial"
import { LookDialPanel } from "@/components/look/dial-panel"
import { LookDock } from "@/components/look/dock"
import { LookNextRow } from "@/components/look/next-row"
import { LookState } from "@/components/look/state"
import { StepWords } from "@/components/projects/next-panel"
import { canAct, type ProjectStep, type StepReader } from "@/lib/next-step"
import { GATE_ID, OFF_REASONS_ID } from "@/lib/phase-page"
import type { Missing } from "@/lib/phase-missing"

type Check = { problem?: string }

// The checks of a phase as a dial: one arc for each, lit once it passed. One that fails is
// red only while somebody looks at the work: before that it is not done yet.
function ChecksDial({
  checks,
  isJudged,
}: {
  checks: readonly Check[]
  isJudged: boolean
}) {
  const passed = checks.filter(({ problem }) => problem === undefined).length

  return (
    <LookDial
      size="large"
      parts={checks.map(({ problem }) =>
        problem === undefined ? "done" : isJudged ? "failed" : "waiting"
      )}
    >
      <strong>
        {passed} of {checks.length}
      </strong>
      <span>{checks.length === 1 ? "check" : "checks"} passed</span>
    </LookDial>
  )
}

// Every thing that is missing, each opening where it is put right.
export function MissingRows({ rows }: { rows: readonly Missing[] }) {
  return (
    <ul>
      {rows.map(({ what, detail, href }) => (
        <LookNextRow key={`${href} ${what}`} href={href} title={what}>
          {detail && <span>{detail}</span>}
        </LookNextRow>
      ))}
    </ul>
  )
}

// The first thing on a phase's page: how its checks stand, what is missing or who must act,
// and the buttons of whoever reads it, with the reasons beside one that is off. It is the
// panel "What is next" of Overview, for one phase.
export function PhaseGate({
  headline,
  says,
  checks = [],
  isJudged = false,
  rows = [],
  keepsOff = false,
  children,
  more,
}: {
  headline: string
  // Who must act, or when it was decided.
  says?: ReactNode
  // Left out, or empty, while nothing was checked.
  checks?: readonly Check[]
  isJudged?: boolean
  rows?: readonly Missing[]
  // Whether the rows are why a button of it is off.
  keepsOff?: boolean
  // Its buttons.
  children?: ReactNode
  // A second list, for a second button.
  more?: ReactNode
}) {
  return (
    <LookDialPanel
      id={GATE_ID}
      label={headline}
      headline={headline}
      says={says}
      dial={
        checks.length > 0 && <ChecksDial checks={checks} isJudged={isJudged} />
      }
    >
      {rows.length > 0 && (
        <div id={keepsOff ? OFF_REASONS_ID : undefined}>
          <MissingRows rows={rows} />
        </div>
      )}
      {more}
      <div className="look-gate-actions">{children}</div>
    </LookDialPanel>
  )
}

// A phase that is not open: when it opens, and every step it waits on with who must act,
// in the words of Overview. The one this person can do has the main button.
export function ShutPhase({
  opens,
  steps,
  reader,
}: {
  opens: string
  steps: readonly ProjectStep[]
  reader: StepReader
}) {
  return (
    <LookDialPanel label={opens} headline={opens}>
      <ul>
        {steps.map((step, index) => (
          <LookNextRow
            key={step.title}
            href={step.href}
            title={step.title}
            opens={
              index > 0
                ? undefined
                : step.state
                  ? "Open phase"
                  : `Open ${step.title}`
            }
            isMain={canAct(step.actor, reader)}
          >
            <StepWords step={step} />
          </LookNextRow>
        ))}
      </ul>
    </LookDialPanel>
  )
}

// The supervisor's answer, in the dock at the foot of the page: what the checks came to, or
// why a button is off, and the buttons.
export function DecisionBar({
  checks,
  off,
  children,
}: {
  checks: readonly Check[]
  // Why the buttons that approve are off.
  off: readonly Missing[]
  children: ReactNode
}) {
  const failed = checks.filter(({ problem }) => problem !== undefined).length

  const [reason] = off

  return (
    <LookDock
      label="Your decision"
      says={
        reason ? (
          <span id={OFF_REASONS_ID} className="flex min-w-0">
            <Link
              href={reason.href}
              className="look-text-link min-w-0 whitespace-normal!"
            >
              {reason.what}
            </Link>
          </span>
        ) : (
          checks.length > 0 && (
            <a href={`#${GATE_ID}`}>
              <LookState kind="check" is={failed > 0 ? "failed" : "passed"}>
                {checks.length - failed} of {checks.length} checks passed
              </LookState>
            </a>
          )
        )
      }
    >
      {children}
    </LookDock>
  )
}
