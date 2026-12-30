import type { ReactNode } from "react"

import { LookCaption, LookCell, LookFrame } from "@/components/look/frame"
import {
  DataScene,
  PhasesScene,
  StandardsScene,
  TeamScene,
} from "@/components/website/scenes/free-scenes"
import { plans } from "@/lib/plan-passes"
import { WATERMARK } from "@/lib/watermark"
import { freeCells } from "@/lib/website"

type Key = ReturnType<typeof freeCells>[number]["key"]

const scenes: Record<Key, { isWide: boolean; scene: ReactNode }> = {
  phases: { isWide: true, scene: <PhasesScene /> },
  team: { isWide: false, scene: <TeamScene /> },
  standards: { isWide: false, scene: <StandardsScene /> },
  data: {
    isWide: true,
    scene: (
      <DataScene
        watermark={
          plans.academy_free.limits.pdfWithoutWatermark ? undefined : WATERMARK
        }
      />
    ),
  },
}

// What a team has from the first day without paying, each thing with a picture of its own,
// and one line for the supervisor.
export const FreeCells = () => (
  <LookFrame className="lg:grid-cols-3">
    {freeCells().map(({ key, name, text }) => (
      <LookCell
        key={key}
        className={scenes[key].isWide ? "lg:col-span-2" : undefined}
      >
        {scenes[key].scene}
        <LookCaption name={name}>{text}</LookCaption>
      </LookCell>
    ))}
    <LookCell className="px-(--look-pad) py-8 lg:col-span-3">
      <p className="look-caption">
        <span className="look-name">Supervisors never pay.</span> Their account
        is free, always.
      </p>
    </LookCell>
  </LookFrame>
)
