import type { ReactNode } from "react"

import { LookDial, type DialPart } from "@/components/look/dial"
import { LookFigure, LookFigures } from "@/components/look/details"
import { LookPanel } from "@/components/look/panel"

const RADIUS = 46

// What is owed of one thing and what to do next: a dial of how much is paid, what is left in
// large figures, and the buttons that pay under it. The only thing on its page that glows.
export function LookMoneyPanel({
  title,
  part,
  shares,
  words,
  label,
  amount,
  state,
  figures = [],
  facts,
  children,
}: {
  title: string
  // How much of it is paid, from 0 to 1.
  part: number
  // An arc for each share, where the price is split.
  shares?: readonly DialPart[]
  // In the middle of the dial, such as "2 of 4" and "shares paid".
  words?: readonly [string, string]
  // What the large figure is, such as "Left to pay".
  label: string
  amount: string
  // How it stands, where the page does not say it already.
  state?: ReactNode
  figures?: readonly { label: string; value: ReactNode }[]
  // What it is for, at the foot of the panel.
  facts?: ReactNode
  // The buttons.
  children?: ReactNode
}) {
  return (
    <LookPanel
      step={3}
      role="region"
      aria-label={title}
      className="look-money"
      data-lit={part < 1}
    >
      <div className="look-money-inside">
        {shares ? (
          <LookDial parts={shares} size="large" className="look-money-dial">
            {words && (
              <>
                <strong>{words[0]}</strong>
                <span>{words[1]}</span>
              </>
            )}
          </LookDial>
        ) : (
          <div data-size="large" className="look-dial look-money-dial">
            <svg aria-hidden viewBox="-50 -50 100 100" fill="none">
              <circle r={RADIUS} stroke="var(--look-line-strong)" />
              {part > 0 && (
                <circle
                  r={RADIUS}
                  pathLength="1"
                  stroke="var(--look-mark)"
                  strokeDasharray={`${part} 1`}
                  transform="rotate(-90)"
                />
              )}
              {part >= 1 && (
                <path
                  d="M-15 1 -5 11 16 -11"
                  stroke="var(--look-mark)"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          </div>
        )}
        <div className="look-money-words">
          {state}
          <dl className="look-money-figure">
            <dt>{label}</dt>
            <dd>{amount}</dd>
          </dl>
          {figures.length > 0 && (
            <LookFigures className="look-money-figures">
              {figures.map((figure) => (
                <LookFigure key={figure.label} label={figure.label}>
                  {figure.value}
                </LookFigure>
              ))}
            </LookFigures>
          )}
          {children && <div className="look-money-actions">{children}</div>}
        </div>
      </div>
      {facts && <div className="look-money-facts">{facts}</div>}
    </LookPanel>
  )
}
