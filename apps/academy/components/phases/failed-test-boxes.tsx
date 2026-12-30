import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListText,
} from "@/components/look/list"
import { StateRing } from "@/components/look/state"
import { ExplainTest } from "@/components/phases/explain-test"
import { Line, LineLink } from "@/components/table-line"
import {
  MUST_PASS,
  NOT_RUN,
  testTitle,
  type FailedTest,
} from "@/lib/failed-tests"
import { FAILED_TESTS_ID } from "@/lib/phase-page"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle, type Phase } from "@/lib/project-routes"

const WHY = "Why it failed, or was not run"

const NEXT = "What should be done next"

// One of the team's two texts. A safety test must pass, so it takes none.
function TextCell({
  label,
  text,
  isSafety = false,
}: {
  label: string
  text?: string
  isSafety?: boolean
}) {
  return (
    <LookListText label={label} says>
      {isSafety ? (
        <span className="look-ink-full">{MUST_PASS}</span>
      ) : text ? (
        <Line typed className="look-ink-full">
          {text}
        </Line>
      ) : (
        <span className="look-ink-wrong">Missing</span>
      )}
    </LookListText>
  )
}

// The tests of a phase that failed or were not run, in the order of the sheet. The last
// column is there only for a student while the phase is open.
export function FailedTestsBox({
  projectId,
  workbook,
  tests,
  possibleFrom,
  mayExplain = false,
}: {
  projectId: string
  workbook: string
  tests: FailedTest[]
  // The phase's target date. Left out once it is approved.
  possibleFrom?: string
  mayExplain?: boolean
}) {
  return (
    <LookBlock
      id={FAILED_TESTS_ID}
      title="Failed tests"
      ring="failed"
      count={tests.length}
      end={
        possibleFrom && (
          <span className="look-block-note">
            Thesis-only pass possible from {shownDay(possibleFrom)}
          </span>
        )
      }
    >
      <LookList
        label="Failed tests"
        columns={{
          name: "Test",
          facts: ["Kind", "Needed", "Found"],
          action: mayExplain ? "Explain" : undefined,
          texts: [WHY, NEXT],
        }}
        template={`minmax(0, 1.4fr) max-content minmax(0, 1fr) minmax(0, 1fr)${mayExplain ? " max-content" : ""}`}
        className="look-list-signs"
      >
        {tests.map((test) => {
          const isSafety = test.kind === "Safety"

          return (
            <LookListRow
              key={test.id}
              name={
                <LookListName
                  label="Test"
                  lead={<StateRing kind="check" is="failed" />}
                >
                  <span className="look-list-title">{testTitle(test)}</span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Kind">
                    <span>{test.kind}</span>
                  </LookListFact>
                  <LookListFact label="Needed" says className="tabular-nums">
                    <span>{test.needed}</span>
                  </LookListFact>
                  <LookListFact label="Found" says>
                    <Line typed>{test.found ?? NOT_RUN}</Line>
                  </LookListFact>
                </>
              }
              texts={
                <>
                  <TextCell label={WHY} text={test.why} isSafety={isSafety} />
                  <TextCell label={NEXT} text={test.next} isSafety={isSafety} />
                </>
              }
              action={
                mayExplain && (
                  <LookListAction label="Explain">
                    {!isSafety && (
                      <ExplainTest
                        projectId={projectId}
                        workbook={workbook}
                        test={test}
                      />
                    )}
                  </LookListAction>
                )
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}

type Limitations = { phase: Phase; tests: FailedTest[] }[]

// The tests that still failed when a phase was approved for the thesis only, by phase.
export function LimitationsTable({
  projectId,
  limitations,
}: {
  projectId: string
  limitations: Limitations
}) {
  return (
    <LookList
      label="Limitations and future work"
      columns={{
        name: "Test",
        facts: ["Phase", "Needed", "Found"],
        texts: ["Why", NEXT],
      }}
      template="minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)"
      className="look-list-signs"
    >
      {limitations.flatMap(({ phase, tests }) =>
        tests.map((test) => (
          <LookListRow
            key={`${phase.workbook} ${test.id}`}
            name={
              <LookListName
                label="Test"
                lead={<StateRing kind="check" is="failed" />}
              >
                <span className="look-list-title">{testTitle(test)}</span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Phase">
                  <LineLink isLined href={phasePath(projectId, phase.workbook)}>
                    {phaseTitle(phase)}
                  </LineLink>
                </LookListFact>
                <LookListFact label="Needed" says className="tabular-nums">
                  <span>{test.needed}</span>
                </LookListFact>
                <LookListFact label="Found" says>
                  <Line typed>{test.found ?? NOT_RUN}</Line>
                </LookListFact>
              </>
            }
            texts={
              <>
                <TextCell label="Why" text={test.why} />
                <TextCell label={NEXT} text={test.next} />
              </>
            }
          />
        ))
      )}
    </LookList>
  )
}

// On the page of the last phase: what the thesis says of those tests.
export function LimitationsBox(props: {
  projectId: string
  limitations: Limitations
}) {
  return (
    <LookBlock title="Limitations and future work">
      <LimitationsTable {...props} />
    </LookBlock>
  )
}
