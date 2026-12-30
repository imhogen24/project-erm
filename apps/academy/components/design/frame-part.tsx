"use client"

import { useEffect, useState } from "react"

import type { SavingState } from "@imhogen/ui/lib/use-autosave"
import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { useLivePhase } from "@/components/design/live-phase"
import { DesignSection, Spec } from "@/components/design/spec"
import { LookExport } from "@/components/look/export-links"
import { LookPhaseStrip, LookPhaseTree } from "@/components/look/phase-tree"
import { LookPlace } from "@/components/look/place"
import { LookSaveState } from "@/components/look/save-state"
import { LookTabs } from "@/components/look/tabs"
import { DESIGN_PATH } from "@/lib/design-path"
import { DEMO_PATH } from "@/lib/project-paths"
import { tellSaving } from "@/lib/saving"

const saves = {
  Saved: { saving: "saved" },
  Saving: { saving: "saving", unsaved: true },
  Offline: { saving: "retrying", unsaved: true },
  Refused: {
    saving: "idle",
    unsaved: true,
    message: "Not saved. This phase is not open.",
  },
} as const satisfies Record<string, Partial<SavingState>>

const isSave = (name: string): name is keyof typeof saves => name in saves

// How saving goes, in each of its states, as the open screen would tell the bar.
function SaveStates() {
  const [shown, setShown] = useState<keyof typeof saves>("Saved")

  useEffect(() => {
    tellSaving({
      unsaved: false,
      stale: false,
      updatedAt: new Date().toISOString(),
      ...saves[shown],
    })

    return () => tellSaving(undefined)
  }, [shown])

  return (
    <div className="look-states look-design-save">
      <SegmentedChoice
        label="Saving goes"
        value={shown}
        choices={Object.keys(saves).map((value) => ({ value }))}
        onChange={(next) => {
          if (isSave(next)) {
            setShown(next)
          }
        }}
      />
      <LookSaveState />
    </div>
  )
}

// The parts of the frame around every page, each by itself.
export function FramePart({ title, mark }: { title: string; mark: string }) {
  const { tree } = useLivePhase()

  const phases = {
    phases: tree.workbooks,
    startsOpen: tree.newest,
    basePath: DEMO_PATH,
    empty: "Not open yet",
  }

  return (
    <DesignSection part="frame">
      <Spec name="Where you are" job="In the bar, by the room there is.">
        <LookPlace
          holder={{ href: DEMO_PATH, title, mark }}
          place={{ page: { href: DESIGN_PATH, label: "The family" } }}
        />
      </Spec>
      <Spec name="How saving goes" job="In the bar of a screen that saves.">
        <SaveStates />
      </Spec>
      <Spec name="Export" job="In the bar, one press for each kind.">
        <div className="look-line">
          <LookExport pdf="/logo.png" data="/logo.png" />
        </div>
      </Spec>
      <Spec
        name="Tabs with More"
        job="At most six in view. The last one names the open page behind it and counts what waits there."
      >
        <LookTabs
          label="Example of places"
          tabs={[
            { href: "#frame", label: "Your projects" },
            {
              href: "#rings",
              label: "Phases to review",
              waiting: {
                count: 2,
                one: "phase to review",
                many: "phases to review",
              },
            },
          ]}
          more={[
            {
              places: [{ icon: "plan", href: "#scale", label: "Plan" }],
            },
            {
              name: "Supervisors",
              places: [
                {
                  icon: "waiting-list",
                  href: "#rows",
                  label: "Waiting list",
                  waiting: {
                    count: 3,
                    one: "supervisor to confirm or replace",
                    many: "supervisors to confirm or replace",
                  },
                },
              ],
            },
          ]}
          current="#frame"
        />
      </Spec>
      <Spec
        name="The phases"
        job="The tree, and folded away the road: lit as far as the phases are approved."
      >
        <div className="look-design-phases">
          <LookPhaseTree {...phases} />
          <LookPhaseStrip {...phases} />
        </div>
      </Spec>
    </DesignSection>
  )
}
