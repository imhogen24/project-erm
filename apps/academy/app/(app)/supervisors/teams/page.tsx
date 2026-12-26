import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import {
  ProjectCell,
  SupervisorCell,
  TeamCell,
} from "@/components/supervisors/cells"
import { ReplaceSupervisor } from "@/components/supervisors/replace-dialog"
import { Line } from "@/components/table-line"
import { TEAMS_PATH } from "@/lib/groups"
import { supervisorLabels } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { myContext, orNotFound } from "@/lib/projects"
import { replaceButtonId, TEAMS_ID } from "@/lib/supervisor-requests"
import {
  listTeams,
  type SupervisedTeam,
  type TeamStatus,
} from "@/server/supervisors/read-teams"

function WaitingCell({ waiting }: Pick<SupervisedTeam, "waiting">) {
  return (
    <DataCell label="Phase waiting">
      {waiting ? (
        <Line
          className={
            waiting.isLong
              ? "whitespace-nowrap text-destructive"
              : "whitespace-nowrap"
          }
        >
          P{waiting.phase}, {waiting.text}
        </Line>
      ) : (
        <Line>-</Line>
      )}
    </DataCell>
  )
}

function Status({ status }: { status: TeamStatus }) {
  switch (status.kind) {
    case "in_place":
      return <Line>In place</Line>
    case "waiting":
      return (
        <>
          <Line>Waiting for {status.name} to accept</Line>
          <Line quiet className="whitespace-nowrap">
            {shownDay(dayOf(status.since))}
          </Line>
        </>
      )
    case "declined":
      return <Line className="text-destructive">{status.name} declined</Line>
    case "refused":
      return (
        <Line className="text-destructive">
          {status.name} can no longer supervise
        </Line>
      )
  }
}

// Where the keyboard goes on when a search no longer holds the row whose
// supervisor was replaced: the next rows, the ones before, then the box.
const focusAfter = (teams: SupervisedTeam[], index: number) =>
  [...teams.slice(index + 1), ...teams.slice(0, index).toReversed()]
    .map(({ projectId }) => replaceButtonId(projectId))
    .concat(TEAMS_ID)

function TeamsTable({ teams }: { teams: SupervisedTeam[] }) {
  return (
    <DataTable
      label="Teams"
      columns={[
        "SN",
        "Project",
        "Team",
        "Supervisor",
        "Phase waiting",
        "Status",
        "Decision",
      ]}
      widths={widthsOf([
        "serial",
        "text",
        "text",
        "text",
        "standard",
        "text",
        "short",
      ])}
      keepsLast
    >
      {teams.map((team, index) => (
        <DataRow key={team.projectId}>
          <DataCell label="SN">
            <span className="tabular-nums">{index + 1}</span>
          </DataCell>
          <ProjectCell project={team.project} />
          <TeamCell team={team} />
          <SupervisorCell supervisor={team.supervisor} />
          <WaitingCell waiting={team.waiting} />
          <DataCell label="Status">
            <Status status={team.status} />
          </DataCell>
          <DataCell label="Decision">
            <ReplaceSupervisor
              projectId={team.projectId}
              project={team.project.name}
              supervisor={team.supervisor?.name}
              titleLabel={supervisorLabels(team.teamKind).title}
              {...team.replace}
              focusAfter={focusAfter(teams, index)}
            />
          </DataCell>
        </DataRow>
      ))}
    </DataTable>
  )
}

// The teams under way and who supervises them, for the contacts of a department
// or an association and for IMHOGEN's staff, who replace a supervisor here.
// Anyone else gets the 404.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const { q } = await searchParams
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? ""

  const teams = await orNotFound(
    listTeams({ ctx: await myContext(), input: { search } })
  )

  return (
    <AppFrame current={TEAMS_PATH}>
      <PageSheet
        title="Teams and supervisors"
        toolbar={
          <ListSearch
            label="Search teams and supervisors"
            placeholder="Search by project or supervisor"
            query={search}
          />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {/* Takes the focus when no row is left. */}
          <div id={TEAMS_ID} tabIndex={-1} className="outline-none">
            <TableBox title="Teams">
              {teams.length === 0 ? (
                <EmptyState
                  size="inline"
                  className="p-4"
                  drawing={search === "" ? "flange" : "bracket"}
                  title={
                    search === "" ? "No teams yet" : "No teams match the search"
                  }
                />
              ) : (
                <TeamsTable teams={teams} />
              )}
            </TableBox>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
