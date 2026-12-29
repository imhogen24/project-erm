import { isEngineError } from "@imhogen/engine/errors"
import Link from "next/link"
import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { TeamFilters } from "@/components/teams/team-filters"
import { TeamsTable } from "@/components/teams/teams-table"
import { ClearSearch } from "@/components/vouchers/clear-search"
import { planPath } from "@/lib/plan-page"
import { myContext } from "@/lib/projects"
import {
  teamCountsText,
  teamsPath,
  teamsQuery,
  type TeamOverview,
} from "@/lib/team-overview"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace } from "@/lib/workspaces"
import { readTeamOverview } from "@/server/workspaces/read-team-overview"

// Read-only overview of every team in a Studio AI workspace, for its owner alone.
// Anyone else (including other workspace members) gets "Page not found". An owner on
// a plan without Team overview sees the plan's refusal and a link to Plan.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<{
    q?: string | string[]
    show?: string | string[]
  }>
}) {
  const { workspaceId } = await params
  const query = teamsQuery(await searchParams)
  const entered = await enterWorkspace(workspaceId)

  let overview: TeamOverview | undefined
  let refused: string | undefined

  try {
    overview = await readTeamOverview({
      ctx: await myContext(),
      input: { workspaceId, ...query },
    })
  } catch (error) {
    if (
      isEngineError(error, "NOT_FOUND") ||
      isEngineError(error, "FORBIDDEN")
    ) {
      notFound()
    }

    if (isEngineError(error, "LIMIT_EXCEEDED")) {
      refused = error.message
    } else {
      throw error
    }
  }

  const back = (
    <BackLink href={workspacePath(workspaceId)} className="xl:hidden">
      Your projects
    </BackLink>
  )

  if (refused || !overview) {
    return (
      <AppFrame entered={entered} current={teamsPath(workspaceId)}>
        <PageSheet above={back} title="Team overview">
          <EmptyState
            drawing="bracket"
            title={refused ?? "This plan does not include the team overview."}
            action={
              <Button asChild>
                <Link href={planPath(workspaceId)}>See plans</Link>
              </Button>
            }
          />
        </PageSheet>
      </AppFrame>
    )
  }

  const isNarrowed = query.search !== "" || query.show !== "under_way"

  return (
    <AppFrame entered={entered} current={teamsPath(workspaceId)}>
      <PageSheet
        above={back}
        title="Team overview"
        below={
          <p className="text-sm text-muted-foreground">
            {teamCountsText(overview.counts)}
          </p>
        }
        toolbar={<TeamFilters workspaceId={workspaceId} query={query} />}
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Teams">
            {overview.rows.length === 0 ? (
              isNarrowed ? (
                <EmptyState
                  size="inline"
                  className="p-4"
                  drawing="bracket"
                  title="No team matches"
                  action={<ClearSearch />}
                />
              ) : (
                <EmptyState
                  size="inline"
                  className="p-4"
                  drawing="flange"
                  title={
                    overview.hasAnyProjects
                      ? "No team is under way"
                      : "No teams yet"
                  }
                />
              )
            ) : (
              <TeamsTable rows={overview.rows} />
            )}
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
