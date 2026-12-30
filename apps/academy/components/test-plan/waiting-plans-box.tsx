import Link from "next/link"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookState } from "@/components/look/state"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookWait } from "@/components/look/wait"
import { phaseTitle } from "@/lib/project-routes"
import { toolPath } from "@/lib/project-paths"
import { DOE_PLAN } from "@/lib/tool-id"
import type { WaitingPlan } from "@/lib/test-plan"

// The test plans that wait for the supervisor, one row for each project. Each is decided
// above its own sheet.
export function WaitingPlansBox({
  plans,
  now,
}: {
  plans: WaitingPlan[]
  now: Date
}) {
  return (
    <LookBlock title="Test plans" count={plans.length}>
      <LookList
        label="Test plans"
        columns={{
          name: "Project",
          facts: ["Phase", "Asked by", "Waiting"],
          action: "Review",
        }}
        template="minmax(0, 1.3fr) minmax(0, 1fr) 10.5rem 15rem 4.75rem"
      >
        {plans.map(({ id, project, phase, askedBy, askedAt }) => (
          <LookListRow
            key={id}
            opens
            name={
              <LookListName label="Project">
                <span className="look-list-title">{project.name}</span>
                <span className="tabular-nums">{project.code}</span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Phase">
                  <span className="look-ink-full">{phaseTitle(phase)}</span>
                  <LookState kind="test_plan" is="waiting" />
                </LookListFact>
                <LookListFact label="Asked by" says>
                  {askedBy}
                </LookListFact>
                <LookListFact label="Waiting">
                  <LookWait since={askedAt} now={now} />
                </LookListFact>
              </>
            }
            action={
              <LookListAction label="Review">
                <Button asChild variant="secondary">
                  <Link
                    href={toolPath(project.id, DOE_PLAN)}
                    className="stretched-link"
                    aria-label={`Review the test plan of ${project.name}`}
                  >
                    Review
                  </Link>
                </Button>
              </LookListAction>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
