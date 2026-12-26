import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { Line, LineLink } from "@/components/table-line"
import { reviewDecisionNames } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { phasePath, REVIEWS_PATH } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { myContext, orNotFound } from "@/lib/projects"
import {
  listReviews,
  type DecidedReview,
  type WaitingReview,
} from "@/server/phases/read-reviews"

const shown = (time: Date) => shownDay(dayOf(time))

function ProjectCell({ project }: Pick<WaitingReview, "project">) {
  return (
    <DataCell label="Project">
      <Line>{project.name}</Line>
      <Line quiet className="whitespace-nowrap tabular-nums">
        {project.code}
      </Line>
    </DataCell>
  )
}

function WaitingBox({ reviews }: { reviews: WaitingReview[] }) {
  return (
    <TableBox title="Waiting for you">
      {reviews.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nothing to review" />
      ) : (
        <DataTable
          label="Waiting for you"
          columns={[
            "SN",
            "Project",
            "Phase",
            "Submitted",
            "Target date",
            "Review",
          ]}
          widths={widthsOf([
            "serial",
            "long",
            "text",
            "standard",
            "short",
            "short",
          ])}
          keepsLast
        >
          {reviews.map(
            ({ id, project, phase, isLate, targetDate, ...review }, index) => (
              <DataRow key={id}>
                <DataCell label="SN">
                  <span className="tabular-nums">{index + 1}</span>
                </DataCell>
                <ProjectCell project={project} />
                <DataCell label="Phase">
                  <Line>{phaseTitle(phase)}</Line>
                  <Line quiet>{phase.gate}</Line>
                </DataCell>
                <DataCell label="Submitted">
                  <Line className="whitespace-nowrap">{review.waited}</Line>
                  <Line quiet className="whitespace-nowrap">
                    {shown(review.submittedAt)}
                  </Line>
                  <Line quiet>{review.submittedBy}</Line>
                </DataCell>
                <DataCell label="Target date">
                  <Line
                    className={
                      isLate
                        ? "whitespace-nowrap text-destructive"
                        : "whitespace-nowrap"
                    }
                  >
                    {shownDay(targetDate ?? "-")}
                    {isLate && <span className="sr-only"> (passed)</span>}
                  </Line>
                </DataCell>
                <DataCell label="Review">
                  <Button asChild className="w-fit">
                    <Link
                      href={phasePath(project.id, phase.workbook)}
                      aria-label={`Review ${phaseTitle(phase)} of ${project.name}`}
                    >
                      Review
                    </Link>
                  </Button>
                </DataCell>
              </DataRow>
            )
          )}
        </DataTable>
      )}
    </TableBox>
  )
}

function DecidedBox({ reviews }: { reviews: DecidedReview[] }) {
  return (
    <TableBox title="Decided">
      {reviews.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nothing decided yet" />
      ) : (
        <DataTable
          label="Decided"
          columns={["SN", "Project", "Phase", "Decision", "Decided"]}
          widths={widthsOf(["serial", "long", "text", "short", "standard"])}
        >
          {reviews.map(({ id, project, phase, decision, decidedAt }, index) => (
            <DataRow key={id}>
              <DataCell label="SN">
                <span className="tabular-nums">{index + 1}</span>
              </DataCell>
              <ProjectCell project={project} />
              <DataCell label="Phase">
                <LineLink href={phasePath(project.id, phase.workbook)}>
                  {phaseTitle(phase)}
                </LineLink>
                <Line quiet>{phase.gate}</Line>
              </DataCell>
              <DataCell label="Decision">
                <Line
                  className={
                    decision === "sent_back"
                      ? "whitespace-nowrap text-destructive"
                      : "whitespace-nowrap"
                  }
                >
                  {reviewDecisionNames[decision]}
                </Line>
              </DataCell>
              <DataCell label="Decided">
                <Line className="whitespace-nowrap">{shown(decidedAt)}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}

// Every phase that waits for this supervisor, from all their teams, and what they
// decided last. Whoever supervises no project gets the 404.
export default async function Page() {
  const { waiting, decided } = await orNotFound(
    listReviews({ ctx: await myContext() })
  )

  return (
    <AppFrame current={REVIEWS_PATH}>
      <PageSheet
        title="Phases to review"
        below={
          <p className="text-sm text-muted-foreground">
            {waiting.length} waiting
          </p>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <WaitingBox reviews={waiting} />
          <DecidedBox reviews={decided} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
