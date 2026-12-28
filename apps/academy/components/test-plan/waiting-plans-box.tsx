import Link from "next/link"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { phaseTitle } from "@/lib/project-routes"
import { toolPath } from "@/lib/project-paths"
import { DOE_PLAN } from "@/lib/tool-id"
import type { WaitingPlan } from "@/lib/test-plan"

// The test plans that wait for the supervisor, one row for each project. Each is decided
// above its own sheet.
export function WaitingPlansBox({ plans }: { plans: WaitingPlan[] }) {
  return (
    <TableBox title="Test plans">
      <DataTable
        label="Test plans"
        columns={["SN", "Project", "Phase", "Asked by", "Waiting", "Review"]}
        widths={widthsOf([
          "serial",
          "long",
          "text",
          "text",
          "standard",
          "short",
        ])}
        keepsLast
      >
        {plans.map(({ id, project, phase, askedBy, waited }, index) => (
          <DataRow key={id}>
            <DataCell label="SN">
              <span className="tabular-nums">{index + 1}</span>
            </DataCell>
            <DataCell label="Project">
              <Line>{project.name}</Line>
              <Line quiet className="whitespace-nowrap tabular-nums">
                {project.code}
              </Line>
            </DataCell>
            <DataCell label="Phase">
              <Line>{phaseTitle(phase)}</Line>
            </DataCell>
            <DataCell label="Asked by">
              <Line>{askedBy}</Line>
            </DataCell>
            <DataCell label="Waiting">
              <Line className="whitespace-nowrap">{waited}</Line>
            </DataCell>
            <DataCell label="Review">
              <Button asChild className="w-fit">
                <Link
                  href={toolPath(project.id, DOE_PLAN)}
                  aria-label={`Review the test plan of ${project.name}`}
                >
                  Review
                </Link>
              </Button>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
