import { and, asc, eq, isNull } from "drizzle-orm"

import {
  notifications,
  supervisorListPeople,
  supervisorLog,
  supervisorReplacements,
} from "@/db/schema"
import {
  SOMEONE_ELSE,
  type AskForm,
  type ReplacementForm,
  type SeenSupervisor,
} from "@/lib/replacement-fields"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { declineInvitation } from "@/server/projects/answer-invitation"
import { readTeam } from "@/server/projects/read-team"
import { EFUA, NOW } from "@/server/projects/testing"

import {
  askForReplacement,
  askToStop,
  suggestSupervisor,
  withdrawReplacement,
} from "./ask-for-replacement"
import { decideRequest } from "./decide-request"
import { countRequests, listRequests } from "./read-requests"
import { listTeams } from "./read-teams"
import { refuseReplacement } from "./refuse-replacement"
import { openReplacementOf, requestShownFor } from "./replacements"
import { replaceSupervisor } from "./replace-supervisor"

// What people typed under What happened and Why, which nobody else may read.
export const WRITTEN = "We called twice and wrote on Monday."

export const WHY = "My sabbatical starts soon."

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

  const withEfua = world.once(async (): Promise<ReplacingTeam> => {
    const team = await world.setUp()

    return {
      ...team,
      efua: await world.addPerson(EFUA.name, EFUA.email, "lecturer"),
    }
  })

  async function setUp() {
    minutes = 0

    return withEfua()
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

  const seenBy = ({ id }: { id: string }, actor: string, now = NOW) =>
    readTeam({ ctx: ctx(actor), input: { projectId: id }, now })

  const askTeam = (
    { id }: { id: string },
    actor: string,
    form: Partial<AskForm> = {},
    now = NOW
  ) =>
    askForReplacement({
      ctx: ctx(actor),
      input: {
        projectId: id,
        reason: "has_left",
        details: WRITTEN,
        name: "",
        email: "",
        ...form,
      },
      now,
    })

  const stop = (
    { id }: { id: string },
    actor: string,
    details = WHY,
    now = NOW
  ) => askToStop({ ctx: ctx(actor), input: { projectId: id, details }, now })

  const suggest = (
    { id }: { id: string },
    actor: string,
    { name, email }: { name: string; email: string },
    now = NOW
  ) =>
    suggestSupervisor({
      ctx: ctx(actor),
      input: { projectId: id, name, email },
      now,
    })

  // The open one, or the last.
  async function replacementIdOf({ id }: { id: string }) {
    const all = await replacementsOf({ id })

    return (
      (await openReplacementOf(database, id))?.id ??
      all.at(-1)?.id ??
      "00000000-0000-4000-8000-000000000009"
    )
  }

  const takeBack = async (
    { id }: { id: string },
    actor: string,
    { now = NOW, replacementId }: { now?: Date; replacementId?: string } = {}
  ) =>
    withdrawReplacement({
      ctx: ctx(actor),
      input: {
        projectId: id,
        replacementId: replacementId ?? (await replacementIdOf({ id })),
      },
      now,
    })

  const refuse = async (
    { id }: { id: string },
    actor: string,
    reason = "She answered us today.",
    { now = NOW, replacementId }: { now?: Date; replacementId?: string } = {}
  ) =>
    refuseReplacement({
      ctx: ctx(actor),
      input: {
        projectId: id,
        replacementId: replacementId ?? (await replacementIdOf({ id })),
        reason,
      },
      now,
    })

  // The page of whoever decides. Its number and the menu's never disagree.
  async function waitingList(actor: string, now = NOW) {
    const seenHere = await listRequests({ ctx: ctx(actor), now })

    if ((await countRequests({ ctx: ctx(actor) })) !== seenHere.count) {
      throw new Error("The menu counts another number than the page")
    }

    return seenHere
  }

  const unreadOf = (personId: string) =>
    database
      .select({ kind: notifications.kind, path: notifications.path })
      .from(notifications)
      .where(
        and(eq(notifications.personId, personId), isNull(notifications.readAt))
      )

  // What was written about a replacement, but not who was chosen.
  const replacementLines = async () =>
    (
      await database
        .select()
        .from(supervisorLog)
        .orderBy(asc(supervisorLog.createdAt), asc(supervisorLog.id))
    ).filter(({ action }) => action.startsWith("replacement_"))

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
    askTeam,
    stop,
    suggest,
    takeBack,
    refuse,
    waitingList,
    unreadOf,
    replacementLines,
    replacementIdOf,
    replacementsOf,
    replacedLines,
    listedEmails,
  }
}
