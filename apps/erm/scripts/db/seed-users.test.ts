import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { createTestDatabase, resetTestData } from "@/db/testing"
import { createAuth } from "@/server/auth/auth"
import { validateRecord } from "@imhogen/engine/records/validate"
import { availableTools, opensByJob } from "@imhogen/engine/workflow/workflow"
import { tools } from "@imhogen/engine/tools/registry"

import { registerAllTools } from "@/workbooks"
import { listProjectsFor } from "@imhogen/engine/projects/projects"
import { projectsNeedingTeam } from "@/server/staff/team"
import { workloadOf } from "@/server/staff/staff"

import { emailOf, loginFor, staff } from "./seed-data/people"
import {
  BROKEN_TEAM_PROJECT,
  CURRENT_TOOL,
  INVOICE_SENT_BACK_PROJECT,
  NEEDS_TEAM,
  currentToolFor,
  client,
  projects as seedProjects,
  routeOf,
  testProjects,
  toolProjectName,
} from "./seed-data/projects"
import { projectRecords } from "./seed-data/records"
import { seed } from "./seed-users"

registerAllTools(tools)

// Seeding the whole database, a Test project for every tool built and more
// with every tool, takes several seconds, so these tests get more than the
// default.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3000",
})

const url = process.env.TEST_DATABASE_URL!

const PEOPLE = staff.length + 1

const ADMIN = emailOf("itadmin")

const FILL_IN = toolProjectName("Tier_1", "open")

async function count(
  table: "people" | "projects" | "person_project_roles" | "person_company_roles"
) {
  const { rows } = await database.pool.query<{ n: string }>(
    `SELECT count(*) AS n FROM ${table}`
  )

  return Number(rows[0]!.n)
}

async function idOf(email: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM people WHERE email = $1",
    [email]
  )

  return rows[0]!.id
}

async function projectIdOf(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM projects WHERE name = $1",
    [name]
  )

  return rows[0]!.id
}

// Seeding takes several seconds, so the database is seeded once, from
// empty, and every test reads that. The tests under "seeding again" change
// it and seed again, which puts it back as it was.
let firstRun: Awaited<ReturnType<typeof seed>>

beforeAll(async () => {
  await resetTestData(database)
  firstRun = await seed(url)
})

afterAll(async () => {
  await database.pool.end()
})

describe("the people", () => {
  it("adds one person per role, each at the role's address, and one client", async () => {
    const created = firstRun

    expect(await count("people")).toBe(PEOPLE)
    expect(created).toHaveLength(PEOPLE)
    expect(created).toContainEqual({ role: "QA", email: "qa@imhogen.test" })
    expect(created).toContainEqual({ role: "OM", email: "om@imhogen.test" })
    expect(created.filter((person) => person.role === "Client")).toEqual([
      { role: "Client", email: client.email },
    ])
  })

  it("holds IT/Admin company-wide and gives the assignable roles, and the fabrication, quality and delivery pages', as qualifications", async () => {
    const { rows } = await database.pool.query<{ role: string; n: string }>(
      `SELECT role, count(*) AS n FROM person_company_roles GROUP BY role`
    )

    const held = Object.fromEntries(
      rows.map((row) => [row.role, Number(row.n)])
    )

    expect(held).toEqual({
      "IT/Admin": 1,
      PM: 1,
      OM: 1,
      FO: 1,
      LE: 1,
      AE: 1,
      HE: 1,
      LD: 1,
      PO: 1,
      WS: 1,
      CR: 1,
      QA: 1,
      LO: 1,
    })
  })

  it("uses no demo names and no example.com addresses", async () => {
    const { rows } = await database.pool.query(
      `SELECT name, email FROM people
        WHERE name ILIKE '%demo%' OR email ILIKE '%example.com'`
    )

    expect(rows).toEqual([])
  })

  it(
    "lets every one of them sign in with the password `password`",
    {
      timeout: 30_000,
    },
    async () => {
      const { rows } = await database.pool.query<{ email: string }>(
        "SELECT email FROM people"
      )

      for (const { email } of rows) {
        const result = await auth.api.signInEmail({
          body: { email, password: "password" },
        })

        expect(result.user.email).toBe(email)
      }
    }
  )
})

describe("the projects", () => {
  it("adds every project, each with its website request and a request ID made from when it arrived", async () => {
    expect(await count("projects")).toBe(seedProjects.length)

    const { rows } = await database.pool.query<{
      request_id: string
      submission_id: string
      email: string
    }>(
      `SELECT p.request_id, i.request_id AS submission_id, i.submission->>'email' AS email
         FROM projects p
         JOIN intake_submissions i ON i.project_id = p.id`
    )

    expect(rows).toHaveLength(seedProjects.length)

    for (const row of rows) {
      expect(row.request_id).toBe(row.submission_id)
      expect(row.request_id).toMatch(/^T[13]-\d{13}$/)
      expect(row.email).toBe(client.email)
    }
  })

  it("puts every role on the tool's projects, and the client", async () => {
    const { rows } = await database.pool.query<{ role: string }>(
      `SELECT DISTINCT role FROM person_project_roles WHERE project_id = $1`,
      [await projectIdOf(FILL_IN)]
    )

    expect(rows).toHaveLength(18)
  })

  it(`has every tool before ${CURRENT_TOOL} locked on Fill in, so ${CURRENT_TOOL} is open and not started`, async () => {
    const project = await projectIdOf(FILL_IN)

    const { rows } = await database.pool.query<{
      tool_id: string
      state: string
    }>(`SELECT tool_id, state FROM tool_records WHERE project_id = $1`, [
      project,
    ])

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((row) => row.state === "locked")).toBe(true)
    expect(rows.map((row) => row.tool_id)).not.toContain(CURRENT_TOOL)

    const open = (await availableTools(database, project)).map(
      (tool) => tool.toolId
    )

    expect(open).toContain(CURRENT_TOOL)
  })

  it("has a Test project for every tool after D1.1 on each tier, with that tool open and every one before it locked", async () => {
    for (const track of ["Tier_1", "Tier_3"] as const) {
      expect(
        testProjects
          .filter((each) => each.project.serviceTrack === track)
          .map((each) => each.toolId)
      ).toEqual(routeOf(track).slice(1))
    }

    for (const { project, toolId } of testProjects) {
      const id = await projectIdOf(project.name)

      const { rows } = await database.pool.query<{
        tool_id: string
        state: string
      }>(`SELECT tool_id, state FROM tool_records WHERE project_id = $1`, [id])

      const route = routeOf(project.serviceTrack)

      // A tool only an app job opens, such as D3.11, is never open to
      // start: its project holds the empty draft the job opened instead.
      // So does a tool whose records the app starts when another locks,
      // such as D7.5's order once D7.4 locks, or an inspection's Run 1,
      // such as D9.2's once D9.1 locks.
      const byJob =
        opensByJob(toolId) ||
        tools.getTool(toolId)?.manyRecords?.startsOnLock === true ||
        tools.getTool(toolId)?.manyRecords?.runs !== undefined ||
        tools.getTool(toolId)?.manyRecords?.byApp === true

      const earlier = byJob
        ? rows.filter((row) => row.tool_id !== toolId)
        : rows

      expect(earlier.every((row) => row.state === "locked")).toBe(true)
      expect(
        earlier.every(
          (row) => route.indexOf(row.tool_id) < route.indexOf(toolId)
        )
      ).toBe(true)

      if (byJob) {
        expect(
          rows.filter((row) => row.tool_id === toolId),
          project.name
        ).toEqual([{ tool_id: toolId, state: "draft" }])
      } else {
        expect(
          (await availableTools(database, id)).map((tool) => tool.toolId),
          project.name
        ).toContain(toolId)
      }
    }
  })

  it(`has ${CURRENT_TOOL} submitted by the LE on Approve, and approved by the PM on Approved`, async () => {
    const { rows } = await database.pool.query(
      `SELECT pr.name, r.state,
              (SELECT p.email FROM people p WHERE p.id = r.submitted_by) AS prepared,
              (SELECT p.email FROM people p WHERE p.id = r.approved_by) AS approved
         FROM tool_records r
         JOIN projects pr ON pr.id = r.project_id
        WHERE r.tool_id = $1 AND pr.name LIKE $2
        ORDER BY pr.name`,
      [CURRENT_TOOL, `%${CURRENT_TOOL} Tier 1%`]
    )

    expect(rows).toEqual([
      {
        name: toolProjectName("Tier_1", "submitted"),
        state: "submitted",
        prepared: loginFor("LE"),
        approved: null,
      },
      {
        name: toolProjectName("Tier_1", "locked"),
        state: "locked",
        prepared: loginFor("LE"),
        approved: loginFor("PM"),
      },
    ])
  })

  it(`opens ${currentToolFor("Tier_3")} on the Tier 3 Fill in, and never D1.3 or D1.8`, async () => {
    const open = (
      await availableTools(
        database,
        await projectIdOf(toolProjectName("Tier_3", "open"))
      )
    ).map((tool) => tool.toolId)

    expect(open).toContain(currentToolFor("Tier_3"))
    expect(open).not.toContain("D1.3")
    expect(open).not.toContain("D1.8")
  })
})

describe("the records", () => {
  // Every seeded record is checked, which takes longer as the seed grows.
  it(
    "are each valid for their tool, as a draft or as the OM submitted it",
    {
      timeout: 120_000,
    },
    () => {
      for (const [name, records] of projectRecords) {
        for (const record of records) {
          // Approved is written by the system when the PM approves, so the OM
          // submitted Reviewed in its place.
          const submitted = JSON.parse(
            JSON.stringify(record.payload).replaceAll(
              '"Approved"',
              '"Reviewed"'
            )
          )

          // What the system writes, such as D1.4's delivery status, the times
          // D1.5 sent or the meeting D1.6 copied from D1.5, is never typed, so
          // it is not checked as typed.
          for (const field of tools.getTool(record.toolId)?.fields ?? []) {
            // A review's own answer Approved, such as D2.3's status, is typed.
            if (field.type === "select" && field.options.includes("Approved")) {
              submitted[field.key] = record.payload[field.key]
            }

            // So is a review row's, such as P2.1's Decision: the table is
            // checked as written.
            if (
              field.type === "table" &&
              field.columns.some(
                (column) =>
                  column.type === "select" &&
                  column.options.includes("Approved")
              )
            ) {
              submitted[field.key] = structuredClone(record.payload[field.key])
            }

            if (
              field.systemFilled ||
              field.inherited ||
              // Written by signing, never typed.
              field.type === "signature" ||
              (field.type === "table" && field.readOnly)
            ) {
              delete submitted[field.key]
            }

            // A row's worked-out total, such as D1.14's, is the system's too,
            // and a row's signature, such as D8.3's technicians', is written
            // by signing.
            if (field.type === "table" && Array.isArray(submitted[field.key])) {
              for (const column of field.columns) {
                if (column.systemFilled || column.type === "signature") {
                  for (const row of submitted[field.key]) {
                    delete row[column.key]
                  }
                }
              }
            }
          }

          const result = validateRecord(record.toolId, submitted, {
            forSubmit: record.state !== "draft",
          })

          // A date not in the past, such as D12.1's training day, was
          // checked against the day it was submitted, not today.
          const errors = result.ok
            ? []
            : result.errors.filter(
                (error) => error.message !== "The date can't be in the past"
              )

          expect({ name, toolId: record.toolId, errors }).toMatchObject({
            errors: [],
          })
        }
      }
    }
  )

  it("run in order: only the last record of a project is still open", () => {
    for (const records of projectRecords.values()) {
      const states = records.map((record) => record.state)

      expect(states.slice(0, -1).every((state) => state === "locked")).toBe(
        true
      )
    }
  })
})

describe("the invoice the PM sent back", () => {
  it("seeds a failed D3.5, a D3.4 draft for the FO and the reason for it", async () => {
    const projectId = await projectIdOf(INVOICE_SENT_BACK_PROJECT)

    const { rows } = await database.pool.query<{
      tool_id: string
      state: string
      authorized: string | null
      fo_signature: string | null
      reason: string | null
    }>(
      `SELECT r.tool_id, r.state, r.payload->>'authorized' AS authorized,
              r.payload->>'foSignature' AS fo_signature, a.reason
         FROM tool_records r
         LEFT JOIN audit_log a ON a.record_id = r.id
                              AND a.action = 'transitioned'
                              AND a.field = 'state'
        WHERE r.project_id = $1 AND r.tool_id IN ('D3.4', 'D3.5')
        ORDER BY r.tool_id`,
      [projectId]
    )

    expect(rows).toEqual([
      {
        tool_id: "D3.4",
        state: "draft",
        authorized: null,
        fo_signature: null,
        reason: "D3.5 sent it back: No. 2.2: VAT should be 15% of the subtotal",
      },
      {
        tool_id: "D3.5",
        state: "locked",
        authorized: "No",
        fo_signature: null,
        reason: null,
      },
    ])
  })
})

describe("what the PMs see", () => {
  it("gives each PM a record to approve or a change to decide, D9.8 and D12.1 among them, the FO the D3.3, D7.2 and D7.5, and the HE the P3a.1, P3a.2, P3a.3, P3b.1, P3b.2, P3b.3, P4.1a, P4.1b, P4.2a, P4.2b, P4.3, both P4.4a, P4.4b, P4.5a, P4.5b, P5a.1, P5a.2, P5a.3, P5a.4, P5a.5, P5b.1, P5b.2, P6.1, P6.2, D6.5.4, D6.9, D7.4, D9.7, D10.2, D10.4 and D10.5 waiting for them, the LE the D6.6, D7.1, D8.1, D8.4, D9.3, both D9.5, D9.6, D9.7, D10.1, D10.3 and RND.D1.3, QA the D7.6, D8.5, D8.6, D9.6 and D11.2, the LO the D7.7 and D10.6, the client the D11.3 and D11.4, the HE the D11.4 the client signed and the D11.5, and the technician his row of D8.3, with an unread note for it", async () => {
    const { rows } = await database.pool.query<{
      email: string
      kind: string
    }>(
      `SELECT p.email, n.kind
         FROM notifications n
         JOIN people p ON p.id = n.person_id
        WHERE n.read_at IS NULL
        ORDER BY p.email, n.kind`
    )

    expect(rows).toEqual([
      // D11.3's site acceptance, submitted by the Field Engineer, and
      // D11.4's handover certificate, submitted by the LO, each waiting for
      // the client to sign.
      { email: client.email, kind: "approval_needed" },
      { email: client.email, kind: "approval_needed" },
      // D3.3, D7.2 over budget, and D7.5's order, each waiting for the FO.
      { email: loginFor("FO"), kind: "approval_needed" },
      { email: loginFor("FO"), kind: "approval_needed" },
      { email: loginFor("FO"), kind: "approval_needed" },
      // D11.4, signed by the client and waiting for the HE's
      // countersignature, and D11.5, submitted by the FO and waiting for
      // the HE's signature.
      { email: loginFor("HE"), kind: "approval_needed" },
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3a.1, submitted with the sample's diagram and waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3a.2, submitted with the sample's seven stages, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3a.3, submitted with the sample's drawing, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3b.1, submitted with the sample's functions, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3b.2, submitted with the sample's evoked function, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P3b.3, submitted with a sample drawing, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.1a, submitted with the sample's options, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.1b, submitted with the sample's options, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.2a, submitted with the sample's concepts, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.2b, submitted with the sample's evoked picks, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.3, submitted with the sample's scores, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.4a, submitted with a drawing, and P4.4a marked Not required,
      // each waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.4b, submitted with the sample's key, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.5a, submitted with three organs and a canvas, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P4.5b, submitted with a canvas and Notes for each synthesis,
      // waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P5a.1, submitted with the sample's requirements, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P5a.2, submitted with the sample's detailed requirements, waiting
      // for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P5a.3, submitted with the sample's variants, waiting for the HE.
      { email: loginFor("HE"), kind: "approval_needed" },
      // P5a.4, P5a.5, P5b.1, P5b.2, P6.1 and P6.2, each submitted with the
      // sample's groups, layouts, parts or tree, D6.5.4 with its closed
      // checks, D6.9 with every check Pass, and D7.4 with Tema Metals Ltd
      // picked, D9.7's certificate the LE signed, and D10.2 with every
      // section Approved, D10.4 with every step Pass, and D10.5 with its two
      // library parts, waiting for the HE.
      ...Array.from({ length: 13 }, () => ({
        email: loginFor("HE"),
        kind: "approval_needed",
      })),
      // D6.6 with the sheet's three changes, and D7.1 with its parts list,
      // each waiting for the LE's signature, and D8.1's work order for the
      // 21 Jun 2027 shift, D8.4's traveler for the Main Chassis Frame, and
      // D9.3's Run 1 with the hopper width out of tolerance, D9.5's NCR for
      // D9.4's failed base frame, D9.6's rework order for it with the
      // red tag off, D9.7's certificate the QA signed, and the NCR for
      // D9.3's hopper width that keeps a certificate from going out, and
      // D10.1's two shop-floor changes, D10.3's package with its three
      // PDFs, and RND.D1.3's six renders, each waiting for the LE's
      // approval.
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      { email: loginFor("LE"), kind: "approval_needed" },
      // D7.7's ledger, signed by the IO and waiting for the LO to approve,
      // and D10.6's notice, submitted by CR and waiting for the LO to sign.
      { email: loginFor("LO"), kind: "approval_needed" },
      { email: loginFor("LO"), kind: "approval_needed" },
      { email: loginFor("PM"), kind: "approval_needed" },
      { email: loginFor("PM"), kind: "approval_needed" },
      // D9.8's delivery notice, submitted by the QA and waiting for the
      // PM's signature.
      { email: loginFor("PM"), kind: "approval_needed" },
      // D3.10 for 2.2, submitted and waiting for the PM's signature.
      { email: loginFor("PM"), kind: "approval_needed" },
      // D3.11 for 2.2, submitted and waiting for the PM's signature.
      { email: loginFor("PM"), kind: "approval_needed" },
      // D12.1's syllabus, submitted by the LFE and waiting for the PM's
      // signature.
      { email: loginFor("PM"), kind: "approval_needed" },
      { email: loginFor("PM"), kind: "change_waiting" },
      // D7.6's delivery, logged by the IO and waiting for QA to inspect it,
      // and D8.5's inspection of the Main Chassis Frame, asked for by the
      // WS, D8.6, the Fabrication Completion Notice, for the QA to sign
      // before the LE, D9.6's rework order for the QA to sign the red tag
      // off, and D11.2's inspection log, submitted by the IO.
      { email: loginFor("QA"), kind: "approval_needed" },
      { email: loginFor("QA"), kind: "approval_needed" },
      { email: loginFor("QA"), kind: "approval_needed" },
      { email: loginFor("QA"), kind: "approval_needed" },
      { email: loginFor("QA"), kind: "approval_needed" },
      // D8.3's safety briefing, waiting for the technician to sign his row.
      { email: loginFor("T"), kind: "signature_needed" },
    ])
  })

  it("has one change request waiting, on D1.1 of the approved project, asked by its OM", async () => {
    const { rows } = await database.pool.query(
      `SELECT r.tool_id, c.status, p.email
         FROM change_requests c
         JOIN tool_records r ON r.id = c.record_id
         JOIN people p ON p.id = c.requested_by`
    )

    expect(rows).toEqual([
      {
        tool_id: "D1.1",
        status: "requested",
        email: loginFor("OM"),
      },
    ])
  })

  it("adds no second change request or note when it runs again", async () => {
    const before = await database.pool.query(
      "SELECT (SELECT count(*) FROM notifications) AS n, (SELECT count(*) FROM change_requests) AS c"
    )

    await seed(url)

    const after = await database.pool.query(
      "SELECT (SELECT count(*) FROM notifications) AS n, (SELECT count(*) FROM change_requests) AS c"
    )

    expect(after.rows).toEqual(before.rows)
  })
})

describe("what the IT/Admin sees", () => {
  it("sees every project", async () => {
    const listed = await listProjectsFor(database, await idOf(ADMIN))

    expect(listed.map((project) => project.name).sort()).toEqual(
      seedProjects.map((project) => project.name).sort()
    )
  })

  it("lists the running projects short of a PM or an OM, and no others", async () => {
    const needing = await projectsNeedingTeam(database, await idOf(ADMIN))

    expect(needing.map((project) => project.name)).toEqual([NEEDS_TEAM])
  })

  it("seeds the broken-team project with PM also LE, a second LE, and D1.11 submitted by PM", async () => {
    const projectId = await projectIdOf(BROKEN_TEAM_PROJECT)
    const pmId = await idOf(loginFor("PM"))
    const leId = await idOf(loginFor("LE"))

    const { rows: leads } = await database.pool.query<{ person_id: string }>(
      "SELECT person_id FROM person_project_roles WHERE project_id = $1 AND role = 'LE'",
      [projectId]
    )

    expect(leads.map((row) => row.person_id).sort()).toEqual(
      [pmId, leId].sort()
    )

    const { rows: risk } = await database.pool.query<{
      state: string
      submitted_by: string | null
    }>(
      "SELECT state, submitted_by FROM tool_records WHERE project_id = $1 AND tool_id = 'D1.11'",
      [projectId]
    )

    expect(risk).toEqual([{ state: "submitted", submitted_by: pmId }])
  })

  it("keeps everyone free to take the project that needs a team", async () => {
    const admin = await idOf(ADMIN)

    for (const person of staff) {
      for (const load of await workloadOf(
        database,
        admin,
        await idOf(emailOf(person.handle))
      )) {
        expect(load.count).toBeLessThan(load.limit)
      }
    }
  })
})

describe("what the other roles see", () => {
  it("shows the PM every project but the one waiting for a team", async () => {
    const listed = await listProjectsFor(database, await idOf(loginFor("PM")))

    expect(listed.map((project) => project.name).sort()).toEqual(
      seedProjects
        .map((project) => project.name)
        .filter((name) => name !== NEEDS_TEAM)
        .sort()
    )
  })
})
