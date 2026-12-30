import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { DemoFrame } from "@/components/demo/demo-frame"
import { LookFaces } from "@/components/look/faces"
import { LookFace } from "@/components/look/face"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookChip } from "@/components/look/panel"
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
        // Nothing to go back to, and the title still stands where it does on a phase.
        above={<span aria-hidden className="look-no-way-back" />}
        title={DEMO_TITLE}
        below={
          <div className="look-facts">
            <LookChip>{routes[DEMO_TRACK].name}</LookChip>
            <LookChip>Sample project</LookChip>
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
            <LookDetails>
              <LookDetail
                label={<span className="sr-only">Problem statement</span>}
                isWide
              >
                {DEMO_PROBLEM}
              </LookDetail>
              {facts.map(({ label, value }) => (
                <LookDetail key={label} label={label}>
                  <span className="tabular-nums">{value}</span>
                </LookDetail>
              ))}
            </LookDetails>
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
            <LookBlock title="Team" count={DEMO_TEAM.length}>
              <LookList
                label="Team"
                columns={{ name: "Name", facts: ["Role"] }}
                template="minmax(0, 1fr) minmax(0, 1fr)"
              >
                {DEMO_TEAM.map(({ name, roleText }) => (
                  <LookListRow
                    key={name}
                    name={
                      <LookListName
                        label="Name"
                        lead={<LookFace name={name} size="large" />}
                      >
                        <span className="look-list-title">{name}</span>
                      </LookListName>
                    }
                    facts={
                      <LookListFact label="Role">{roleText}</LookListFact>
                    }
                  />
                ))}
              </LookList>
            </LookBlock>
          </div>
        </div>
      </PageSheet>
    </DemoFrame>
  )
}
