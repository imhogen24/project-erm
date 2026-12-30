import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { LookMark } from "@/components/look/mark"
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
    <LookCell part="text" label={label} showsLabel>
      {isSafety ? (
        <span className="text-destructive">{MUST_PASS}</span>
      ) : text ? (
        <Line typed className="text-foreground">
          {text}
        </Line>
      ) : (
        <span className="text-destructive">Missing</span>
      )}
    </LookCell>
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
    <LookGroup
      id={FAILED_TESTS_ID}
      title="Failed tests"
      count={tests.length}
      note={
        possibleFrom &&
        `Thesis-only pass possible from ${shownDay(possibleFrom)}`
      }
    >
      <LookRows
        label="Failed tests"
        columns={[
          "Test",
          "Kind",
          "Needed",
          "Found",
          WHY,
          NEXT,
          ...(mayExplain ? ["Explain"] : []),
        ]}
      >
        {tests.map((test) => {
          const isSafety = test.kind === "Safety"

          return (
            <LookEntry key={test.id} mark={<LookMark is="failed" />}>
              <LookCell part="name" label="Test">
                <span className="look-entry-name">{testTitle(test)}</span>
              </LookCell>
              <LookLine>
                <LookCell label="Kind">
                  <span>{test.kind}</span>
                </LookCell>
                <LookCell label="Needed" showsLabel className="tabular-nums">
                  <span>{test.needed}</span>
                </LookCell>
                <LookCell label="Found" showsLabel>
                  <Line typed>{test.found ?? NOT_RUN}</Line>
                </LookCell>
              </LookLine>
              <TextCell label={WHY} text={test.why} isSafety={isSafety} />
              <TextCell label={NEXT} text={test.next} isSafety={isSafety} />
              {mayExplain && (
                <LookCell
                  part="act"
                  label="Explain"
                  className={isSafety ? "look-said" : undefined}
                >
                  {isSafety ? (
                    <span>-</span>
                  ) : (
                    <ExplainTest
                      projectId={projectId}
                      workbook={workbook}
                      test={test}
                    />
                  )}
                </LookCell>
              )}
            </LookEntry>
          )
        })}
      </LookRows>
    </LookGroup>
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
    <LookRows
      label="Limitations and future work"
      columns={["Phase", "Test", "Needed", "Found", "Why", NEXT]}
    >
      {limitations.flatMap(({ phase, tests }) =>
        tests.map((test) => (
          <LookEntry
            key={`${phase.workbook} ${test.id}`}
            mark={<LookMark is="failed" />}
          >
            <LookCell part="state" label="Phase" className="look-links">
              <LineLink href={phasePath(projectId, phase.workbook)}>
                {phaseTitle(phase)}
              </LineLink>
            </LookCell>
            <LookCell part="name" label="Test">
              <span className="look-entry-name">{testTitle(test)}</span>
            </LookCell>
            <LookLine>
              <LookCell label="Needed" showsLabel className="tabular-nums">
                <span>{test.needed}</span>
              </LookCell>
              <LookCell label="Found" showsLabel>
                <Line typed>{test.found ?? NOT_RUN}</Line>
              </LookCell>
            </LookLine>
            <TextCell label="Why" text={test.why} />
            <TextCell label={NEXT} text={test.next} />
          </LookEntry>
        ))
      )}
    </LookRows>
  )
}

// On the page of the last phase: what the thesis says of those tests.
export function LimitationsBox(props: {
  projectId: string
  limitations: Limitations
}) {
  return (
    <LookGroup title="Limitations and future work">
      <LimitationsTable {...props} />
    </LookGroup>
  )
}
