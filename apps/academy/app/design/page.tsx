import type { Metadata } from "next"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { DemoFoot } from "@/components/demo/demo-frame"
import { ControlsPart } from "@/components/design/controls-part"
import { DesignFrame } from "@/components/design/design-frame"
import { KeptPart } from "@/components/design/kept-part"
import { MessagesPart } from "@/components/design/messages-part"
import { OnePhase } from "@/components/design/one-phase"
import { PanelsPart } from "@/components/design/panels-part"
import { RingsPart } from "@/components/design/rings-part"
import { RowsPart } from "@/components/design/rows-part"
import { ColoursPart, ScalePart } from "@/components/design/scale-part"
import {
  DEMO_PHASES,
  DEMO_PROBLEM,
  DEMO_TEAM,
  DEMO_TITLE,
  DEMO_TRACK,
  demoPhaseTree,
} from "@/lib/demo-project"
import { demoKept } from "@/lib/demo-kept"
import { routes } from "@/lib/project-routes"
import { START_HREF } from "@/lib/website"

// Nothing leads here, and a search engine leaves it out. It is not in app/robots.ts, as a
// page that may not be read cannot say so.
export const metadata: Metadata = {
  title: "The family · IMHOGEN Academy",
  robots: { index: false, follow: false },
}

// Every part Academy's screens are made of, as the real thing, with the sample project in it:
// no session and no database read.
export default function DesignPage() {
  const names = DEMO_PHASES.map(({ phase }) => phase.name)

  return (
    <DesignFrame
      phases={demoPhaseTree()}
      title={DEMO_TITLE}
      mark={routes[DEMO_TRACK].mark}
      foot={<DemoFoot />}
      start={{ href: START_HREF, label: "Start Project" }}
    >
      <PageSheet
        above={<span aria-hidden className="look-no-way-back" />}
        title="The family"
        below={
          <p className="look-facts">
            Every part of Academy, as it is used. Press, type and open them.
          </p>
        }
      >
        <div className="look-design">
          <section
            id="phase"
            aria-label="One phase"
            className="look-design-part"
          >
            <OnePhase phases={DEMO_PHASES} />
          </section>
          <RingsPart />
          <ScalePart />
          <ColoursPart />
          <ControlsPart phases={names} />
          <RowsPart />
          <KeptPart {...demoKept()} />
          <PanelsPart phases={names} team={DEMO_TEAM} problem={DEMO_PROBLEM} />
          <MessagesPart />
        </div>
      </PageSheet>
    </DesignFrame>
  )
}
