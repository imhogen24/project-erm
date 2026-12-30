import { CaretRightIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { LookDial } from "@/components/look/dial"
import { LookMark } from "@/components/look/mark"
import { LookPanel } from "@/components/look/panel"
import { PhaseRing } from "@/components/look/phase-ring"
import { LookRing } from "@/components/look/ring"
import { canAct, type ProjectStep, type StepReader } from "@/lib/next-step"
import { GATE_ID, OFF_REASONS_ID } from "@/lib/phase-page"
import type { Missing } from "@/lib/phase-missing"
import { phaseStateNames } from "@/lib/phase-state"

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
      className="@2xl:w-32"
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

// A part of this page is a jump of the browser's own, and another page the router's.
function RowLink({ href, children }: { href: string; children: ReactNode }) {
  const className = "look-next-link"

  return href.startsWith("#") ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}

// Every thing that is missing, each opening where it is put right.
export function MissingRows({
  rows,
  isJudged = false,
}: {
  rows: readonly Missing[]
  isJudged?: boolean
}) {
  return (
    <ul>
      {rows.map(({ what, detail, href }) => (
        <li key={`${href} ${what}`} className="look-next-row">
          <RowLink href={href}>
            <LookMark
              is={isJudged ? "failed" : "open"}
              className="mt-[0.1875rem] self-start"
            />
            <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 [overflow-wrap:anywhere]">
              <span className="text-sm text-foreground">{what}</span>
              {detail && <span>{detail}</span>}
            </span>
            <CaretRightIcon aria-hidden className="size-4 shrink-0" />
          </RowLink>
        </li>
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
  const words = (
    <>
      <h2 className="look-gate-headline">{headline}</h2>
      {says && <div className="look-gate-says">{says}</div>}
    </>
  )

  const hasDial = checks.length > 0

  return (
    <LookPanel
      step={3}
      id={GATE_ID}
      tabIndex={-1}
      role="region"
      aria-label={headline}
      className="look-next look-gate-panel @container outline-none"
    >
      <div className="look-gate-body" data-dial={hasDial}>
        {hasDial && <ChecksDial checks={checks} isJudged={isJudged} />}
        <div className="look-gate-words">{words}</div>
        <div className="look-gate-rest">
          {rows.length > 0 && (
            <div id={keepsOff ? OFF_REASONS_ID : undefined}>
              <MissingRows rows={rows} isJudged={isJudged} />
            </div>
          )}
          {more}
          <div className="look-gate-actions">{children}</div>
        </div>
      </div>
    </LookPanel>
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
    <LookPanel
      step={3}
      role="region"
      aria-label={opens}
      className="look-next look-gate-panel @container"
    >
      <div className="look-gate-body">
        <div className="look-gate-words">
          <h2 className="look-gate-headline">{opens}</h2>
        </div>
        <ul className="look-gate-rest">
          {steps.map(({ title, href, state, says, actor }, index) => (
            <li key={title} className="look-next-row">
              <Link href={href} className="look-next-link">
                {state ? (
                  <PhaseRing
                    state={state}
                    className="mt-[0.1875rem] self-start"
                  />
                ) : (
                  <LookRing part={0} className="mt-[0.1875rem] self-start" />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
                  <span className="text-sm text-foreground">{title}</span>
                  <span>
                    {[state && phaseStateNames[state], says]
                      .filter(Boolean)
                      .join(". ")}
                  </span>
                </span>
                {index === 0 ? (
                  <span
                    aria-hidden
                    data-main={canAct(actor, reader)}
                    className="look-pill"
                  >
                    {state ? "Open phase" : `Open ${title}`}
                  </span>
                ) : (
                  <CaretRightIcon aria-hidden className="size-4 shrink-0" />
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </LookPanel>
  )
}

// The supervisor's answer, over the lower edge of the page and always in view: what the
// checks came to, or why a button is off, and the buttons.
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
    <LookPanel
      step={3}
      role="region"
      aria-label="Your decision"
      className="look-decide"
    >
      <div className="look-decide-words">
        {reason ? (
          <span id={OFF_REASONS_ID} className="flex min-w-0 items-center gap-2">
            <LookMark is="open" />
            <Link
              href={reason.href}
              className="min-w-0 text-foreground underline decoration-(--look-line-strong) underline-offset-4"
            >
              {reason.what}
            </Link>
          </span>
        ) : (
          checks.length > 0 && (
            <a
              href={`#${GATE_ID}`}
              className={cn(
                "flex items-center gap-2",
                failed > 0 && "text-foreground"
              )}
            >
              <LookMark is={failed > 0 ? "failed" : "done"} />
              {checks.length - failed} of {checks.length} checks passed
            </a>
          )
        )}
      </div>
      <div className="look-decide-actions">{children}</div>
    </LookPanel>
  )
}
