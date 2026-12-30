import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { LookState } from "@/components/look/state"
import { AppFrame } from "@/components/app-frame"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import {
  ProjectName,
  SupervisorFact,
  TeamFact,
} from "@/components/supervisors/cells"
import { ReplaceSupervisor } from "@/components/supervisors/replace-dialog"
import { Line } from "@/components/table-line"
import { TEAMS_PATH } from "@/lib/groups"
import { supervisorLabels } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { myContext, orNotFound } from "@/lib/projects"
import { lastChosenText } from "@/lib/replacement-fields"
import { replaceButtonId, TEAMS_ID } from "@/lib/supervisor-requests"
import {
  isToChoose,
  listTeams,
  type SupervisedTeam,
  type TeamStatus,
} from "@/server/supervisors/read-teams"

function Status({ status }: { status: TeamStatus }) {
  switch (status.kind) {
    case "in_place":
      return <LookState kind="supervisor" is="in_place" />
    case "asked":
      return <LookState kind="supervisor" is="replacement_asked" />
    case "waiting":
      return (
        <>
          <LookState kind="supervisor" is="chosen">
            Waiting for {status.name} to accept
          </LookState>
          <Line className="whitespace-nowrap">
            {shownDay(dayOf(status.since))}
          </Line>
        </>
      )
    case "declined":
    case "refused":
    case "unanswered":
      return (
        <LookState kind="supervisor" is="lost">
          {lastChosenText(status)}
        </LookState>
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
    <LookList
      label="Teams"
      isBare
      columns={{
        name: "Project",
        state: "Status",
        facts: ["Team", "Supervisor", "Phase waiting"],
        action: "Decision",
      }}
      template="minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.1fr) 8.75rem 7rem minmax(5rem, max-content)"
    >
      {teams.map((team, index) => (
        <LookListRow
          key={team.projectId}
          name={<ProjectName project={team.project} />}
          state={
            <LookListState
              label="Status"
              isLong={team.status.kind !== "in_place"}
            >
              <Status status={team.status} />
            </LookListState>
          }
          facts={
            <>
              <TeamFact team={team} />
              <SupervisorFact supervisor={team.supervisor} />
              <LookListFact label="Phase waiting">
                {team.waiting && (
                  <span
                    data-long={team.waiting.isLong}
                    className="look-long-wait"
                  >
                    P{team.waiting.phase}, {team.waiting.text}
                  </span>
                )}
              </LookListFact>
            </>
          }
          action={
            <LookListAction label="Decision">
              <ReplaceSupervisor
                projectId={team.projectId}
                project={team.project.name}
                supervisor={team.supervisor?.name}
                titleLabel={supervisorLabels(team.teamKind).title}
                {...team.replace}
                isNeeded={isToChoose(team.status)}
                focusAfter={focusAfter(teams, index)}
              />
            </LookListAction>
          }
        />
      ))}
    </LookList>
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
            placeholder="Project or supervisor"
            query={search}
          />
        }
      >
        <div className="look-page">
          {/* Takes the focus when no row is left. */}
          <LookBlock id={TEAMS_ID} title="Teams" count={teams.length}>
            {teams.length === 0 ? (
              <EmptyState
                drawing={search === "" ? "flange" : "bracket"}
                title={
                  search === "" ? "No teams yet" : "No teams match the search"
                }
              />
            ) : (
              <TeamsTable teams={teams} />
            )}
          </LookBlock>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
