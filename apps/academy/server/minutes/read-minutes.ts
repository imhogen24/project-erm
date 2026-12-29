import type { ActionContext } from "@imhogen/engine/context"
import { getTool } from "@imhogen/engine/tools/registry"
import { desc, eq, inArray, sql } from "drizzle-orm"

import { meetingMinutes, minutesItems } from "@/db/schema"
import { workbooks, type Workbook } from "@/db/workbook-list"
import { formNames } from "@/lib/minutes/form-names"
import { formOf } from "@/lib/minutes/forms"
import type {
  Behind,
  MinutesList,
  MinutesPlace,
  ShownMinutes,
} from "@/lib/minutes/shown"
import { openTasks } from "@/lib/minutes/sums"
import { usualForm } from "@/lib/minutes/usual-form"
import { phaseOfRoute, phaseTitle, routes } from "@/lib/project-routes"
import { canAskAi } from "@/server/ai/ai-mode"
import { planIncludes } from "@/server/workspaces/plan-includes"

import {
  doerOf,
  mayRead,
  minutesOf,
  openMinutes,
  standingOf,
  whyNoneNew,
  whyShut,
} from "./access"
import { finalOf } from "./final-minutes"
import { linkTargets } from "./link-targets"
import {
  memberLabel,
  minutesPeople,
  namesOf,
  personLabel,
  rolesInFull,
} from "./minutes-people"
import { linkNamesOf, valuesOf, withRows } from "./minutes-values"
import { waitingFor } from "./waiting-suggestions"

const isWorkbook = (text: string | undefined): text is Workbook =>
  workbooks.some((workbook) => workbook === text)

// Every set of minutes on the project this person may read, and where new ones go.
// `behind` is the page the panel opens over: a phase, a screen, or another page of the
// project by its name in the address.
export async function listMinutes({
  ctx,
  input: { projectId, behind = {} },
}: {
  ctx: ActionContext
  input: {
    projectId: string
    behind?: Behind
  }
}): Promise<MinutesList> {
  const opened = await openMinutes({ ctx, projectId })
  const { project, phases, isWriter } = opened
  const { database } = ctx
  const isShut = whyShut(opened) !== undefined

  const found = (
    await database
      .select()
      .from(meetingMinutes)
      .where(eq(meetingMinutes.projectId, projectId))
      .orderBy(
        sql`${meetingMinutes.date} DESC NULLS LAST`,
        sql`${meetingMinutes.startsAt} DESC NULLS LAST`,
        desc(meetingMinutes.createdAt)
      )
  ).filter((minutes) => mayRead(opened, minutes))

  const items =
    found.length === 0
      ? []
      : await database
          .select()
          .from(minutesItems)
          .where(
            inArray(
              minutesItems.minutesId,
              found.map(({ id }) => id)
            )
          )

  const place = (workbook: Workbook | null, name: string): MinutesPlace => ({
    workbook,
    name,
    takesNew:
      isWriter && !isShut && whyNoneNew({ phases }, workbook) === undefined,
    usual: usualForm(workbook, {
      state: phases.find((phase) => phase.workbook === workbook)?.state,
      page: behind.page,
    }),
  })

  const asked = behind.toolId
    ? getTool(behind.toolId)?.workbook
    : behind.workbook

  const newest = phases.findLast(({ state }) => state !== "skipped")

  return {
    places: [
      place(null, "Project setup"),
      ...routes[project.serviceTrack].phases
        .filter(({ workbook }) =>
          phases.some((phase) => phase.workbook === workbook)
        )
        .map((phase) => place(phase.workbook, phaseTitle(phase))),
    ],
    startsOn:
      isWorkbook(asked) && phases.some(({ workbook }) => workbook === asked)
        ? asked
        : (newest?.workbook ?? null),
    minutes: found.map((minutes) => ({
      id: minutes.id,
      workbook: minutes.workbook,
      title: minutes.title,
      form: formNames[minutes.form],
      date: minutes.date,
      state: minutes.state,
      openTasks: openTasks(
        valuesOf({
          minutes,
          attendees: [],
          items: items.filter(({ minutesId }) => minutesId === minutes.id),
        })
      ).length,
    })),
  }
}

// One set of minutes, for whoever may read it.
export async function readMinutes({
  ctx,
  input: { projectId, minutesId },
}: {
  ctx: ActionContext
  input: { projectId: string; minutesId: string }
}): Promise<ShownMinutes> {
  const opened = await openMinutes({ ctx, projectId })
  const { database, actor } = ctx
  const minutes = await minutesOf(database, opened, minutesId)
  const form = formOf(minutes.form)

  const stored = await withRows(database, minutes)
  const people = await minutesPeople(database, projectId)

  const isFinal = minutes.state !== "draft"

  // Final minutes keep every name as it was then, and offer nothing to pick.
  const named = await namesOf(
    database,
    [
      minutes.facilitatorId,
      minutes.noteTakerId,
      ...stored.items.map(({ personId }) => personId),
    ].filter((id) => id !== null)
  )

  const canWrite =
    opened.isWriter &&
    minutes.state === "draft" &&
    whyShut(opened) === undefined

  const option = (person: (typeof people.everyone)[number]) => ({
    id: person.id,
    label: personLabel(person),
  })

  const isOn = (id: string | null) =>
    people.everyone.some((person) => person.id === id)

  const linkNames = linkNamesOf(stored)
  const targets = await linkTargets(database, projectId, opened.phases)
  const me = doerOf(opened, actor)

  const phase =
    minutes.workbook &&
    phaseOfRoute(opened.project.serviceTrack, minutes.workbook)

  return {
    id: minutes.id,
    projectId,
    state: minutes.state,
    savedAt: minutes.savedAt.toISOString(),
    canWrite,
    canSign: canWrite && opened.supervises,
    canDelete: canWrite && (minutes.createdBy === actor || opened.isLeader),
    place: phase ? phaseTitle(phase) : "Project setup",
    form: {
      code: form.code,
      name: form.name,
      agenda: form.agenda,
      definition: {
        ...form.definition,
        // The highest numbers given are the app's own count.
        fields: form.definition.fields.filter(({ hidden }) => !hidden),
      },
    },
    values: valuesOf(stored),
    members: isFinal ? [] : people.members.map(option),
    students: isFinal
      ? []
      : people.students.map((person) => ({
          id: person.id,
          label: memberLabel(person),
        })),
    route: { track: opened.project.serviceTrack, workbook: minutes.workbook },
    noteTakers: isFinal ? [] : people.noteTakers.map(option),
    everyone: isFinal
      ? []
      : people.everyone.map((person) => ({
          id: person.id,
          label: person.name,
          role: rolesInFull(person.roles),
        })),
    others: [...named].map(([id, name]) => {
      if (isFinal) {
        return { id, label: minutes.personNames[id] ?? name }
      }

      const now = people.everyone.find((person) => person.id === id)

      return { id, label: now ? personLabel(now) : name }
    }),
    staying: stored.attendees.flatMap(({ personId, isFromTeam }) =>
      isFromTeam && personId !== null && isOn(personId) ? [personId] : []
    ),
    attending: stored.attendees.flatMap(({ personId, name, role }) =>
      personId === null ? [] : [{ id: personId, label: name, role }]
    ),
    targets: isFinal
      ? targets.flatMap((target) => {
          const name = linkNames[target.link]

          return name === undefined ? [] : [{ ...target, name }]
        })
      : targets,
    linkNames,
    me,
    standing: standingOf(opened, minutes),
    maySuggest:
      canWrite &&
      me.isStudent &&
      canAskAi() &&
      (await planIncludes(
        database,
        opened.details.workspaceId,
        "aiMinutesSuggestions"
      )),
    suggestions: isFinal
      ? []
      : await waitingFor(database, stored, {
          members: people.members,
          targets,
        }),
    ...(isFinal && {
      final: await finalOf(database, minutes, people.confirmed),
    }),
  }
}
