import { hashPassword } from "better-auth/crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import { createDatabase, type Database } from "@/db"
import {
  accounts,
  auditLog,
  changeRequests,
  counters,
  files,
  intakeSubmissions,
  people,
  personCompanyRoles,
  workCells,
  personProjectRoles,
  projects,
  recordComments,
  roles,
  toolRecords,
  type JsonObject,
  type JsonValue,
  type AccountType,
  type Role,
} from "@/db/schema"

import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { onSiteSigned } from "@imhogen/engine/fields/on-site-signature"
import { allTools } from "@/workbooks"

import { seedWorkCells } from "./seed-data/work-cells"

import {
  seededInvoice,
  seededReceipt,
  seededRfq,
  seededPo,
  seededNcr,
  projectChangeRequests,
  projectComments,
  projectFiles,
  projectRecords,
  type SeedRecord,
} from "./seed-data/records"
import {
  emailOf,
  holdsCompanyWide,
  staff,
  staffByHandle,
} from "./seed-data/people"
import {
  approverOf,
  isTier3,
  projects as seedProjects,
  writerOf,
  requestIdOf,
  type SeedProject,
} from "./seed-data/projects"

export type SeedUser = { role: Role; email: string }

export const SEED_PASSWORD = "password"

function assertLocal(url: string) {
  const { hostname } = new URL(url)

  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    throw new Error(
      `Refusing to seed a database that is not local: ${hostname}`
    )
  }
}

// A project is known by its request ID, which stays the same when the tool
// being built moves on and the project is renamed after it.
async function findOrCreateProject(database: Database, project: SeedProject) {
  const [existing] = await database
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(eq(projects.requestId, requestIdOf(project)))
    .limit(1)

  if (existing) {
    if (existing.name !== project.name) {
      await database
        .update(projects)
        .set({ name: project.name })
        .where(eq(projects.id, existing.id))
    }

    return existing.id
  }

  const [created] = await database
    .insert(projects)
    .values({
      name: project.name,
      requestId: requestIdOf(project),
      serviceTrack: project.serviceTrack,
      status: project.status,
      createdAt: new Date(project.received),
    })
    .returning({ id: projects.id })

  return created!.id
}

// The website's own copy of the row, shaped as the website saves it, so the
// screens that read it have something to show. It is only added when the
// request has no copy yet, so running this again changes nothing.
function submissionOf(project: SeedProject): JsonObject {
  const { request, client } = project

  const shared = {
    organization_name: client.organisation,
    contact_person: client.name,
    email: client.email,
    phone_number: client.phone,
    site_location: project.site,
  }

  const tracking = {
    request_id: requestIdOf(project),
    created_at: project.received,
    terms_accepted_at: project.received,
  }

  if (isTier3(request)) {
    return {
      ...shared,
      input_material_type: request.inputMaterialType,
      asset_condition: request.assetCondition,
      drafting_services: request.services,
      end_goal: request.endGoal,
      drafting_standard: request.standard,
      output_formats: request.outputFormats,
      ...tracking,
    }
  }

  const row: JsonObject = {
    ...shared,
    project_scope: request.scope,
    project_title: request.title,
    primary_objective: request.objective,
    material_inputs: request.materialInputs,
    energy_and_information_inputs: request.energyInputs,
    transformation: request.transformation,
    outputs: request.outputs,
    ...tracking,
  }

  if (request.byProducts) {
    row.by_products = request.byProducts
  }

  if (request.budget) {
    row.budget_expectations = request.budget
  }

  if (request.timeline) {
    row.target_timeline = request.timeline
  }

  return row
}

async function addRequest(
  database: Database,
  project: SeedProject,
  projectId: string
) {
  await database
    .insert(intakeSubmissions)
    .values({
      requestId: requestIdOf(project),
      serviceTrack: project.serviceTrack,
      projectId,
      submission: submissionOf(project),
      receivedAt: new Date(project.received),
    })
    .onConflictDoNothing({ target: intakeSubmissions.requestId })
}

const HOUR = 60 * 60 * 1000

const DAY = 24 * HOUR

type Team = Map<Role, string>

// The person holding a role on the project, for who prepared and approved.
function holderOf(team: Team, role: Role) {
  return team.get(role) ?? null
}

// A seeded record names people by role ("role:OM"), since their ids are only
// known once they are added: an attendee, or who signed. This puts in the
// person holding that role on the project, with their name. A signature can
// name one person by their handle instead ("handle:tech2"), such as the
// second technician signing their row of D8.3.
const attendee = z.object({ personId: z.string() }).passthrough()

const signed = z.object({ signedBy: z.string(), signedAt: z.string() })

const tableRows = z.array(z.record(z.string(), z.json()))

// The day a seed signature was given, or undefined while it is not.
function handoverDay(signature: JsonValue | undefined): string | undefined {
  return signed.safeParse(signature).data?.signedAt.slice(0, 10)
}

type Holders = Map<Role, { id: string; name: string }>

// Each seeded person's id, by their handle.
type Handles = ReadonlyMap<string, string>

function holderNamed(reference: string, holders: Holders) {
  const role = roles.find((held) => `role:${held}` === reference)

  return role ? holders.get(role) : undefined
}

function signerOf(reference: string, holders: Holders, handles: Handles) {
  return reference.startsWith("handle:")
    ? handles.get(reference.slice("handle:".length))
    : holderNamed(reference, holders)?.id
}

// A signature with its signer's id in place of the reference, or the cell
// as it is.
function withSignerId(
  value: JsonObject[string],
  holders: Holders,
  handles: Handles
): JsonObject[string] {
  const signature = signed.safeParse(value)

  if (!signature.success) {
    return value
  }

  // A signature given on site, such as D11.1's driver's, keeps its drawing
  // and names the person whose screen it was by role too.
  const onSite = onSiteSigned.safeParse(value)

  return {
    ...signature.data,
    signedBy:
      signerOf(signature.data.signedBy, holders, handles) ??
      signature.data.signedBy,
    ...(onSite.success && {
      drawing: onSite.data.drawing,
      ...(onSite.data.heldBy && {
        heldBy:
          signerOf(onSite.data.heldBy, holders, handles) ?? onSite.data.heldBy,
      }),
    }),
  }
}

function withTeamIds(
  payload: JsonObject,
  holders: Holders,
  handles: Handles
): JsonObject {
  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => {
      if (signed.safeParse(value).success) {
        return [key, withSignerId(value, holders, handles)]
      }

      const attendees = z.array(attendee).safeParse(value)

      // A table's rows, each signed by the person it names.
      if (key !== "imhogenAttendees") {
        const rows = tableRows.safeParse(value)

        return rows.success
          ? [
              key,
              rows.data.map((row) =>
                Object.fromEntries(
                  Object.entries(row).map(([column, cell]) => [
                    column,
                    withSignerId(cell, holders, handles),
                  ])
                )
              ),
            ]
          : [key, value]
      }

      if (!attendees.success) {
        return [key, value]
      }

      return [
        key,
        attendees.data.map((each) => {
          const person = holderNamed(each.personId, holders)

          return person
            ? { ...each, personId: person.id, name: person.name }
            : each
        }),
      ]
    })
  )
}

// Each project's records, at the stage written in seed-data/records.ts. The OM
// prepares a record and the PM approves it, a few hours apart, so the title
// block shows real names and times. A record is only added when the project
// has none for that tool yet, so running this again changes nothing and a
// record someone is working on is left alone.
async function addRecords(
  database: Database,
  project: SeedProject,
  projectId: string,
  team: Team,
  handles: Handles
) {
  const received = Date.parse(project.received)
  const recordIds = new Map<string, string>()

  const named = await database
    .select({ id: people.id, name: people.name })
    .from(people)
    .where(inArray(people.id, [...team.values()]))

  const holders: Holders = new Map(
    [...team].flatMap(([role, id]) => {
      const person = named.find((each) => each.id === id)

      return person ? [[role, person] as const] : []
    })
  )

  // The files its records hold, such as P3a.3's drawing, uploaded by the
  // LE, as the app would have them. Kept when there already.
  const uploads = projectFiles.get(project.name) ?? []
  const uploader = holderOf(team, "LE") ?? holderOf(team, "OM")

  if (uploads.length > 0 && uploader) {
    await database
      .insert(files)
      .values(
        uploads.map((file) => ({
          ...file,
          storage: "seed" as const,
          uploadedBy: uploader,
          projectId,
        }))
      )
      .onConflictDoNothing()
  }

  // Records already there are kept, so running this again adds nothing. The
  // rest go in with one insert: a project has a record for each tool, and
  // for each payment milestone cycle of a tool run once per milestone.
  const existing = await database
    .select({
      id: toolRecords.id,
      toolId: toolRecords.toolId,
      cycle: toolRecords.cycle,
    })
    .from(toolRecords)
    .where(eq(toolRecords.projectId, projectId))

  const held = new Set(
    existing.map((record) => `${record.toolId}@${record.cycle}`)
  )

  for (const record of existing) {
    recordIds.set(record.toolId, record.id)
  }

  const missing = (projectRecords.get(project.name) ?? []).filter(
    (record) => !held.has(`${record.toolId}@${record.cycle ?? 1}`)
  )

  if (missing.length > 0) {
    const inserted = await database
      .insert(toolRecords)
      .values(
        missing.map((record) => {
          const started = new Date(received + record.day * DAY + 2 * HOUR)
          const submitted = new Date(started.getTime() + 3 * HOUR)
          const approved = new Date(submitted.getTime() + 5 * HOUR)
          const done = record.state === "locked"
          const approvedOn = done || record.state === "approved"

          return {
            projectId,
            toolId: record.toolId,
            cycle: record.cycle ?? 1,
            state: record.state,
            payload: withTeamIds(record.payload, holders, handles),
            createdAt: started,
            updatedAt: approvedOn ? approved : submitted,
            submittedBy:
              record.state === "draft"
                ? null
                : ((record.submittedByHandle
                    ? handles.get(record.submittedByHandle)
                    : undefined) ??
                  holderOf(team, writerOf(record.toolId)) ??
                  holderOf(team, "OM")),
            submittedAt: record.state === "draft" ? null : submitted,
            approvedBy: approvedOn
              ? (holderOf(team, approverOf(record.toolId)) ??
                holderOf(team, "PM"))
              : null,
            approvedAt: approvedOn ? approved : null,
            lockedAt: done ? approved : null,
          }
        })
      )
      .returning({ id: toolRecords.id, toolId: toolRecords.toolId })

    for (const record of inserted) {
      recordIds.set(record.toolId, record.id)
    }

    // A sent-back draft carries the reason its reviewer gave, the same line
    // the app writes in the audit log when a review sends work back, so the
    // writer sees why the work is open again.
    for (const record of missing) {
      if (!record.sentBackReason) {
        continue
      }

      const recordId = recordIds.get(record.toolId)
      const actorId = holderOf(team, "PM")

      if (!recordId || !actorId) {
        continue
      }

      await database.insert(auditLog).values({
        projectId,
        recordId,
        actorId,
        action: "transitioned",
        field: "state",
        oldValue: "locked",
        newValue: "draft",
        reason: record.sentBackReason,
        createdAt: new Date(received + 64 * DAY + 10 * HOUR),
      })
    }
  }

  // A locked D11.4 handed the machine over, and started its warranty, the
  // day the client signed, as locking it does in the app. Set on every run,
  // so a run that stopped after the records went in still sets them.
  const handedOver = handoverDay(
    projectRecords
      .get(project.name)
      ?.find(
        (record) =>
          record.toolId === HANDOVER_CERTIFICATE && record.state === "locked"
      )?.payload.clientSignature
  )

  if (handedOver) {
    await database
      .update(projects)
      .set({ handoverDate: handedOver, warrantyStartDate: handedOver })
      .where(eq(projects.id, projectId))
  }

  for (const request of projectChangeRequests.get(project.name) ?? []) {
    const recordId = recordIds.get(request.toolId)
    const requestedBy = holderOf(team, "OM")

    if (!recordId || !requestedBy) {
      continue
    }

    await database
      .insert(changeRequests)
      .values({
        projectId,
        recordId,
        reason: request.reason,
        requestedBy,
        createdAt: new Date(received + request.day * DAY),
      })
      .onConflictDoNothing()
  }

  await addComments(database, projectId, project.name, team, recordIds)
}

// The team's sample comments on the project's tools. A record that has any
// comments already is left alone, so running this again adds nothing.
async function addComments(
  database: Database,
  projectId: string,
  projectName: string,
  team: Team,
  recordIds: Map<string, string>
) {
  for (const comment of projectComments.get(projectName) ?? []) {
    const recordId = recordIds.get(comment.toolId)
    const author = holderOf(team, comment.role)

    if (!recordId || !author) {
      continue
    }

    const [existing] = await database
      .select({ id: recordComments.id })
      .from(recordComments)
      .where(
        and(
          eq(recordComments.recordId, recordId),
          eq(recordComments.body, comment.body)
        )
      )

    if (existing) {
      continue
    }

    const [record] = await database
      .select({ createdAt: toolRecords.createdAt })
      .from(toolRecords)
      .where(eq(toolRecords.id, recordId))

    const at = (hour: number) =>
      new Date(record!.createdAt.getTime() + hour * 60 * 60 * 1000)

    const [thread] = await database
      .insert(recordComments)
      .values({
        recordId,
        projectId,
        authorId: author,
        authorRole: comment.role,
        body: comment.body,
        createdAt: at(comment.hour),
        resolvedAt: comment.resolved ? at(comment.hour + 3) : null,
        resolvedBy: comment.resolved ? author : null,
      })
      .returning({ id: recordComments.id })

    for (const reply of comment.replies ?? []) {
      const replier = holderOf(team, reply.role)

      if (replier) {
        await database.insert(recordComments).values({
          recordId,
          projectId,
          parentId: thread!.id,
          authorId: replier,
          authorRole: reply.role,
          body: reply.body,
          createdAt: at(reply.hour),
        })
      }
    }
  }
}

type Note = {
  personId: string
  kind:
    | "approval_needed"
    | "change_waiting"
    | "assigned"
    | "tool_open"
    | "signature_needed"
  title: string
  path: string
  createdAt: Date
  read: boolean
  // The record a signature is waiting on, so signing it marks the note read.
  record?: { projectId: string; toolId: string; cycle: number }
}

// The people a submitted record locked by its rows' signatures waits on,
// such as D8.3's technicians: the person each unsigned row names.
function rowSignersOf(record: SeedRecord) {
  const tool = allTools.find((each) => each.id === record.toolId)

  const table = tool?.fields.find(
    (field) => field.key === tool.locksWhenRowsSigned
  )

  if (table?.type !== "table") {
    return []
  }

  const rows = tableRows.catch([]).parse(record.payload[table.key])

  return table.columns.flatMap((column) => {
    const signerColumn =
      column.type === "signature" ? column.signedByColumn : undefined

    return signerColumn === undefined
      ? []
      : rows.flatMap((row) =>
          signed.safeParse(row[column.key]).success
            ? []
            : [z.string().catch("").parse(row[signerColumn])]
        )
  })
}

// Whom a submitted record waits on: for one signed in turn, the role of its
// first signature not given yet, such as D9.6's QA before its LE; else the
// tool's approver.
function waitingOn(record: SeedRecord): Role {
  const tool = allTools.find((each) => each.id === record.toolId)
  const turns = tool?.signInTurn

  if (turns && "approves" in turns && !turns.reviewedBy) {
    const next = turns.order.find(
      (key) => !signed.safeParse(record.payload[key]).success
    )

    const field = tool.fields.find((each) => each.key === next)

    if (field?.type === "signature" && field.signedBy?.[0]) {
      return field.signedBy[0]
    }
  }

  return approverOf(record.toolId)
}

// What the bells show, unread: the approver's note for every record waiting
// for their approval, and the PM's for every change request waiting for their
// decision; and the PM's older notes, already read. Each is only added when the person has no
// notification with that title yet, so running this again changes nothing,
// and one they have opened is not made unread again. Notifications cannot be
// deleted, so this only ever adds.
async function addNotifications(
  database: Database,
  teams: Map<string, { projectId: string; team: Team }>,
  handles: Handles
) {
  const now = Date.now()
  const notes: Note[] = []

  const byName = new Map(
    staff.map((person) => [person.name, handles.get(person.handle)])
  )

  for (const project of seedProjects) {
    const entry = teams.get(project.name)
    const pm = entry && holderOf(entry.team, "PM")

    if (!entry || !pm) {
      continue
    }

    const base = `/projects/${entry.projectId}`
    const records = projectRecords.get(project.name) ?? []

    records.forEach((record, index) => {
      const approver = holderOf(entry.team, waitingOn(record))

      const rowSigned = allTools.some(
        (tool) => tool.id === record.toolId && tool.locksWhenRowsSigned
      )

      // Nobody approves a record locked by its rows' signatures: each
      // person a row names is asked to sign it instead.
      if (record.state === "submitted" && rowSigned) {
        for (const signer of rowSignersOf(record)) {
          const personId = byName.get(signer)

          if (personId) {
            notes.push({
              personId,
              kind: "signature_needed",
              title: `${record.toolId} is waiting for your signature on ${project.name}`,
              path: `${base}/tools/${record.toolId}?cycle=${record.cycle ?? 1}`,
              createdAt: new Date(now - (20 + index * 45) * 60 * 1000),
              read: false,
              record: {
                projectId: entry.projectId,
                toolId: record.toolId,
                cycle: record.cycle ?? 1,
              },
            })
          }
        }

        return
      }

      const submitter = record.submittedByHandle
        ? handles.get(record.submittedByHandle)
        : holderOf(entry.team, writerOf(record.toolId))

      if (record.state === "submitted" && approver && approver !== submitter) {
        notes.push({
          personId: approver,
          kind: "approval_needed",
          title: `${record.toolId} is waiting for your approval on ${project.name}`,
          path: `${base}/tools/${record.toolId}`,
          createdAt: new Date(now - (20 + index * 45) * 60 * 1000),
          read: false,
        })
      }
    })

    for (const request of projectChangeRequests.get(project.name) ?? []) {
      notes.push({
        personId: pm,
        kind: "change_waiting",
        title: `A change to ${request.toolId} is waiting for your decision on ${project.name}`,
        path: base,
        createdAt: new Date(now - 3 * HOUR),
        read: false,
      })
    }

    if (records.some((record) => record.state === "locked")) {
      notes.push({
        personId: pm,
        kind: "tool_open",
        title: `${records.findLast((record) => record.state === "locked")!.toolId} was locked on ${project.name}`,
        path: base,
        createdAt: new Date(now - 2 * DAY),
        read: true,
      })
    }

    notes.push({
      personId: pm,
      kind: "assigned",
      title: `You were added to ${project.name}`,
      path: base,
      createdAt: new Date(Date.parse(project.received) + DAY),
      read: true,
    })
  }

  for (const note of notes) {
    const [record] = note.record
      ? await database
          .select({ id: toolRecords.id })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, note.record.projectId),
              eq(toolRecords.toolId, note.record.toolId),
              eq(toolRecords.cycle, note.record.cycle)
            )
          )
      : []

    await database.pool.query(
      `INSERT INTO notifications (person_id, kind, title, path, created_at, read_at, project_id, record_id)
       SELECT $1::uuid, $2::notification_kind, $3::text, $4::text, $5::timestamptz, $6::timestamptz, $7::uuid, $8::uuid
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications WHERE person_id = $1::uuid AND title = $3::text
       )`,
      [
        note.personId,
        note.kind,
        note.title,
        note.path,
        note.createdAt,
        note.read ? note.createdAt : null,
        note.record?.projectId ?? null,
        record?.id ?? null,
      ]
    )
  }
}

// Each person is checked before adding, so running this again changes nothing
// and only what is missing is added back. A password already set is kept.
// Returns the person's id and whether they were new.
async function addPerson(
  database: Database,
  person: { name: string; email: string },
  passwordHash: string,
  accountType: AccountType = "staff"
) {
  return database.transaction(async (transaction) => {
    const [existing] = await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, person.email))
      .limit(1)

    let personId = existing?.id

    if (!personId) {
      const [created] = await transaction
        .insert(people)
        .values({
          name: person.name,
          email: person.email,
          emailVerified: true,
          accountType,
        })
        .returning({ id: people.id })

      personId = created!.id
    }

    const [account] = await transaction
      .select({ id: accounts.id, password: accounts.password })
      .from(accounts)
      .where(
        and(
          eq(accounts.personId, personId),
          eq(accounts.providerId, "credential")
        )
      )
      .limit(1)

    if (!account) {
      await transaction.insert(accounts).values({
        personId,
        accountId: personId,
        providerId: "credential",
        password: passwordHash,
      })
    } else if (!account.password) {
      await transaction
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(eq(accounts.id, account.id))
    }

    return { id: personId, isNew: !existing }
  })
}

// The roles each person holds on the project. "everyone" is one person for
// every role, and every project has its client.
export function rolesOnProject(project: SeedProject) {
  const base =
    project.team === "nobody"
      ? []
      : staff
          .filter((person) => person.role !== "IT/Admin")
          .map((person) => ({ handle: person.handle, role: person.role }))

  return [...base, ...(project.extraRoles ?? [])]
}

async function giveProjectRole(
  database: Database,
  personId: string,
  projectId: string,
  role: Role
) {
  await database
    .insert(personProjectRoles)
    .values({ personId, projectId, role })
    .onConflictDoNothing()
}

// Local development only: IMHOGEN's staff, one per role, the test projects
// with their client, and the teams on them. Everyone signs in with the
// password `password`. IT/Admin holds the role company-wide, and the roles in
// qualifiedRoles are also held as a qualification. Returns the people this run
// added.
export async function seed(url: string): Promise<SeedUser[]> {
  assertLocal(url)

  const database = createDatabase(url)

  try {
    const passwordHash = await hashPassword(SEED_PASSWORD)
    const created: SeedUser[] = []
    const ids = new Map<string, string>()
    const teams = new Map<string, { projectId: string; team: Team }>()

    for (const person of staff) {
      const email = emailOf(person.handle)

      const added = await addPerson(
        database,
        { name: person.name, email },
        passwordHash
      )

      ids.set(person.handle, added.id)

      if (holdsCompanyWide(person.role)) {
        await database
          .insert(personCompanyRoles)
          .values({ personId: added.id, role: person.role })
          .onConflictDoNothing()
      }

      if (added.isNew) {
        created.push({ role: person.role, email })
      }
    }

    // The running invoice, receipt, RFQ and order counts go past the seeded
    // invoice, receipt, RFQs and orders, so the next one takes the number after it. Done before any
    // record goes in, so a seed that fails part way never leaves a seeded
    // number the count could give again.
    for (const [name, seeded] of [
      ["invoice", seededInvoice],
      ["receipt", seededReceipt],
      ["rfq", seededRfq],
      ["po", seededPo],
      ["ncr", seededNcr],
    ] as const) {
      await database
        .insert(counters)
        .values({ name, ...seeded })
        .onConflictDoUpdate({
          target: [counters.name, counters.period],
          set: {
            value: sql`greatest(${counters.value}, ${seeded.value})`,
          },
        })
    }

    for (const project of seedProjects) {
      const projectId = await findOrCreateProject(database, project)

      await addRequest(database, project, projectId)

      const client = await addPerson(
        database,
        project.client,
        passwordHash,
        "client"
      )

      await giveProjectRole(database, client.id, projectId, "Client")

      if (client.isNew) {
        created.push({ role: "Client", email: project.client.email })
      }

      // The client too, so a record the client signed ("role:Client")
      // names them.
      const team: Team = new Map([["Client", client.id]])
      const held = rolesOnProject(project)

      for (const { handle, role } of held) {
        staffByHandle(handle)

        if (!team.has(role)) {
          team.set(role, ids.get(handle)!)
        }
      }

      // One insert for the whole team: there are many test projects.
      if (held.length > 0) {
        await database
          .insert(personProjectRoles)
          .values(
            held.map(({ handle, role }) => ({
              personId: ids.get(handle)!,
              projectId,
              role,
            }))
          )
          .onConflictDoNothing()
      }

      teams.set(project.name, { projectId, team })
      await addRecords(database, project, projectId, team, ids)
    }

    // After every project, because the notifications point at their records.
    await addNotifications(database, teams, ids)

    // The machines, each on its project by name, kept by the seeded WS.
    await database
      .insert(workCells)
      .values(
        seedWorkCells.map((cell) => ({
          name: cell.name,
          status: cell.status,
          projectId: cell.project
            ? (teams.get(cell.project)?.projectId ?? null)
            : null,
          updatedBy: ids.get("ws")!,
        }))
      )
      .onConflictDoNothing()

    return created
  } finally {
    await database.pool.end()
  }
}
