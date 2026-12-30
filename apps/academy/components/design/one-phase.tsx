"use client"

import { useRef } from "react"

import { CommandMenuButton } from "@imhogen/ui/components/command-menu"
import { Button } from "@imhogen/ui/components/ui/button"
import { useLivePhase, type LiveState } from "@/components/design/live-phase"
import { LookDial } from "@/components/look/dial"
import { LookPanel } from "@/components/look/panel"
import { LookPhaseTree } from "@/components/look/phase-tree"
import { PlaceNames } from "@/components/look/place"
import { RingSign } from "@/components/look/state"
import { PhaseStateLine } from "@/components/phases/phase-state-line"
import { PhaseRows } from "@/components/projects/road-rows"
import type { DemoOverviewPhase } from "@/lib/demo-project"
import { DEMO_PATH, DEMO_PROJECT_ID, phasePath } from "@/lib/project-paths"
import { ringSentences, shownStateOf } from "@/lib/states"

type Move = { to: LiveState; label: string }

// What can be done with the phase in each state, the main one last.
const moves: Record<LiveState, readonly Move[]> = {
  open: [{ to: "in_review", label: "Submit for review" }],
  in_review: [
    { to: "sent_back", label: "Send back" },
    { to: "approved", label: "Approve" },
  ],
  sent_back: [{ to: "in_review", label: "Submit for review" }],
  approved: [{ to: "open", label: "Start again" }],
}

// One phase in every place people meet it, beside its ring as large as a poster. A press
// moves all of them at once.
export function OnePhase({ phases }: { phases: readonly DemoOverviewPhase[] }) {
  const { state, move, tree, progress } = useLivePhase()
  const main = useRef<HTMLButtonElement>(null)
  const { ring, word } = shownStateOf("phase", state)
  const [folder, next] = tree.workbooks.slice(1)

  if (!folder?.page || !next) {
    return null
  }

  const place = {
    phase: {
      title: folder.title,
      code: folder.title.slice(0, -folder.label.length).trim(),
      name: folder.label,
      href: folder.page.href,
      state,
    },
    page: { href: folder.page.href, label: folder.page.label },
  }

  return (
    <LookPanel step={3} className="look-next look-poster">
      <div className="look-poster-ring">
        <RingSign ring={ring} />
        <div role="status" className="look-poster-words">
          <p className="look-poster-word">{word}</p>
          <p>{ringSentences[ring]}</p>
        </div>
        <div className="look-poster-moves">
          {moves[state].map(({ to, label }, index) => {
            const isMain = index === moves[state].length - 1

            return (
              <Button
                // The main button stays the same one, so it keeps the focus.
                key={isMain ? "main" : to}
                ref={isMain ? main : undefined}
                variant={
                  isMain && state !== "approved" ? "default" : "secondary"
                }
                onClick={() => {
                  move(to)
                  main.current?.focus()
                }}
              >
                {label}
              </Button>
            )
          })}
        </div>
      </div>
      <div className="look-poster-places">
        <div className="look-poster-place">
          <h3>In the menu</h3>
          <LookPhaseTree
            phases={[folder]}
            startsOpen={folder.id}
            basePath={DEMO_PATH}
            empty="Not open yet"
          />
        </div>
        <div className="look-poster-place">
          <h3>In the bar</h3>
          <div className="look-place look-poster-bar">
            <PlaceNames place={place} />
          </div>
          <h3>In the head</h3>
          <p className="look-page-title">{folder.title}</p>
          <PhaseStateLine state={state} version={1} />
          <h3>On the dial</h3>
          <div className="look-poster-dial">
            <LookDial parts={progress.parts} size="small" />
            <span>
              {progress.approved} of {progress.total} approved
            </span>
          </div>
          <h3>In the search</h3>
          <CommandMenuButton>Search</CommandMenuButton>
        </div>
        <div className="look-poster-place look-poster-rows">
          <h3>In a row</h3>
          <PhaseRows
            phases={phases.flatMap(({ phase, targetDate }) => {
              const shown = [folder, next].find(
                ({ id }) => id === phase.workbook
              )

              return shown
                ? [
                    {
                      phase,
                      state: shown.state,
                      targetDate,
                      href:
                        shown === folder
                          ? phasePath(DEMO_PROJECT_ID, phase.workbook)
                          : undefined,
                    },
                  ]
                : []
            })}
          />
        </div>
      </div>
    </LookPanel>
  )
}
