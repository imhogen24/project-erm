import { Fragment } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { AppFrame } from "@/components/app-frame"
import { ChangeLimit } from "@/components/limits/change-limit"
import { ChangeReviewMinutes } from "@/components/limits/change-review-minutes"
import { Line } from "@/components/table-line"
import { dayOf } from "@/lib/project-calendar"
import { limitRules, NOT_SET, numberText } from "@/lib/project-limits"
import { limitsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readLimits } from "@/server/limits/read-limits"

// The limits the project's checks read. Its confirmed supervisor changes them,
// and everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { limits, mayChange, approval } = await orNotFound(
    readLimits({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={limitsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Limits"
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Limits of this project">
            {limits.length === 0 ? (
              <EmptyState size="inline" className="p-4" title="No limits yet" />
            ) : (
              <DataTable
                label="Limits of this project"
                columns={[
                  "Limit",
                  "Value",
                  "Unit",
                  "Rule",
                  "Used in",
                  "Last changed",
                  ...(mayChange ? ["Change"] : []),
                ]}
                widths={widthsOf([
                  "text",
                  "short",
                  "short",
                  "short",
                  "text",
                  "standard",
                  ...(mayChange ? (["short"] as const) : []),
                ])}
                keepsLast={mayChange}
              >
                {limits.map((limit) => (
                  <DataRow key={limit.key}>
                    <DataCell label="Limit">
                      <Line>{limit.name}</Line>
                    </DataCell>
                    <DataCell label="Value">
                      <Line className="whitespace-nowrap tabular-nums">
                        {limit.value === null
                          ? NOT_SET
                          : numberText(limit.value, limit.decimals)}
                      </Line>
                    </DataCell>
                    <DataCell label="Unit">
                      <Line>{limit.unit ?? "-"}</Line>
                    </DataCell>
                    <DataCell label="Rule">
                      <Line className="whitespace-nowrap">
                        {limitRules[limit.rule]}
                      </Line>
                    </DataCell>
                    <DataCell label="Used in">
                      {limit.usedIn.length === 0 ? (
                        <Line>-</Line>
                      ) : (
                        limit.usedIn.map(({ phase, checks }) => (
                          <Fragment key={phase}>
                            <Line>{phase}</Line>
                            {checks.map((check) => (
                              <Line key={check} quiet>
                                {check}
                              </Line>
                            ))}
                          </Fragment>
                        ))
                      )}
                    </DataCell>
                    <DataCell label="Last changed">
                      {limit.lastChanged ? (
                        <>
                          <Line className="whitespace-nowrap">
                            {shownDay(dayOf(limit.lastChanged.at))}
                          </Line>
                          <Line quiet>{limit.lastChanged.by}</Line>
                        </>
                      ) : (
                        <Line>-</Line>
                      )}
                    </DataCell>
                    {mayChange && (
                      <DataCell label="Change">
                        <ChangeLimit
                          projectId={projectId}
                          limit={limit.key}
                          name={limit.name}
                          value={
                            limit.value === null ? "" : String(limit.value)
                          }
                        />
                      </DataCell>
                    )}
                  </DataRow>
                ))}
              </DataTable>
            )}
          </TableBox>
          <TableBox title="Approval">
            <DataTable
              label="Approval"
              columns={[
                "Rule",
                "Value",
                "Applies to",
                "Last changed",
                ...(approval.mayChange ? ["Change"] : []),
              ]}
              widths={widthsOf([
                "long",
                "short",
                "text",
                "standard",
                ...(approval.mayChange ? (["short"] as const) : []),
              ])}
              keepsLast={approval.mayChange}
            >
              <DataRow>
                <DataCell label="Rule">
                  <Line>
                    Finished review minutes before a phase is approved
                  </Line>
                </DataCell>
                <DataCell label="Value">
                  <Line className="whitespace-nowrap">
                    {approval.required ? "Required" : "Not required"}
                  </Line>
                </DataCell>
                <DataCell label="Applies to">
                  <Line>Every project in {approval.workspaceName}</Line>
                </DataCell>
                <DataCell label="Last changed">
                  {approval.lastChanged ? (
                    <>
                      <Line className="whitespace-nowrap">
                        {shownDay(dayOf(approval.lastChanged.at))}
                      </Line>
                      <Line quiet>{approval.lastChanged.by}</Line>
                    </>
                  ) : (
                    <Line>-</Line>
                  )}
                </DataCell>
                {approval.mayChange && (
                  <DataCell label="Change">
                    <ChangeReviewMinutes
                      projectId={projectId}
                      required={approval.required}
                      workspaceName={approval.workspaceName}
                    />
                  </DataCell>
                )}
              </DataRow>
            </DataTable>
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
