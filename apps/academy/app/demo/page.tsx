import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { DemoFrame } from "@/components/demo/demo-frame"
import { LookFaces } from "@/components/look/faces"
import { LookFace } from "@/components/look/face"
import { LookFact, LookGroup, LookItem, LookRows } from "@/components/look/rows"
import { DialPanel } from "@/components/projects/next-panel"
import { PhaseRows } from "@/components/projects/road-rows"
import {
  DEMO_BUDGET_CAP,
  DEMO_LEVEL,
  DEMO_MAX_DRY_MASS,
  DEMO_PHASES,
  DEMO_PROBLEM,
  DEMO_TEAM,
  DEMO_TITLE,
  DEMO_TRACK,
} from "@/lib/demo-project"
import { DEMO_PATH, DEMO_PROJECT_ID, phasePath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { progressOf } from "@/lib/road-progress"

const facts = [
  { label: "Level", value: DEMO_LEVEL },
  { label: "Budget cap", value: DEMO_BUDGET_CAP },
  { label: "Maximum dry mass", value: DEMO_MAX_DRY_MASS },
]

// Overview of the public demo project: no session and no database read.
export default function DemoOverviewPage() {
  const progress = progressOf(
    DEMO_TRACK,
    DEMO_PHASES.map(({ phase, state }) => ({
      workbook: phase.workbook,
      state,
      isThesisOnly: false,
    }))
  )

  return (
    <DemoFrame current={DEMO_PATH}>
      <PageSheet
        title={DEMO_TITLE}
        below={
          <div className="look-facts">
            <Badge variant="secondary" className="whitespace-normal">
              {routes[DEMO_TRACK].name}
            </Badge>
            <Badge variant="secondary">Sample project</Badge>
            <LookFaces names={DEMO_TEAM.map(({ name }) => name)} />
          </div>
        }
      >
        <div className="look-overview">
          <DialPanel
            title="About the project"
            parts={progress.parts}
            count={`${progress.approved} of ${progress.total}`}
            counted="approved"
          >
            <dl className="flex flex-col gap-4 text-sm">
              <div>
                <dt className="sr-only">Problem statement</dt>
                <dd className="max-w-[75ch] leading-6 text-foreground">
                  {DEMO_PROBLEM}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-8 gap-y-2">
                {facts.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-foreground tabular-nums">{value}</dd>
                  </div>
                ))}
              </div>
            </dl>
          </DialPanel>
          <div className="look-columns">
            <PhaseRows
              phases={DEMO_PHASES.map(
                ({ phase, state, targetDate, isOpened }) => ({
                  phase,
                  state,
                  targetDate,
                  href: isOpened
                    ? phasePath(DEMO_PROJECT_ID, phase.workbook)
                    : undefined,
                })
              )}
            />
            <LookGroup title="Team" count={DEMO_TEAM.length}>
              <LookRows label="Team" columns={["Name", "Role"]}>
                {DEMO_TEAM.map(({ name, roleText }) => (
                  <LookItem key={name} className="look-member">
                    <LookFact className="flex items-center gap-2.5">
                      <LookFace name={name} className="size-6" />
                      <span className="look-item-name">{name}</span>
                    </LookFact>
                    <LookFact>{roleText}</LookFact>
                  </LookItem>
                ))}
              </LookRows>
            </LookGroup>
          </div>
        </div>
      </PageSheet>
    </DemoFrame>
  )
}
