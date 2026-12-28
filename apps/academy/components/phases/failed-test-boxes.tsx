import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { ExplainTest } from "@/components/phases/explain-test"
import { Line, LineLink } from "@/components/table-line"
import {
  MUST_PASS,
  NOT_RUN,
  testTitle,
  type FailedTest,
} from "@/lib/failed-tests"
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
    <DataCell label={label}>
      {isSafety ? (
        <Line className="text-destructive">{MUST_PASS}</Line>
      ) : text ? (
        // Its words may break anywhere, so it needs a least width of its own.
        <Line typed className="@xl:min-w-36">
          {text}
        </Line>
      ) : (
        <Line className="text-destructive">Missing</Line>
      )}
    </DataCell>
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
    <TableBox title="Failed tests">
      {possibleFrom && (
        <p className="border-b border-foreground/20 px-4 py-2.5 text-sm text-muted-foreground">
          Thesis-only pass possible from {shownDay(possibleFrom)}
        </p>
      )}
      <DataTable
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
        widths={widthsOf([
          "long",
          "short",
          "short",
          "short",
          "long",
          "long",
          ...(mayExplain ? (["short"] as const) : []),
        ])}
        keepsLast={mayExplain}
      >
        {tests.map((test) => {
          const isSafety = test.kind === "Safety"

          return (
            <DataRow key={test.id}>
              <DataCell label="Test">
                <Line>{testTitle(test)}</Line>
              </DataCell>
              <DataCell label="Kind">
                <Line>{test.kind}</Line>
              </DataCell>
              <DataCell label="Needed">
                <Line className="tabular-nums">{test.needed}</Line>
              </DataCell>
              <DataCell label="Found">
                <Line typed>{test.found ?? NOT_RUN}</Line>
              </DataCell>
              <TextCell label={WHY} text={test.why} isSafety={isSafety} />
              <TextCell label={NEXT} text={test.next} isSafety={isSafety} />
              {mayExplain && (
                <DataCell label="Explain">
                  {isSafety ? (
                    <Line>-</Line>
                  ) : (
                    <ExplainTest
                      projectId={projectId}
                      workbook={workbook}
                      test={test}
                    />
                  )}
                </DataCell>
              )}
            </DataRow>
          )
        })}
      </DataTable>
    </TableBox>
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
    <DataTable
      label="Limitations and future work"
      columns={["Phase", "Test", "Needed", "Found", "Why", NEXT]}
      widths={widthsOf([
        "text",
        "text",
        "standard",
        "standard",
        "long",
        "long",
      ])}
    >
      {limitations.flatMap(({ phase, tests }) =>
        tests.map((test) => (
          <DataRow key={`${phase.workbook} ${test.id}`}>
            <DataCell label="Phase">
              <LineLink href={phasePath(projectId, phase.workbook)}>
                {phaseTitle(phase)}
              </LineLink>
            </DataCell>
            <DataCell label="Test">
              <Line>{testTitle(test)}</Line>
            </DataCell>
            <DataCell label="Needed">
              <Line className="tabular-nums">{test.needed}</Line>
            </DataCell>
            <DataCell label="Found">
              <Line typed className="@xl:min-w-20">
                {test.found ?? NOT_RUN}
              </Line>
            </DataCell>
            <TextCell label="Why" text={test.why} />
            <TextCell label={NEXT} text={test.next} />
          </DataRow>
        ))
      )}
    </DataTable>
  )
}

// On the page of the last phase: what the thesis says of those tests.
export function LimitationsBox(props: {
  projectId: string
  limitations: Limitations
}) {
  return (
    <TableBox title="Limitations and future work">
      <LimitationsTable {...props} />
    </TableBox>
  )
}
