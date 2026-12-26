import { asc, eq } from "drizzle-orm"

import {
  supervisorListPeople,
  supervisorLog,
  supervisorReplacements,
} from "@/db/schema"
import {
  SOMEONE_ELSE,
  type ReplacementForm,
  type SeenSupervisor,
} from "@/lib/replacement-fields"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { declineInvitation } from "@/server/projects/answer-invitation"
import { readTeam } from "@/server/projects/read-team"
import { EFUA, NOW } from "@/server/projects/testing"

import { decideRequest } from "./decide-request"
import { listTeams } from "./read-teams"
import { openReplacementOf, requestShownFor } from "./replacements"
import { replaceSupervisor } from "./replace-supervisor"

const NOTHING: ReplacementForm = {
  reason: "",
  details: "",
  person: "",
  name: "",
  email: "",
  phone: "",
  title: "",
  isOnStaff: false,
}

// Somebody typed in, who is not on a list.
export const typed = (
  person: { name: string; email: string; title: string },
  form: Partial<ReplacementForm> = {}
): ReplacementForm => ({
  ...NOTHING,
  reason: "has_left",
  details: "She moved to another university.",
  person: SOMEONE_ELSE,
  ...person,
  ...form,
})

export type ReplacingTeam = Team & { efua: string }

// A course's team whose supervisor, the lecturer on the department's list, is in
// place, and Dr. Quaye, who has an account and is on no list.
export function createReplacementWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world
  let minutes = 0

  // Each replacement a minute after the one before, so their requests have an
  // order.
  function nextMinute() {
    minutes += 1

    return new Date(NOW.getTime() + minutes * 60_000)
  }

  async function setUp(): Promise<ReplacingTeam> {
    minutes = 0

    const team = await world.setUp()

    return {
      ...team,
      efua: await world.addPerson(EFUA.name, EFUA.email, "lecturer"),
    }
  }

  // What the page of this moment shows.
  async function seen(projectId: string): Promise<SeenSupervisor> {
    const open = await openReplacementOf(database, projectId)
    const requests = await world.requestsOf(projectId)

    return {
      requestId: open
        ? requestShownFor(open)
        : (requests.find(({ status }) => status === "confirmed")?.id ?? ""),
      replacementId: open?.id,
    }
  }

  const replace = async (
    { id }: { id: string },
    actor: string,
    form: ReplacementForm = typed(EFUA),
    { now = nextMinute(), as }: { now?: Date; as?: SeenSupervisor } = {}
  ) =>
    replaceSupervisor({
      ctx: ctx(actor),
      input: { projectId: id, seen: as ?? (await seen(id)), form },
      now,
    })

  async function decline({ id }: { id: string }, personId: string, now = NOW) {
    const { email } = await world.emailOf(personId)

    await declineInvitation({
      ctx: ctx(personId),
      input: { invitationId: (await world.invitationOf(id, email)).id },
      now,
    })
  }

  // A second project, independent or a course's, led by Kofi and ready, whose
  // supervisor IMHOGEN confirmed.
  async function anotherTeam(
    { kofi, ama }: Pick<ReplacingTeam, "kofi" | "ama">,
    supervisor: { id: string; name: string; email: string; title: string },
    form: Parameters<typeof world.start>[2] = {}
  ) {
    const id = await world.start(kofi, await world.addWorkspace(kofi), {
      title: "Slicer",
      teamKind: "independent",
      group: "",
      ...form,
    })

    await world.inviteLecturer(id, kofi, supervisor)

    const [request] = await world.requestsOf(id)

    await decideRequest({
      ctx: ctx(ama),
      input: { requestId: request!.id, decision: "confirm" },
      now: NOW,
    })
    await world.accept(id, supervisor.id)
    await world.propose(id, kofi)
    await world.agree(id, supervisor.id)

    return { id }
  }

  const teamsOf = (actor: string, { now = NOW, search = "" } = {}) =>
    listTeams({ ctx: ctx(actor), input: { search }, now })

  const seenBy = ({ id }: { id: string }, actor: string) =>
    readTeam({ ctx: ctx(actor), input: { projectId: id } })

  const replacementsOf = ({ id }: { id: string }) =>
    database
      .select()
      .from(supervisorReplacements)
      .where(eq(supervisorReplacements.projectId, id))
      .orderBy(asc(supervisorReplacements.openedAt))

  const replacedLines = () =>
    database
      .select()
      .from(supervisorLog)
      .where(eq(supervisorLog.action, "supervisor_replaced"))
      .orderBy(asc(supervisorLog.createdAt))

  const listedEmails = async () =>
    (await database.select().from(supervisorListPeople)).map(
      ({ email }) => email
    )

  return {
    ...world,
    setUp,
    seen,
    replace,
    decline,
    anotherTeam,
    teamsOf,
    seenBy,
    replacementsOf,
    replacedLines,
    listedEmails,
  }
}
