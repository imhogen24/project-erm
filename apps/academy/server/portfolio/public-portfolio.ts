import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { uploadedFileContent } from "@imhogen/engine/files/files"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import {
  portfolioPictures,
  portfolios,
  projectDetails,
  projectPhases,
  projects,
} from "@/db/schema"
import { isApproved } from "@/lib/phase-state"
import type { ShownResult } from "@/lib/portfolio"
import { dayOf } from "@/lib/project-calendar"
import { academicLevelNames } from "@/lib/project-fields"
import { portfolioPath } from "@/lib/project-paths"
import { phaseTitle, routeName, routes } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { approvalsInForce } from "@/server/phases/approvals"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { thesisOnlyPassesOf } from "@/server/phases/read-road"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { projectNotFound } from "@/server/projects/project-errors"
import { groupShown } from "@/server/projects/team-group"

import { picturesOnPage } from "./edit-portfolio"
import { isPortfolioCode } from "./portfolio-code"
import { peopleOfPage } from "./portfolio-names"

type Asked = {
  database: Database
  // Whoever is signed in, if anybody is.
  viewer: string | undefined
  code: string
}

// The one rule of who sees a portfolio page and its pictures: anyone while it is shared,
// and always whoever has a role on the project. Every refusal is the same, so nobody
// learns whether a code exists.
async function openPortfolio({ database, viewer, code }: Asked) {
  const [found] = isPortfolioCode(code)
    ? await database
        .select({
          portfolio: portfolios,
          project: projects,
          details: projectDetails,
        })
        .from(portfolios)
        .innerJoin(projects, eq(projects.id, portfolios.projectId))
        .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
        .where(and(eq(portfolios.code, code), eq(projects.status, "completed")))
    : []

  if (
    !found ||
    (!found.portfolio.sharedAt &&
      !(
        viewer && (await rolesOn(database, viewer, found.project.id)).length > 0
      ))
  ) {
    throw projectNotFound()
  }

  return found
}

type Found = Awaited<ReturnType<typeof openPortfolio>>

export type ShownPhase = { name: string; result?: ShownResult; day?: string }

// Everything the portfolio page says. A new value here is a decision, never an accident:
// docs/ACADEMY_STUDIOS/_.md lists them. Days are as stored, such as 2027-04-24.
export type ShownPortfolio = {
  isPrivate: boolean
  title: string
  route: string
  finishedOn?: string
  kind: string
  where: string
  about: string
  pictures: { id: string; caption: string }[]
  students: number
  // Only who agreed, the leader first.
  team: { name: string; roles: string[] }[]
  // Only when they agreed.
  supervisor?: string
  phases: ShownPhase[]
}

// How each phase of the route ended and when. Never why, and nothing of what failed.
async function shownPhases(
  database: Database,
  { project }: Found
): Promise<ShownPhase[]> {
  const states = await phaseStatesOf(database, [project.id])
  const approvals = await approvalsInForce(database, [project.id])
  const { skipped } = await thesisOnlyPassesOf(database, project)

  // The day of a phase that was approved without being submitted, as in samples.
  const stored = await database
    .select({
      workbook: projectPhases.workbook,
      approvedAt: projectPhases.approvedAt,
    })
    .from(projectPhases)
    .where(eq(projectPhases.projectId, project.id))

  return routes[project.serviceTrack].phases.map((phase): ShownPhase => {
    const ofPhase = ({ workbook }: { workbook: string }) =>
      workbook === phase.workbook

    const name = phaseTitle(phase)
    const state = states.find(ofPhase)?.state

    if (state && isApproved(state)) {
      const at = approvals.find(ofPhase)?.at ?? stored.find(ofPhase)?.approvedAt

      return {
        name,
        result: state === "approved_thesis_only" ? "thesis_only" : "approved",
        day: at ? dayOf(at) : undefined,
      }
    }

    return state === "skipped" || skipped.some(ofPhase)
      ? { name, result: "skipped" }
      : { name }
  })
}

// What the portfolio page shows, the same for a visitor and for the team, so the team
// sees exactly what a visitor will. Each value is picked by name, so a field that is
// added to a project never appears by itself. It holds no ID of a project, a person, a
// record or a file: that of a picture is made for the page alone.
export async function readPublicPortfolio(
  asked: Asked
): Promise<ShownPortfolio> {
  const { database } = asked
  const found = await openPortfolio(asked)
  const { portfolio, project, details } = found
  const people = await peopleOfPage(database, project.id)
  const students = people.filter(({ isSupervisor }) => !isSupervisor)
  const approval = await finalApprovalOf(database, project)

  return {
    isPrivate: portfolio.sharedAt === null,
    title: project.name,
    route: routeName(details),
    finishedOn: approval && dayOf(approval.at),
    kind: academicLevelNames[details.academicLevel],
    where:
      details.teamKind === "independent"
        ? "Independent team"
        : await groupShown(database, details),
    about: portfolio.about ?? "",
    pictures: (await picturesOnPage(database, portfolio.id)).map(
      ({ id, caption }) => ({ id, caption })
    ),
    students: students.length,
    team: students
      .filter(({ hasAgreed }) => hasAgreed)
      .map(({ name, roles }) => ({
        name,
        roles: roles
          .filter((role) => role !== "SUP")
          .map((role) => roleNames[role]),
      })),
    supervisor: people.find(
      ({ isSupervisor, hasAgreed }) => isSupervisor && hasAgreed
    )?.name,
    phases: await shownPhases(database, found),
  }
}

// Where the page Portfolio of the project is, for the note that only people on the
// project see. Not a part of what the page shows, as it names the project.
export async function wayBackTo(asked: Asked): Promise<string> {
  return portfolioPath((await openPortfolio(asked)).project.id)
}

// The PNG of one picture of the page, under the same rule as the page.
export async function readPublicPicture({
  id,
  ...asked
}: Asked & { id: string }): Promise<Buffer> {
  const { database } = asked
  const { portfolio, project } = await openPortfolio(asked)

  const [picture] = isUuid(id)
    ? await database
        .select({ fileId: portfolioPictures.fileId })
        .from(portfolioPictures)
        .where(
          and(
            eq(portfolioPictures.id, id),
            eq(portfolioPictures.portfolioId, portfolio.id)
          )
        )
    : []

  if (!picture) {
    throw projectNotFound()
  }

  const { bytes, contentType } = await uploadedFileContent(
    database,
    project.id,
    picture.fileId
  )

  if (contentType !== "image/png") {
    throw new EngineError("INVALID_STATE", "A picture of a page is not a PNG")
  }

  return bytes
}
