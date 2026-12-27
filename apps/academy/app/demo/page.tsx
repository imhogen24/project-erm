import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { DemoFrame } from "@/components/demo/demo-frame"
import { PhaseChip } from "@/components/phases/phase-chip"
import { Line } from "@/components/table-line"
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
import { phaseTitle, routes } from "@/lib/project-routes"

// Overview of the public demo project: no session and no database read.
export default function DemoOverviewPage() {
  return (
    <DemoFrame current={DEMO_PATH}>
      <PageSheet
        title={DEMO_TITLE}
        below={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <Badge variant="secondary" className="whitespace-normal">
              {routes[DEMO_TRACK].name}
            </Badge>
            <Badge variant="secondary">Sample project</Badge>
          </div>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="About the project">
            <FieldGrid>
              <FieldItem label="Problem statement" wide>
                <Line>{DEMO_PROBLEM}</Line>
              </FieldItem>
              <FieldItem label="Level">
                <Line>{DEMO_LEVEL}</Line>
              </FieldItem>
              <FieldItem label="Budget cap">
                <Line className="tabular-nums">{DEMO_BUDGET_CAP}</Line>
              </FieldItem>
              <FieldItem label="Maximum dry mass">
                <Line className="tabular-nums">{DEMO_MAX_DRY_MASS}</Line>
              </FieldItem>
            </FieldGrid>
          </TableBox>
          <TableBox title="Team">
            <DataTable
              label="Team"
              columns={["Name", "Role"]}
              widths={widthsOf(["text", "long"])}
            >
              {DEMO_TEAM.map(({ name, roleText }) => (
                <DataRow key={name}>
                  <DataCell label="Name">
                    <span className="font-medium">{name}</span>
                  </DataCell>
                  <DataCell label="Role">
                    <span>{roleText}</span>
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
          <TableBox title="Phases">
            <DataTable
              label="Phases"
              columns={["Phase", "Status", "Target date"]}
              widths={widthsOf(["long", "standard", "standard"])}
            >
              {DEMO_PHASES.map(({ phase, state, targetDate, isOpened }) =>
                isOpened ? (
                  <DataRow key={phase.number} className="link-tile relative">
                    <DataCell label="Phase">
                      <Link
                        href={phasePath(DEMO_PROJECT_ID, phase.workbook)}
                        className="stretched-link font-medium"
                      >
                        {phaseTitle(phase)}
                      </Link>
                    </DataCell>
                    <DataCell label="Status">
                      <PhaseChip state={state} />
                    </DataCell>
                    <DataCell label="Target date">
                      <span className="whitespace-nowrap">
                        {shownDay(targetDate)}
                      </span>
                    </DataCell>
                  </DataRow>
                ) : (
                  <DataRow key={phase.number}>
                    <DataCell label="Phase">
                      <span>{phaseTitle(phase)}</span>
                    </DataCell>
                    <DataCell label="Status">
                      <PhaseChip state={state} />
                    </DataCell>
                    <DataCell label="Target date">
                      <span className="whitespace-nowrap">
                        {shownDay(targetDate)}
                      </span>
                    </DataCell>
                  </DataRow>
                )
              )}
            </DataTable>
          </TableBox>
        </div>
      </PageSheet>
    </DemoFrame>
  )
}
