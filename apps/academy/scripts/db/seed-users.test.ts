import { getDocumentControl } from "@imhogen/engine/document-control"
import { createFakeTransport } from "@imhogen/engine/email"
import { seedFiles } from "@imhogen/engine/files/storage"
import { systemActor } from "@imhogen/engine/system"
import { asc, eq, inArray } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projects, supervisorRequests } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { isReminderTime, workingDaysWaited } from "@/lib/working-days"
import { createAuth } from "@/server/auth/auth"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { readLinked } from "@/server/linked/read-linked"
import { readOrigin } from "@/server/linked/read-origin"
import { listReviews } from "@/server/phases/read-reviews"
import { sendBackPhase } from "@/server/phases/decide-phase"
import { approvedWinner } from "@/server/phases/approved-winner"
import { readPhase } from "@/server/phases/read-phase"
import { readVersion } from "@/server/phases/read-version"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { followUpRequests } from "@/server/supervisors/follow-up-requests"
import { followUpWaits } from "@/server/supervisors/follow-up-waits"
import { listTeams } from "@/server/supervisors/read-teams"
import { withdrawRequest } from "@/server/supervisors/withdraw-request"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "@/db/testing"

import { previews } from "./preview"
import { SEED_PASSWORD, seededPeople } from "./seed-data"
import { workingDaysBefore } from "./seed-supervisors"
import { withSamples } from "./all-samples"
import { seed as seedWith } from "./seed-users"

// Each test seeds a whole database, some of them twice, and a machine that runs
// other tests at the same time is slow at it.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 })

// A sample with a file of its own is tested beside it, so a new one never changes
// what these tests list and count.
const seed = (url: string) => seedWith(url, withSamples([]))

const database = createTestDatabase()

// What the seed makes of an empty database, which is the same for every test.
const firstSeed = startOf(database, async () => {
  await seed(testDatabaseUrl())
})

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

async function rowsOf(query: string) {
  const { rows } = await database.pool.query(query)

  return rows
}

const seeded = async () => ({
  people: await rowsOf("SELECT * FROM people ORDER BY id"),
  accounts: await rowsOf("SELECT * FROM accounts ORDER BY id"),
  workspaces: await rowsOf("SELECT * FROM workspaces ORDER BY id"),
  members: await rowsOf(
    "SELECT * FROM workspace_members ORDER BY workspace_id, person_id"
  ),
  profiles: await rowsOf("SELECT * FROM person_profiles ORDER BY person_id"),
  log: await rowsOf("SELECT * FROM workspace_log ORDER BY id"),
  notifications: await rowsOf("SELECT * FROM notifications ORDER BY id"),
  staff: await rowsOf("SELECT * FROM person_company_roles"),
  accessLog: await rowsOf("SELECT * FROM access_log ORDER BY id"),
  projects: await rowsOf("SELECT * FROM projects ORDER BY id"),
  teams: await rowsOf(
    "SELECT * FROM person_project_roles ORDER BY project_id, person_id, role"
  ),
  groups: await rowsOf("SELECT * FROM supervisor_groups ORDER BY id"),
  contacts: await rowsOf("SELECT * FROM supervisor_contacts ORDER BY id"),
  lists: await rowsOf("SELECT * FROM supervisor_list_people ORDER BY id"),
  requests: await rowsOf("SELECT * FROM supervisor_requests ORDER BY id"),
  replacements: await rowsOf("SELECT * FROM supervisor_replacements"),
  reminders: await rowsOf("SELECT * FROM phase_reminders"),
  supervisorLog: await rowsOf("SELECT * FROM supervisor_log ORDER BY id"),
  vouchers: await rowsOf("SELECT * FROM vouchers ORDER BY id"),
  voucherHistory: await rowsOf("SELECT * FROM voucher_history ORDER BY id"),
  emails: await rowsOf("SELECT * FROM email_log ORDER BY id"),
  details: await rowsOf("SELECT * FROM project_details ORDER BY project_id"),
  calendars: await rowsOf("SELECT * FROM project_calendars ORDER BY id"),
  dates: await rowsOf(
    "SELECT * FROM project_calendar_dates ORDER BY calendar_id, phase"
  ),
  invitations: await rowsOf("SELECT * FROM project_invitations ORDER BY id"),
  counters: await rowsOf("SELECT * FROM counters"),
  phases: await rowsOf(
    "SELECT * FROM project_phases ORDER BY project_id, workbook"
  ),
  records: await rowsOf("SELECT * FROM tool_records ORDER BY id"),
  files: await rowsOf("SELECT * FROM files ORDER BY id"),
  submissions: await rowsOf("SELECT * FROM phase_submissions ORDER BY id"),
  signatures: await rowsOf("SELECT * FROM phase_signatures ORDER BY id"),
  releases: await rowsOf(
    "SELECT * FROM phase_releases ORDER BY project_id, workbook, item"
  ),
  explanations: await rowsOf(
    "SELECT * FROM phase_test_explanations ORDER BY project_id, workbook, test_id"
  ),
  changes: await rowsOf("SELECT * FROM phase_change_requests ORDER BY id"),
  marks: await rowsOf("SELECT * FROM phase_marks ORDER BY id"),
  versions: await rowsOf("SELECT * FROM phase_versions ORDER BY id"),
  versionRecords: await rowsOf(
    "SELECT * FROM phase_version_records ORDER BY version_id, tool_id"
  ),
  limits: await rowsOf(
    'SELECT * FROM project_limits ORDER BY project_id, "limit"'
  ),
  comments: await rowsOf("SELECT * FROM record_comments ORDER BY id"),
  minutes: await rowsOf("SELECT * FROM meeting_minutes ORDER BY id"),
  audit: await rowsOf("SELECT * FROM audit_log ORDER BY id"),
})

describe("seed", () => {
  it("adds the students, the lecturers and IMHOGEN's staff, who can sign in, and nobody twice", async () => {
    await firstSeed()
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query(
      "SELECT name, email FROM people WHERE name <> 'System' AND account_type = 'client' ORDER BY email"
    )

    expect(rows).toEqual([
      { name: "Yaw Frimpong", email: "analysis.eng@university.example" },
      { name: "Kofi Asante", email: "association.contact@university.example" },
      { name: "Adwoa Nyarko", email: "association.lead@university.example" },
      { name: "Abena Darkoa", email: "cad.specialist@university.example" },
      { name: "Efua Darko", email: "concept.lead@university.example" },
      {
        name: "Prof. Akua Sarpong",
        email: "department.contact@university.example",
      },
      { name: "Esi Mansah", email: "design.lead@university.example" },
      { name: "Ama Osei", email: "dryer.lead@university.example" },
      { name: "Efua Sackey", email: "finance@imhogen.example" },
      { name: "Akua Mensimah", email: "line.analyst@university.example" },
      { name: "Kwame Boateng", email: "line.lead@university.example" },
      { name: "Ing. Kojo Antwi", email: "mentor@millworks.example" },
      { name: "Ama Owusu", email: "ops@imhogen.example" },
      { name: "Mawuli Tetteh", email: "process.analyst@university.example" },
      { name: "Efua Ansah", email: "process.lead@university.example" },
      { name: "Kwesi Appiah", email: "research.lead@university.example" },
      { name: "Dr. Selorm Agbeko", email: "selorm.agbeko@university.example" },
      { name: "Kwaku Boateng", email: "student.lead@university.example" },
      {
        name: "Dr. K. Mensah-Bonsu",
        email: "supervisor.cl3@university.example",
      },
      { name: "Kojo Antwi", email: "test.engineer@university.example" },
      { name: "Nana Yaa Serwaa", email: "test.lead@university.example" },
      {
        name: "Dr. Akosua Tetteh",
        email: "visiting.lecturer@university.example",
      },
      { name: "Ing. Yaa Boakye", email: "yaa.boakye@millworks.example" },
    ])

    const auth = createAuth(database, {
      secret: "test-secret-test-secret-test-secret-123",
      baseURL: "http://localhost:3001",
    })

    for (const { email } of seededPeople) {
      const { user } = await auth.api.signInEmail({
        body: { email, password: SEED_PASSWORD },
      })

      expect(user.email).toBe(email)
    }
    // Each sign-in checks a password, which is slow on purpose.
  }, 60_000)

  it("keeps a password already set", async () => {
    await firstSeed()
    await database.pool.query("UPDATE accounts SET password = 'theirs'")
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query(
      "SELECT DISTINCT password FROM accounts"
    )

    expect(rows).toEqual([{ password: "theirs" }])
  })

  it("adds each workspace with its plan and people, and Esi joins her own first", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT person.name AS person, m.role, w.name, w.plan
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         JOIN people person ON person.id = m.person_id
         ORDER BY person.name, m.joined_at`
      )
    ).toEqual([
      {
        person: "Abena Darkoa",
        role: "owner",
        name: "Flour Line Team 2026",
        plan: "capstone_pro",
      },
      {
        person: "Abena Darkoa",
        role: "member",
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
      },
      {
        person: "Abena Darkoa",
        role: "member",
        name: "Cassava Processing Group 2026",
        plan: "capstone_pro",
      },
      {
        person: "Adwoa Nyarko",
        role: "owner",
        name: "Association Workshop Team 2026",
        plan: "academy_free",
      },
      {
        person: "Akua Mensimah",
        role: "owner",
        name: "Station Timing Team 2026",
        plan: "academy_free",
      },
      {
        person: "Ama Osei",
        role: "owner",
        name: "Flash Drying Research Team 2026",
        plan: "academy_free",
      },
      {
        person: "Dr. K. Mensah-Bonsu",
        role: "owner",
        name: "Mensah-Bonsu Capstone Teams 2026",
        plan: "academy_free",
      },
      {
        person: "Efua Ansah",
        role: "owner",
        name: "Flour Line Machines 2026",
        plan: "academy_free",
      },
      {
        person: "Efua Darko",
        role: "owner",
        name: "Cassava Concept Team 2026",
        plan: "academy_free",
      },
      {
        person: "Esi Mansah",
        role: "owner",
        name: "Cassava Processing Group 2026",
        plan: "capstone_pro",
      },
      {
        person: "Esi Mansah",
        role: "member",
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
      },
      {
        person: "Kofi Asante",
        role: "owner",
        name: "Flash Dryer Research 2026",
        plan: "academy_free",
      },
      {
        person: "Kofi Asante",
        role: "member",
        name: "Flour Line Team 2026",
        plan: "capstone_pro",
      },
      {
        person: "Kojo Antwi",
        role: "owner",
        name: "Slicer Team 2026",
        plan: "academy_free",
      },
      {
        person: "Kwaku Boateng",
        role: "owner",
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
      },
      {
        person: "Kwame Boateng",
        role: "owner",
        name: "Cassava Line Team 2026",
        plan: "academy_free",
      },
      {
        person: "Kwesi Appiah",
        role: "owner",
        name: "Solar Drying Team 2026",
        plan: "capstone_pro",
      },
      {
        person: "Mawuli Tetteh",
        role: "owner",
        name: "Gari Line Team 2026",
        plan: "academy_free",
      },
      {
        person: "Mawuli Tetteh",
        role: "member",
        name: "Flour Line Machines 2026",
        plan: "academy_free",
      },
      {
        person: "Nana Yaa Serwaa",
        role: "owner",
        name: "Grater Team 2026",
        plan: "academy_free",
      },
    ])
  })

  it("sets up everyone but Yaw and IMHOGEN's own, all at KNUST, Mechanical", async () => {
    await firstSeed()

    const knust = {
      university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
      department: "Mechanical",
    }

    expect(
      await rowsOf(
        `SELECT person.name, p.persona, p.university, p.department
         FROM person_profiles p JOIN people person ON person.id = p.person_id
         ORDER BY person.name`
      )
    ).toEqual([
      { name: "Abena Darkoa", persona: "student", ...knust },
      { name: "Adwoa Nyarko", persona: "student", ...knust },
      { name: "Akua Mensimah", persona: "student", ...knust },
      { name: "Ama Osei", persona: "student", ...knust },
      { name: "Dr. Akosua Tetteh", persona: "lecturer", ...knust },
      { name: "Dr. K. Mensah-Bonsu", persona: "lecturer", ...knust },
      { name: "Dr. Selorm Agbeko", persona: "student", ...knust },
      { name: "Efua Ansah", persona: "student", ...knust },
      { name: "Efua Darko", persona: "student", ...knust },
      { name: "Esi Mansah", persona: "student", ...knust },
      { name: "Ing. Kojo Antwi", persona: "lecturer", ...knust },
      { name: "Ing. Yaa Boakye", persona: "lecturer", ...knust },
      { name: "Kofi Asante", persona: "student", ...knust },
      { name: "Kojo Antwi", persona: "student", ...knust },
      { name: "Kwaku Boateng", persona: "student", ...knust },
      { name: "Kwame Boateng", persona: "student", ...knust },
      { name: "Kwesi Appiah", persona: "student", ...knust },
      { name: "Mawuli Tetteh", persona: "student", ...knust },
      { name: "Nana Yaa Serwaa", persona: "student", ...knust },
      { name: "Prof. Akua Sarpong", persona: "lecturer", ...knust },
    ])
  })

  it("leaves Ama IMHOGEN staff and Efua Sackey finance staff, and the requests as the issues list them", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT person.name, r.role
         FROM person_company_roles r JOIN people person ON person.id = r.person_id
         ORDER BY person.name`
      )
    ).toEqual([
      { name: "Ama Owusu", role: "IMHOGEN" },
      { name: "Efua Sackey", role: "Finance" },
    ])

    const requests = await database
      .select({
        project: projects.requestId,
        supervisor: supervisorRequests.supervisorEmail,
        status: supervisorRequests.status,
        waitsFor: supervisorRequests.waitsFor,
        reason: supervisorRequests.imhogenReason,
        decidedBy: supervisorRequests.decidedBy,
        askedAt: supervisorRequests.askedAt,
      })
      .from(supervisorRequests)
      .innerJoin(projects, eq(projects.id, supervisorRequests.projectId))
      .orderBy(asc(projects.requestId))

    const waiting = { status: "waiting", decidedBy: null }

    const [staff] = await rowsOf(
      "SELECT id FROM people WHERE email = 'ops@imhogen.example'"
    )

    expect(
      requests.map(({ askedAt, ...request }) => ({
        ...request,
        waited: workingDaysWaited(askedAt, new Date()),
      }))
    ).toEqual([
      {
        project: "IGA-2026-001",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 0,
      },
      {
        project: "IGA-2026-002",
        supervisor: "efua.quaye@university.example",
        ...waiting,
        waitsFor: "contact",
        reason: null,
        waited: 3,
      },
      {
        project: "IGA-2026-003",
        supervisor: "k.ofori@drytech.example",
        ...waiting,
        waitsFor: "imhogen",
        reason: "contact_on_team",
        waited: 1,
      },
      {
        project: "IGA-2026-004",
        supervisor: "a.badu@slicers.example",
        ...waiting,
        waitsFor: "imhogen",
        reason: "independent_team",
        waited: 1,
      },
      {
        project: "IGA-2026-005",
        supervisor: "n.adjei@mail.example",
        ...waiting,
        waitsFor: "imhogen",
        reason: "no_answer",
        waited: 6,
      },
      {
        project: "IGA-2026-006",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 0,
      },
      {
        project: "IGA-2026-007",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 4,
      },
      {
        project: "IGA-2026-008",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 12,
      },
      {
        project: "IGA-2026-009",
        supervisor: "visiting.lecturer@university.example",
        status: "confirmed",
        waitsFor: "contact",
        reason: null,
        decidedBy: staff.id,
        waited: 20,
      },
      {
        project: "IGA-2026-010",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 9,
      },
      {
        project: "IGA-2026-011",
        supervisor: "yaa.boakye@millworks.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 0,
      },
      ...["012", "013"].map((id) => ({
        project: `IGA-2026-${id}`,
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 10,
      })),
      {
        project: "IGA-2026-014",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 8,
      },
      {
        project: "IGA-2026-015",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 5,
      },
      {
        project: "IGA-2026-016",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 16,
      },
      // The confirmation of 017 is kept for 019, the project started from it.
      ...[
        ["017", 12],
        ["018", 0],
        ["019", expect.any(Number)],
      ].map(([id, waited]) => ({
        project: `IGA-2026-${id}`,
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited,
      })),
      {
        project: "IGA-2026-020",
        supervisor: "supervisor.cl3@university.example",
        status: "confirmed",
        waitsFor: null,
        reason: null,
        decidedBy: systemActor,
        waited: 4,
      },
    ])
  })

  it("gives every sample project its form, workspace, team and calendar", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT p.request_id, p.service_track, w.name AS workspace, d.academic_level, d.defence_date::text, d.duration_weeks, d.output, d.research_first, d.team_kind
         FROM project_details d
         JOIN projects p ON p.id = d.project_id
         JOIN workspaces w ON w.id = d.workspace_id
         ORDER BY p.request_id`
      )
    ).toEqual(
      [
        [
          "001",
          "AC-PD",
          "KNUST MechEng Capstone 2026",
          "final_year_capstone",
          "2027-04-15",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "002",
          "AC-PR-B",
          "Flour Line Team 2026",
          "final_year_capstone",
          "2027-06-30",
          24,
          "new_line",
          false,
          "university_course",
        ],
        [
          "003",
          "AC-RD",
          "Flash Dryer Research 2026",
          "final_year_capstone",
          "2027-05-28",
          20,
          "research",
          null,
          "student_association",
        ],
        [
          "004",
          "AC-PD",
          "Cassava Processing Group 2026",
          "student_competition",
          "2027-04-30",
          16,
          "machine",
          false,
          "independent",
        ],
        [
          "005",
          "AC-PR-A",
          "Flour Line Team 2026",
          "course_mini_project",
          "2027-03-26",
          12,
          "existing_process",
          false,
          "university_course",
        ],
        [
          "006",
          "AC-PD",
          "Cassava Processing Group 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "007",
          "AC-PD",
          "Flour Line Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "008",
          "AC-PD",
          "Grater Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "009",
          "AC-PD",
          "Slicer Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "010",
          "AC-PD",
          "Cassava Concept Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "011",
          "AC-PD",
          "Association Workshop Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "student_association",
        ],
        ...["012", "013"].map((id) => [
          id,
          "AC-RD",
          "Solar Drying Team 2026",
          "final_year_capstone",
          "2027-05-28",
          20,
          "research",
          null,
          "university_course",
        ]),
        [
          "014",
          "AC-PR-B",
          "Flour Line Machines 2026",
          "final_year_capstone",
          "2027-05-28",
          20,
          "new_line",
          false,
          "university_course",
        ],
        [
          "015",
          "AC-PR-A",
          "Cassava Line Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "existing_process",
          false,
          "university_course",
        ],
        [
          "016",
          "AC-PD",
          "Solar Drying Team 2026",
          "final_year_capstone",
          "2027-01-04",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "017",
          "AC-PR-B",
          "Gari Line Team 2026",
          "final_year_capstone",
          "2027-05-28",
          20,
          "new_line",
          false,
          "university_course",
        ],
        [
          "018",
          "AC-RD",
          "Flash Drying Research Team 2026",
          "final_year_capstone",
          "2027-05-28",
          20,
          "research",
          null,
          "university_course",
        ],
        [
          "019",
          "AC-PD",
          "Gari Line Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "machine",
          false,
          "university_course",
        ],
        [
          "020",
          "AC-PR-A",
          "Station Timing Team 2026",
          "final_year_capstone",
          "2027-04-26",
          16,
          "existing_process",
          false,
          "university_course",
        ],
      ].map(
        ([
          id,
          track,
          workspace,
          level,
          defence,
          weeks,
          output,
          first,
          kind,
        ]) => ({
          request_id: `IGA-2026-${id}`,
          service_track: track,
          workspace,
          academic_level: level,
          defence_date: defence,
          duration_weeks: weeks,
          output,
          research_first: first,
          team_kind: kind,
        })
      )
    )
    expect(
      await rowsOf(
        `SELECT person.name, array_agg(r.role::text ORDER BY r.role) AS roles
         FROM person_project_roles r
         JOIN people person ON person.id = r.person_id
         JOIN projects p ON p.id = r.project_id
         WHERE p.request_id = 'IGA-2026-001'
         GROUP BY person.name ORDER BY person.name`
      )
    ).toEqual([
      { name: "Abena Darkoa", roles: ["CA"] },
      { name: "Dr. K. Mensah-Bonsu", roles: ["SUP"] },
      { name: "Esi Mansah", roles: ["DE"] },
      { name: "Kwaku Boateng", roles: ["PL"] },
    ])
    expect(
      await rowsOf(
        `SELECT p.request_id, i.kind, i.name, i.title
         FROM project_invitations i JOIN projects p ON p.id = i.project_id
         WHERE i.status = 'pending' ORDER BY p.request_id, i.kind`
      )
    ).toMatchObject([
      { request_id: "IGA-2026-001", kind: "student", name: "Yaw Frimpong" },
      {
        request_id: "IGA-2026-002",
        kind: "supervisor",
        name: "Dr. Efua Quaye",
      },
      {
        request_id: "IGA-2026-003",
        kind: "supervisor",
        name: "Ing. Kwabena Ofori",
      },
      {
        request_id: "IGA-2026-003",
        kind: "mentor",
        name: "Prof. Akua Sarpong",
      },
      {
        request_id: "IGA-2026-004",
        kind: "supervisor",
        name: "Ing. Adwoa Badu",
      },
      {
        request_id: "IGA-2026-005",
        kind: "supervisor",
        name: "Dr. Nana Adjei",
      },
    ])
    expect(
      await rowsOf(
        `SELECT c.status, c.start_date::text, array_agg(d.target_date::text ORDER BY d.phase) AS dates
         FROM project_calendars c JOIN project_calendar_dates d ON d.calendar_id = c.id
         JOIN projects p ON p.id = c.project_id
         GROUP BY c.id, p.request_id ORDER BY p.request_id`
      )
    ).toEqual([
      {
        status: "proposed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-15",
          "2027-01-29",
          "2027-02-11",
          "2027-02-24",
          "2027-03-08",
          "2027-03-26",
          "2027-04-15",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      ...["012", "013"].map(() => ({
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-20",
          "2027-02-05",
          "2027-02-19",
          "2027-03-09",
          "2027-03-25",
          "2027-04-09",
          "2027-05-04",
          "2027-05-28",
        ],
      })),
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-25",
          "2027-02-12",
          "2027-03-05",
          "2027-03-26",
          "2027-04-27",
          "2027-05-28",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-22",
          "2027-02-10",
          "2027-03-01",
          "2027-03-29",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2026-09-14",
        dates: [
          "2026-09-28",
          "2026-10-12",
          "2026-10-26",
          "2026-11-09",
          "2026-11-23",
          "2026-12-14",
          "2027-01-04",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-25",
          "2027-02-12",
          "2027-03-05",
          "2027-03-26",
          "2027-04-27",
          "2027-05-28",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-20",
          "2027-02-05",
          "2027-02-19",
          "2027-03-09",
          "2027-03-25",
          "2027-04-09",
          "2027-05-04",
          "2027-05-28",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-18",
          "2027-02-01",
          "2027-02-15",
          "2027-03-01",
          "2027-03-15",
          "2027-04-05",
          "2027-04-26",
        ],
      },
      {
        status: "agreed",
        start_date: "2027-01-04",
        dates: [
          "2027-01-22",
          "2027-02-10",
          "2027-03-01",
          "2027-03-29",
          "2027-04-26",
        ],
      },
    ])
    expect(await rowsOf("SELECT name, period, value FROM counters")).toEqual([
      { name: "project", period: "26", value: 900 },
    ])
  })

  it("brings a database seeded before the project forms up to date, and keeps a higher count", async () => {
    await firstSeed()
    // With 007 in review, and 008 changed, its calendar and team are never made again.
    await database.pool.query(
      "TRUNCATE phase_reminders, phase_submissions, phase_signatures, phase_versions, phase_version_records, phase_marks, phase_change_requests, project_details, project_calendars, project_calendar_dates, project_invitations"
    )
    await database.pool.query(
      "DELETE FROM person_project_roles WHERE role IN ('SUP', 'CA')"
    )
    await database.pool.query("UPDATE counters SET value = 950")
    await seed(testDatabaseUrl())

    // The linked project is no sample of its own, so its form is not made again.
    expect(await rowsOf("SELECT project_id FROM project_details")).toHaveLength(
      19
    )
    expect(
      await rowsOf("SELECT status FROM project_calendars ORDER BY status")
    ).toEqual([
      { status: "proposed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
      { status: "agreed" },
    ])
    expect(
      await rowsOf(
        "SELECT role FROM person_project_roles WHERE role IN ('SUP', 'CA') ORDER BY role"
      )
    ).toEqual([
      { role: "CA" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
      { role: "SUP" },
    ])
    expect(await rowsOf("SELECT value FROM counters")).toEqual([{ value: 950 }])
  })

  it.each([
    // A Monday, a Friday and a Sunday.
    "2027-01-04T08:00:00Z",
    "2027-01-08T23:00:00Z",
    "2027-01-10T00:30:00Z",
  ])("counts working days back from %s, to a weekday", (today) => {
    const now = new Date(today)

    for (const days of [1, 3, 6]) {
      const asked = workingDaysBefore(days, now)

      expect(workingDaysWaited(asked, now)).toBe(days)
      expect([0, 6]).not.toContain(asked.getUTCDay())
    }
  })

  it("leaves these unread: the workspaces joined, the requests, the invitations, the calendars, the limits, the comments, the reviews and the change requests", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT person.name, n.title, n.read_at
         FROM notifications n JOIN people person ON person.id = n.person_id
         WHERE n.read_at IS NULL
         ORDER BY person.name, n.title`
      )
    ).toEqual([
      ...[
        "Budget cap is now GHS 4,200",
        "Budget cap is now GHS 4,200",
        "Cassava Grater with Interlocked Hopper is ready to start",
        "Cassava Peeler for Small Processors is ready to start",
        "Dr. K. Mensah-Bonsu mentioned you on P1.6, DS-014",
        "Maximum dry mass is now 65 kg",
        "Maximum dry mass is now 65 kg",
        "Minutes approved: AG-1 Technical Gate Review",
        "You were added to Cassava Processing Group 2026",
        "You were added to KNUST MechEng Capstone 2026",
      ].map((title) => ({ name: "Abena Darkoa", title, read_at: null })),
      ...[
        "Cassava Peeler for the Association Workshop is ready to start",
        "New comment on P1.2, 9. Storage / Idle",
      ].map((title) => ({ name: "Adwoa Nyarko", title, read_at: null })),
      {
        name: "Akua Mensimah",
        title: "Cassava Line with Timed Stations is ready to start",
        read_at: null,
      },
      {
        name: "Ama Osei",
        title: "Cassava Flash-Drying Kinetics is ready to start",
        read_at: null,
      },
      ...[
        "Bench-Top Meat Slicer",
        "Solar-Biomass Flash Dryer",
        "Workshop Layout Improvement",
      ].map((project) => ({
        name: "Ama Owusu",
        title: `Confirm a supervisor for ${project}`,
        read_at: null,
      })),
      ...[
        "Kojo Antwi proposed the calendar of Cassava Slicer for Cooperatives",
        "Minutes wait for your approval: AG-1 Review of the Slicer Specification",
        "P1 of Cassava Slicer for Cooperatives waits for your review",
      ].map((title) => ({ name: "Dr. Akosua Tetteh", title, read_at: null })),
      ...[
        "Abena Darkoa proposed the calendar of Cassava Grater with Interlocked Hopper",
        "Akua Mensimah proposed the calendar of Cassava Line with Timed Stations",
        "Ama Osei proposed the calendar of Cassava Flash-Drying Kinetics",
        "Efua Ansah proposed the calendar of HQCF Cassava Flour Line",
        "Efua Darko proposed the calendar of Cassava Peeler with Twin Drums",
        "Esi Mansah proposed the calendar of Cassava Peeler for Small Processors",
        "Kwaku Boateng proposed the calendar of Automated Cassava Peeler & Grater Prototype",
        "Kwame Boateng proposed the calendar of Cassava Processing Line Optimization",
        "Kwesi Appiah proposed the calendar of Biogas Dryer for Cassava Peels",
        "Kwesi Appiah proposed the calendar of Cassava Peeler with Sealed Chute",
        "Kwesi Appiah proposed the calendar of Solar Cabinet Dryer for Cassava Chips",
        "Mawuli Tetteh proposed the calendar of Abrasive Drum Peeler (Food-Grade)",
        "Mawuli Tetteh proposed the calendar of Gari Processing Line",
        "Nana Yaa Serwaa asks to change P1 of Cassava Grater with Dust Cover",
        "Nana Yaa Serwaa proposed the calendar of Cassava Grater with Dust Cover",
        "New reply on P1.6, DS-014",
        "P1 of Cassava Grater with Interlocked Hopper waits for your review",
        "P2 used data that changed in P1",
        "P5 of Solar Cabinet Dryer for Cassava Chips waits for your review",
      ].map((title) => ({ name: "Dr. K. Mensah-Bonsu", title, read_at: null })),
      ...[
        "3 results can start a linked project",
        "HQCF Cassava Flour Line is ready to start",
        "P3 is approved. P4 is open",
        "P4 is approved. P5 is open",
        "Site power supply is now 120 kVA",
        "Site water supply is now 6 m³/hr",
      ].map((title) => ({ name: "Efua Ansah", title, read_at: null })),
      ...[
        "Budget cap is now GHS 4,800",
        "Cassava Peeler with Twin Drums is ready to start",
        "Maximum dry mass is now 65 kg",
        "P1 is approved. P2 is open",
      ].map((title) => ({ name: "Efua Darko", title, read_at: null })),
      ...[
        "Budget cap is now GHS 4,200",
        "Cassava Peeler for Small Processors is ready to start",
        "Maximum dry mass is now 65 kg",
        "New comment on P1.6, DS-014",
        "You were added to KNUST MechEng Capstone 2026",
      ].map((title) => ({ name: "Esi Mansah", title, read_at: null })),
      {
        name: "Ing. Kojo Antwi",
        title: "Adwoa Nyarko mentioned you on P1.2, 9. Storage / Idle",
        read_at: null,
      },
      ...[
        "Adwoa Nyarko proposed the calendar of Cassava Peeler for the Association Workshop",
        "New comment on P1.2, 9. Storage / Idle",
      ].map((title) => ({ name: "Ing. Yaa Boakye", title, read_at: null })),
      ...[
        "Budget cap is now GHS 4,200",
        "Cassava Grater with Interlocked Hopper is ready to start",
        "Maximum dry mass is now 65 kg",
        "Minutes approved: AG-1 Technical Gate Review",
        "Minutes are final: AG-1 Technical Gate Review",
        "You were added to Flour Line Team 2026",
      ].map((title) => ({ name: "Kofi Asante", title, read_at: null })),
      ...[
        "Budget cap is now GHS 4,200",
        "Cassava Slicer for Cooperatives is ready to start",
        "Dr. Akosua Tetteh is confirmed for Cassava Slicer for Cooperatives",
        "Maximum dry mass is now 65 kg",
        "Review minutes are now required before a phase is approved",
      ].map((title) => ({ name: "Kojo Antwi", title, read_at: null })),
      {
        name: "Kwame Boateng",
        title: "Cassava Processing Line Optimization is ready to start",
        read_at: null,
      },
      ...[
        "Biogas Dryer for Cassava Peels is ready to start",
        "Budget cap is now GHS 4,200",
        "Cassava Peeler with Sealed Chute is ready to start",
        "Maximum dry mass is now 65 kg",
        "P5 is approved for the thesis only. P8 is open",
        "Prototype budget cap is now GHS 4,500",
        "Solar Cabinet Dryer for Cassava Chips is ready to start",
      ].map((title) => ({ name: "Kwesi Appiah", title, read_at: null })),
      ...[
        "3 results can start a linked project",
        "Abrasive Drum Peeler (Food-Grade) is ready to start",
        "Dr. K. Mensah-Bonsu accepted your invitation to Abrasive Drum Peeler (Food-Grade)",
        "Gari Processing Line is ready to start",
        "HQCF Cassava Flour Line is ready to start",
        "P3 is approved. P4 is open",
        "P3 is approved. P4 is open",
        "P4 is approved again",
        "P4 is approved. P5 is open",
        "P4 is approved. P5 is open",
        "P4 is open for a change",
        "Site power supply is now 120 kVA",
        "Site power supply is now 120 kVA",
        "Site water supply is now 6 m³/hr",
        "Site water supply is now 6 m³/hr",
        "You were added to Flour Line Machines 2026",
      ].map((title) => ({ name: "Mawuli Tetteh", title, read_at: null })),
      ...[
        "Budget cap is now GHS 4,200",
        "Cassava Grater with Dust Cover is ready to start",
        "Maximum dry mass is now 65 kg",
        "P1 is approved again",
        "P1 is approved. P2 is open",
        "P1 is open for a change",
        "P2 is approved. P3 is open",
        "P2 used data that changed in P1",
      ].map((title) => ({ name: "Nana Yaa Serwaa", title, read_at: null })),
      ...[
        "Cassava Flour Line, 1,000 kg/hr",
        "Cassava Slicer for Cooperatives",
        "Workshop Layout Improvement",
      ].map((project) => ({
        name: "Prof. Akua Sarpong",
        title: `Confirm a supervisor for ${project}`,
        read_at: null,
      })),
      {
        name: "Prof. Akua Sarpong",
        title: "Kofi Asante invites you to Solar-Biomass Flash Dryer",
        read_at: null,
      },
      {
        name: "Yaw Frimpong",
        title:
          "Kwaku Boateng invites you to Automated Cassava Peeler & Grater Prototype",
        read_at: null,
      },
    ])
  })

  it("opens the first phase of IGA-2026-006, with eight screens filled in and a comment on DS-014", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT p.request_id, f.workbook, f.state FROM project_phases f JOIN projects p ON p.id = f.project_id ORDER BY p.request_id, f.workbook`
      )
    ).toEqual([
      { request_id: "IGA-2026-006", workbook: "02A", state: "open" },
      { request_id: "IGA-2026-007", workbook: "02A", state: "in_review" },
      { request_id: "IGA-2026-008", workbook: "02A", state: "approved" },
      { request_id: "IGA-2026-008", workbook: "02B", state: "approved" },
      { request_id: "IGA-2026-008", workbook: "02C", state: "open" },
      { request_id: "IGA-2026-009", workbook: "02A", state: "in_review" },
      { request_id: "IGA-2026-010", workbook: "02A", state: "approved" },
      { request_id: "IGA-2026-010", workbook: "02B", state: "open" },
      { request_id: "IGA-2026-011", workbook: "02A", state: "open" },
      ...["04A", "04B", "04C", "04D"].map((workbook) => ({
        request_id: "IGA-2026-012",
        workbook,
        state: "approved",
      })),
      { request_id: "IGA-2026-012", workbook: "04E", state: "in_review" },
      ...["04A", "04B", "04C", "04D", "04E"].map((workbook) => ({
        request_id: "IGA-2026-013",
        workbook,
        state: "approved",
      })),
      { request_id: "IGA-2026-013", workbook: "04H", state: "open" },
      { request_id: "IGA-2026-014", workbook: "03C", state: "approved" },
      { request_id: "IGA-2026-014", workbook: "03D", state: "approved" },
      { request_id: "IGA-2026-014", workbook: "03E", state: "open" },
      { request_id: "IGA-2026-015", workbook: "03A", state: "open" },
      ...["02A", "02B", "02C", "02D", "02E"].map((workbook) => ({
        request_id: "IGA-2026-016",
        workbook,
        state: "approved",
      })),
      { request_id: "IGA-2026-016", workbook: "02F", state: "open" },
      { request_id: "IGA-2026-017", workbook: "03C", state: "approved" },
      { request_id: "IGA-2026-017", workbook: "03D", state: "approved" },
      { request_id: "IGA-2026-017", workbook: "03E", state: "open" },
      { request_id: "IGA-2026-018", workbook: "04A", state: "open" },
      { request_id: "IGA-2026-019", workbook: "02A", state: "open" },
      { request_id: "IGA-2026-020", workbook: "03A", state: "approved" },
      { request_id: "IGA-2026-020", workbook: "03B", state: "open" },
    ])
    // The second one opened only the thesis, and the first waits.
    expect(
      await rowsOf(
        `SELECT p.request_id, s.decision, s.result, s.thesis_only_reason
         FROM phase_submissions s JOIN projects p ON p.id = s.project_id
         WHERE s.workbook = '04E' ORDER BY p.request_id`
      )
    ).toEqual([
      {
        request_id: "IGA-2026-012",
        decision: null,
        result: null,
        thesis_only_reason: null,
      },
      {
        request_id: "IGA-2026-013",
        decision: "approved",
        result: "not_feasible",
        thesis_only_reason: "The numbers are clear. Write it up.",
      },
    ])
    expect(
      await rowsOf(
        `SELECT person.name, array_agg(r.role::text ORDER BY r.role) AS roles
         FROM person_project_roles r
         JOIN people person ON person.id = r.person_id
         JOIN projects p ON p.id = r.project_id
         WHERE p.request_id = 'IGA-2026-006'
         GROUP BY person.name ORDER BY person.name`
      )
    ).toEqual([
      { name: "Abena Darkoa", roles: ["AN"] },
      { name: "Dr. K. Mensah-Bonsu", roles: ["SUP"] },
      { name: "Esi Mansah", roles: ["PL", "DE"] },
    ])

    // The same for every team: the sheet's requirements, and its 18 specifications
    // as 21 of one number each.
    const counts = (toolId: string, table: string) =>
      rowsOf(
        `SELECT DISTINCT
           (SELECT count(*)::int FROM jsonb_array_elements(r.payload->'${table}')) AS rows,
           (SELECT count(*)::int FROM jsonb_array_elements(r.payload->'${table}') e WHERE e->>'priority' = 'F') AS fixed,
           (SELECT count(*)::int FROM jsonb_array_elements(r.payload->'${table}') e WHERE e->>'priority' = 'S') AS strong,
           (SELECT count(*)::int FROM jsonb_array_elements(r.payload->'${table}') e WHERE e->>'priority' = 'W') AS wish
         FROM tool_records r WHERE r.tool_id = '${toolId}' ORDER BY 1`
      )

    expect(await counts("02A-P1.3", "requirements")).toEqual([
      { rows: 12, fixed: 5, strong: 6, wish: 1 },
    ])
    expect(await counts("02A-P1.4", "requirements")).toEqual([
      { rows: 12, fixed: 7, strong: 5, wish: 0 },
    ])
    expect(await counts("02A-P1.5", "requirements")).toEqual([
      { rows: 8, fixed: 5, strong: 2, wish: 1 },
    ])
    expect(await counts("02A-P1.6", "specifications")).toEqual([
      { rows: 21, fixed: 11, strong: 9, wish: 1 },
      // IGA-2026-016, whose prototype is tested against two more.
      { rows: 23, fixed: 12, strong: 10, wish: 1 },
    ])
    // Each number and its comparison on its own, as the issue lists them.
    expect(
      await rowsOf(
        `SELECT e->>'id' AS id, e->>'parameter' AS parameter, e->>'comparison' AS comparison,
           e->'target' AS target, e->'upTo' AS up_to, e->>'targetText' AS words
         FROM tool_records r JOIN projects p ON p.id = r.project_id,
           jsonb_array_elements(r.payload->'specifications') e
         WHERE r.tool_id = '02A-P1.6' AND p.request_id = 'IGA-2026-006'
           AND e->>'id' IN ('DS-004', 'DS-005', 'DS-006', 'DS-009', 'DS-011', 'DS-014', 'DS-016', 'DS-019', 'DS-020', 'DS-021')
         ORDER BY e->>'id'`
      )
    ).toMatchObject([
      { id: "DS-004", comparison: "Between", target: 40, up_to: 120 },
      { id: "DS-005", comparison: "Between", target: 4.5, up_to: 6.5 },
      { id: "DS-006", comparison: "Exactly", target: 1350, up_to: null },
      { id: "DS-009", comparison: "Is", target: null, words: "AISI 304" },
      { id: "DS-011", comparison: "Is", target: null, words: "IP55" },
      { id: "DS-014", parameter: "Maximum machine length", target: 1200 },
      { id: "DS-016", parameter: "Maximum motor draw", target: 1.5 },
      { id: "DS-019", parameter: "Maximum machine width", target: 800 },
      { id: "DS-020", parameter: "Maximum machine height", target: 1200 },
      {
        id: "DS-021",
        parameter: "Electrical supply voltage",
        comparison: "Between",
        target: 220,
        up_to: 240,
      },
    ])
    expect(
      await rowsOf(
        "SELECT state, payload->>'primaryObjectiveStatus' AS status, payload->'contextDiagram' IS NOT NULL AS drawn FROM tool_records WHERE tool_id = '02A-P1.1' ORDER BY state"
      )
    ).toEqual([
      { state: "draft", status: "Verified", drawn: true },
      { state: "draft", status: "Verified", drawn: true },
      { state: "submitted", status: "Verified", drawn: true },
      { state: "submitted", status: "Verified", drawn: true },
      { state: "locked", status: "Verified", drawn: true },
      { state: "locked", status: "Verified", drawn: true },
      { state: "locked", status: "Verified", drawn: true },
    ])
    // The two files of each drawing are kept with the app, and open.

    for (const { id, key } of await rowsOf(
      "SELECT id, key FROM files WHERE storage = 'seed'"
    )) {
      expect(
        (await seedFiles.read(key)).length,
        `${id} ${key}`
      ).toBeGreaterThan(1000)
    }

    // The screenshot of a sample feedback belongs to none.
    expect(
      await rowsOf("SELECT 1 FROM files WHERE project_id IS NOT NULL")
    ).toHaveLength(78)
    expect(
      await rowsOf(
        `SELECT person.name, c.parent_id IS NULL AS starts, c.row_key AS row,
           c.mentions->0->>'name' AS mentions
         FROM record_comments c JOIN people person ON person.id = c.author_id
         ORDER BY c.created_at`
      )
    ).toEqual([
      {
        name: "Dr. K. Mensah-Bonsu",
        starts: true,
        row: "DS-014",
        mentions: "Abena Darkoa",
      },
      { name: "Abena Darkoa", starts: false, row: "DS-014", mentions: null },
      {
        name: "Ing. Kojo Antwi",
        starts: true,
        row: "9. Storage / Idle",
        mentions: null,
      },
      {
        name: "Adwoa Nyarko",
        starts: false,
        row: "9. Storage / Idle",
        mentions: "Ing. Kojo Antwi",
      },
    ])
  })

  it("has the first phase of IGA-2026-015 filled in and ready to be signed, by Kwame alone", async () => {
    await firstSeed()
    await seed(testDatabaseUrl())

    const [{ id: projectId }] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-015'"
    )

    const [{ id: actor }] = await rowsOf(
      "SELECT id FROM people WHERE email = 'line.lead@university.example'"
    )

    const phase = await readPhase({
      ctx: { database, actor },
      input: { projectId, workbook: "03A" },
    })

    expect(phase).toMatchObject({ state: "open", isComplete: true })
    expect(phase.checks).toMatchObject([
      {
        id: "CHK-01",
        found: "4 of 4 boundaries, 5 of 5 interviewed, 5 of 5 SIPOC stages",
      },
      { id: "CHK-02", found: "5 observations, 5 issues" },
      {
        id: "CHK-03",
        found: "12 steps, PCE 29.1%",
        note: "PCE is below the target of 35%. Improve it in P2.",
      },
      { id: "CHK-04", found: "3 of 3 closed" },
    ])
    expect(phase.checks.filter(({ problem }) => problem)).toEqual([])
    expect(phase.signOffs.filter(({ date }) => date)).toEqual([])
    expect(
      await rowsOf(
        `SELECT array_agg(role::text ORDER BY role) AS roles FROM person_project_roles WHERE project_id = '${projectId}' AND person_id = '${actor}'`
      )
    ).toEqual([{ roles: ["PL", "DE", "AN"] }])
    expect(
      await rowsOf(
        `SELECT item, is_checked FROM phase_releases WHERE project_id = '${projectId}' ORDER BY item`
      )
    ).toEqual([
      { item: "REL-01", is_checked: true },
      { item: "REL-02", is_checked: true },
      { item: "REL-03", is_checked: true },
      { item: "REL-04", is_checked: true },
    ])
    expect(
      await rowsOf(
        `SELECT e->>'id' AS id, e->>'routeTo' AS route FROM tool_records r, jsonb_array_elements(r.payload->'issues') e
         WHERE r.project_id = '${projectId}' AND e->>'routeTo' LIKE 'P6%' ORDER BY 1`
      )
    ).toEqual([
      { id: "ISS-02", route: "P6 Layout & Sim" },
      { id: "ISS-03", route: "P6 Layout & Sim" },
      { id: "ISS-05", route: "P6 Layout & Sim" },
    ])
  })

  it("has IGA-2026-016 with one failed test explained, and nobody signed", async () => {
    await firstSeed()

    const [{ id: projectId }] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-016'"
    )

    const [{ id: actor }] = await rowsOf(
      "SELECT id FROM people WHERE email = 'research.lead@university.example'"
    )

    const view = await readPhase({
      ctx: { database, actor },
      input: { projectId, workbook: "02F" },
      now: new Date("2026-12-14T09:00:00Z"),
    })

    expect(view.targetDate).toBe("2026-12-14")
    expect(view.checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["G-6.1", undefined],
      ["G-6.2", undefined],
      ["G-6.3", undefined],
      ["G-6.4", undefined],
      ["G-6.5", undefined],
      ["G-6.6", undefined],
      ["G-6.7", undefined],
      ["G-6.8", "Not passed: TST-06."],
      ["G-6.9", "Not closed: ECO-P6-01."],
      ["G-6.10", undefined],
    ])
    expect(view.failedTests).toMatchObject([
      {
        id: "TST-06",
        needed: "At most 0 drops/min",
        found: "4 drops/min",
        why: "The chute lip has no seal.",
        next: "Add a food-grade gasket and repeat the 20-hour wash.",
      },
    ])
    expect(view.releases).toHaveLength(5)
    expect(view.releases.every(({ isChecked }) => isChecked)).toBe(true)
    expect(view.isComplete).toBe(true)
    expect(view.thesisPass).toMatchObject({ mayAsk: true, isReady: false })
    expect(
      view.signOffs.slice(0, 3).map(({ names, date }) => [names, date])
    ).toEqual(Array.from({ length: 3 }, () => [["Kwesi Appiah"], undefined]))
  })

  it("has IGA-2026-020 with all four screens of 03B filled in, all five release rows checked, and nobody signed", async () => {
    await firstSeed()

    const [{ id: projectId }] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-020'"
    )

    expect(
      await rowsOf(
        `SELECT tool_id, state, payload->'stations'->4->>'id' AS station, payload->'trials'->4->>'id' AS timed, payload->'limitations'->2->>'id' AS limitation, payload->'findings'->3->>'id' AS finding, payload->'actions'->3->>'id' AS action, (payload->'evidenceCanvas'->>'image' IS NOT NULL) AS has_canvas FROM tool_records WHERE project_id = '${projectId}' AND state != 'void' ORDER BY tool_id`
      )
    ).toEqual([
      {
        tool_id: "03B-P2.1",
        state: "draft",
        station: "WS-05",
        timed: null,
        limitation: null,
        finding: null,
        action: null,
        has_canvas: false,
      },
      {
        tool_id: "03B-P2.2",
        state: "draft",
        station: null,
        timed: "WS-05",
        limitation: "LIM-03",
        finding: null,
        action: null,
        has_canvas: false,
      },
      {
        tool_id: "03B-P2.3",
        state: "draft",
        station: null,
        timed: null,
        limitation: null,
        finding: "TOC-04",
        action: null,
        has_canvas: true,
      },
      {
        tool_id: "03B-P2.4",
        state: "draft",
        station: null,
        timed: null,
        limitation: null,
        finding: null,
        action: "ACT-04",
        has_canvas: false,
      },
    ])
    expect(
      await rowsOf(
        `SELECT item, is_checked FROM phase_releases WHERE project_id = '${projectId}' ORDER BY item`
      )
    ).toEqual(
      ["REL-01", "REL-02", "REL-03", "REL-04", "REL-05"].map((item) => ({
        item,
        is_checked: true,
      }))
    )
    expect(
      await rowsOf(
        `SELECT 1 FROM phase_signatures WHERE project_id = '${projectId}'`
      )
    ).toEqual([])
    // The next project gets a number of its own.
    expect(
      await rowsOf("SELECT value FROM counters WHERE name = 'project'")
    ).toEqual([{ value: 900 }])
  })

  it("has an association's team with its supervisor and a mentor who accepted, and nobody signed", async () => {
    await firstSeed()

    expect(
      await rowsOf(
        `SELECT person.name, array_agg(r.role::text ORDER BY r.role) AS roles
         FROM person_project_roles r
         JOIN people person ON person.id = r.person_id
         JOIN projects p ON p.id = r.project_id
         WHERE p.request_id = 'IGA-2026-011'
         GROUP BY person.name ORDER BY person.name`
      )
    ).toEqual([
      { name: "Adwoa Nyarko", roles: ["PL", "DE", "AN"] },
      { name: "Ing. Kojo Antwi", roles: ["Mentor"] },
      { name: "Ing. Yaa Boakye", roles: ["SUP"] },
    ])
    // The answers of IGA-2026-006, but for each project's own drawing.
    expect(
      await rowsOf(
        `SELECT a.tool_id FROM tool_records a
         JOIN projects p ON p.id = a.project_id AND p.request_id = 'IGA-2026-011'
         JOIN projects q ON q.request_id = 'IGA-2026-006'
         JOIN tool_records b ON b.project_id = q.id AND b.tool_id = a.tool_id
         WHERE a.payload - 'contextDiagram' = b.payload - 'contextDiagram'`
      )
    ).toHaveLength(8)
    expect(
      await rowsOf(
        `SELECT 1 FROM phase_signatures s JOIN projects p ON p.id = s.project_id
         WHERE p.request_id = 'IGA-2026-011'`
      )
    ).toEqual([])
  })

  it("puts no sample comment on a row somebody removed", async () => {
    await firstSeed()
    await database.pool.query("TRUNCATE record_comments, settled_mentions")
    await database.pool.query(
      `UPDATE tool_records SET payload = payload - 'specifications' WHERE tool_id = '02A-P1.6'`
    )
    await seed(testDatabaseUrl())

    expect(
      await rowsOf("SELECT DISTINCT row_key FROM record_comments")
    ).toEqual([{ row_key: "9. Storage / Idle" }])
  })

  it("has IGA-2026-006 ready to sign, and IGA-2026-007 waiting for 2 working days", async () => {
    await firstSeed()

    const [ready, waits] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(inArray(projects.requestId, ["IGA-2026-006", "IGA-2026-007"]))
      .orderBy(asc(projects.requestId))

    const actorOf = async (email: string) =>
      (await rowsOf(`SELECT id FROM people WHERE email = '${email}'`))[0].id

    const supervisor = {
      database,
      actor: await actorOf("supervisor.cl3@university.example"),
    }

    const phaseOf = (projectId: string) =>
      readPhase({ ctx: supervisor, input: { projectId, workbook: "02A" } })

    const open = await phaseOf(ready!.id)

    expect(open).toMatchObject({ state: "open", isComplete: true })
    expect(open.signOffs.map(({ decision }) => decision)).toEqual([
      "Pending",
      "Pending",
      "Pending",
      "Pending",
    ])

    const submitted = await phaseOf(waits!.id)

    expect(submitted).toMatchObject({
      state: "in_review",
      may: { decide: true },
    })
    expect(
      submitted.signOffs.map(({ names, decision }) => [names, decision])
    ).toEqual([
      [["Abena Darkoa"], "Approved"],
      [["Abena Darkoa"], "Approved"],
      [["Kofi Asante"], "Approved"],
      [["Dr. K. Mensah-Bonsu"], "Pending"],
    ])
    expect(submitted.checks).toEqual(open.checks)
    expect(submitted.checks.every(({ problem }) => !problem)).toBe(true)

    expect((await listReviews({ ctx: supervisor })).waiting).toMatchObject([
      { project: { code: "IGA-2026-007" }, waited: "2 working days" },
      {
        project: { code: "IGA-2026-012" },
        waited: "1 working day",
        result: "Not enough evidence",
      },
    ])
  })

  it("leaves a second submission of P5 of IGA-2026-013 for someone to decide", async () => {
    await firstSeed()

    const [{ id: projectId }] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-013'"
    )

    const as = async (email: string) => {
      const [{ id: actor }] = await rowsOf(
        `SELECT id FROM people WHERE email = '${email}'`
      )

      return { database, actor, transport: createFakeTransport() }
    }

    const student = await as("research.lead@university.example")
    const supervisor = await as("supervisor.cl3@university.example")
    const phase = { projectId, workbook: "04E" }

    await askForChange({
      ctx: student,
      input: {
        ...phase,
        reason: "The gas was measured again.",
        screens: ["04E-P5.4"],
        affectedIds: "",
      },
    })

    const [{ id: requestId }] = await rowsOf(
      `SELECT id FROM phase_change_requests WHERE project_id = '${projectId}'`
    )

    await approveChange({ ctx: supervisor, input: { projectId, requestId } })

    for (const { id } of gateOf("04E").releases) {
      await tickRelease({
        ctx: student,
        input: { ...phase, item: id, isChecked: true },
      })
    }

    for (const role of ["PL", "DE", "AN"] as const) {
      const { version } = await readPhase({ ctx: student, input: phase })

      await signPhase({
        ctx: student,
        input: { ...phase, role, version, comment: "" },
      })
    }

    await submitPhase({ ctx: student, input: phase })

    const { waitingId } = await readPhase({ ctx: supervisor, input: phase })

    expect(waitingId).toBeDefined()
    await seed(testDatabaseUrl())
    expect(await readPhase({ ctx: supervisor, input: phase })).toMatchObject({
      state: "in_review",
      waitingId,
    })
  })

  it("has IGA-2026-009 first on Teams, waiting for 6 working days", async () => {
    await firstSeed()

    const teamsOf = async (email: string) => {
      const [{ id }] = await rowsOf(
        `SELECT id FROM people WHERE email = '${email}'`
      )

      return listTeams({
        ctx: { database, actor: id },
        input: { search: "" },
      })
    }

    const seen = await teamsOf("department.contact@university.example")

    expect(
      seen.map(({ project, waiting, status }) => [
        project.code,
        waiting,
        status.kind,
      ])
    ).toEqual([
      [
        "IGA-2026-009",
        { phase: 1, text: "6 working days", isLong: true },
        "in_place",
      ],
      [
        "IGA-2026-007",
        { phase: 1, text: "2 working days", isLong: false },
        "in_place",
      ],
      [
        "IGA-2026-012",
        { phase: 5, text: "1 working day", isLong: false },
        "in_place",
      ],
      ["IGA-2026-019", undefined, "in_place"],
      ["IGA-2026-013", undefined, "in_place"],
      ["IGA-2026-018", undefined, "in_place"],
      ["IGA-2026-008", undefined, "in_place"],
      ["IGA-2026-020", undefined, "in_place"],
      ["IGA-2026-006", undefined, "in_place"],
      ["IGA-2026-016", undefined, "in_place"],
      ["IGA-2026-010", undefined, "in_place"],
      ["IGA-2026-015", undefined, "in_place"],
      ["IGA-2026-017", undefined, "in_place"],
      ["IGA-2026-014", undefined, "in_place"],
    ])
    expect(seen[0]).toMatchObject({
      students: ["Kojo Antwi"],
      supervisor: { name: "Dr. Akosua Tetteh" },
    })
    expect(await teamsOf("ops@imhogen.example")).toHaveLength(15)
  })

  it("has the first phase of IGA-2026-008 approved as version 2, with another change waiting", async () => {
    await firstSeed()

    const [{ id: projectId } = { id: "" }] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-008"))

    const [student] = await rowsOf(
      "SELECT id FROM people WHERE email = 'test.lead@university.example'"
    )

    const ctx = { database, actor: student.id }

    const view = await readPhase({ ctx, input: { projectId, workbook: "02A" } })

    expect(view).toMatchObject({
      state: "approved",
      approvedVersion: 2,
      mayChange: { ask: false, withdraw: true, decide: false },
      changes: [
        {
          reason: "The workshop can only bend sheets up to 1,000 mm.",
          screens: [{ toolId: "02A-P1.6" }],
          affectedIds: "DS-014",
          decided: undefined,
        },
        {
          reason: "The mill in Techiman needs 180 kg/hr, not 150 kg/hr.",
          affectedIds: "DS-014",
          decided: { as: "approved" },
          result: { kind: "approved", version: 2 },
        },
      ],
    })
    expect(workingDaysWaited(view.changes[0]!.askedAt, new Date())).toBe(1)

    const objective = (rate: string) =>
      `Design a safe, hygienic integrated cassava peeler & grater delivering >=${rate} kg/hr throughput with <=10% peel loss and <=78 dBA noise.`

    expect(
      await rowsOf(
        `SELECT v.number, r.payload->>'primaryObjective' AS objective
         FROM phase_versions v JOIN phase_version_records r ON r.version_id = v.id
         WHERE r.tool_id = '02A-P1.1'`
      )
    ).toEqual([{ number: 1, objective: objective("150") }])
    expect(
      await rowsOf(
        `SELECT payload->>'primaryObjective' AS objective
         FROM tool_records WHERE tool_id = '02A-P1.1' AND project_id = '${projectId}'`
      )
    ).toEqual([{ objective: objective("180") }])
    // Everything else is the same in both, the diagram too.
    expect(
      await rowsOf(
        `SELECT k.tool_id, k.payload - 'primaryObjective' = r.payload - 'primaryObjective' AS same
         FROM phase_version_records k JOIN tool_records r ON r.id = k.record_id
         WHERE r.project_id = '${projectId}'
         ORDER BY k.tool_id`
      )
    ).toEqual(
      [
        "02A-P1.1",
        "02A-P1.2",
        "02A-P1.3",
        "02A-P1.4",
        "02A-P1.5",
        "02A-P1.6",
        "02A-P2.1",
        "02A-P2.2",
      ].map((id) => ({
        tool_id: id,
        same: true,
      }))
    )

    // The test accounts document says what the page of version 1 holds.
    const kept = await readVersion({
      ctx,
      input: { projectId, workbook: "02A", version: "1" },
    })

    const words = ["no", "one", "two", "three", "four", "five", "six", "seven"]
    const inWords = (list: unknown[]) => [...words, "eight"][list.length]

    expect(
      previews.find(({ screen }) =>
        screen.startsWith("An earlier version of a phase")
      )?.expect
    ).toContain(
      `${inWords(kept.screens)} screens, ${inWords(kept.checks)} checks and ${inWords(kept.signOffs)} signatures`
    )
    // The transformation process was approved before that, and keeps the objective of then.
    expect(
      await rowsOf(
        `SELECT payload->>'primaryObjective' AS objective FROM tool_records WHERE tool_id = '02B-P3a' AND project_id = '${projectId}'`
      )
    ).toEqual([{ objective: objective("150") }])

    const next = await readPhase({ ctx, input: { projectId, workbook: "02B" } })

    expect(next.state).toBe("approved")
    expect(next.marks).toMatchObject({
      open: [
        {
          status: "to_check",
          changedIn: { phase: { number: 1 }, version: 2 },
          changes: [
            {
              label: "Primary Objective",
              values: { was: objective("150"), now: objective("180") },
            },
          ],
          usedIn: [{ toolId: "02B-P3a" }],
        },
      ],
      closed: [],
    })
    expect(await rowsOf("SELECT workbook FROM phase_marks")).toEqual([
      { workbook: "02B" },
    ])
  })

  it("has the second phase of IGA-2026-010 filled in from the sheet, with one risk still open and nobody signed", async () => {
    await firstSeed()

    const [project] = await rowsOf(
      `SELECT p.id, person.id AS leader, array_agg(r.role::text ORDER BY r.role) AS roles
       FROM projects p
       JOIN person_project_roles r ON r.project_id = p.id
       JOIN people person ON person.id = r.person_id
       WHERE p.request_id = 'IGA-2026-010' AND person.name = 'Efua Darko'
       GROUP BY p.id, person.id`
    )

    expect(project.roles).toEqual(["PL", "DE", "AN", "CA"])
    expect(
      await rowsOf(
        `SELECT "limit", value::float FROM project_limits WHERE project_id = '${project.id}' ORDER BY value`
      )
    ).toEqual([
      { limit: "max_dry_mass", value: 65 },
      { limit: "budget_cap", value: 4800 },
    ])

    const view = await readPhase({
      ctx: { database, actor: project.leader },
      input: { projectId: project.id, workbook: "02B" },
    })

    expect(view).toMatchObject({
      state: "open",
      isComplete: false,
      screens: [
        { toolId: "02B-P3a", state: "draft", wrong: 0 },
        { toolId: "02B-P3b", state: "draft", wrong: 0 },
        { toolId: "02B-P4.1", state: "draft", wrong: 0 },
        { toolId: "02B-P4.2", state: "draft", wrong: 0 },
        { toolId: "02B-P4.3", state: "draft", wrong: 0 },
        { toolId: "02B-P4.4-4.5", state: "draft", wrong: 0 },
      ],
    })
    expect(view.checks.map(({ id, problem }) => [id, problem])).toEqual([
      ["G-2.1", undefined],
      ["G-2.2", undefined],
      ["G-2.3", undefined],
      ["G-2.4", undefined],
      ["G-2.5", undefined],
      ["G-2.6", undefined],
      ["G-2.7", "Still open: RSK-C4."],
    ])
    expect(view.releases.map(({ isChecked }) => isChecked)).toEqual([
      true,
      true,
      true,
      true,
    ])
    expect(view.signOffs.every(({ date }) => !date)).toBe(true)
  })

  it("has every check of the approved second phase of IGA-2026-008 passed, and C1 as its winner", async () => {
    await firstSeed()

    const [project] = await rowsOf(
      `SELECT p.id, person.id AS leader
       FROM projects p
       JOIN person_project_roles r ON r.project_id = p.id AND r.role = 'PL'
       JOIN people person ON person.id = r.person_id
       WHERE p.request_id = 'IGA-2026-008'`
    )

    const view = await readPhase({
      ctx: { database, actor: project.leader },
      input: { projectId: project.id, workbook: "02B" },
    })

    expect(view.state).toBe("approved")
    expect(view.checks).toHaveLength(7)
    expect(view.checks.filter(({ problem }) => problem)).toEqual([])
    // C2, at GHS 4,300, is over this project's cap.
    expect(view.checks.find(({ id }) => id === "G-2.4")?.found).toBe(
      "3 concepts, 1 viable"
    )
    expect(await approvedWinner(database, project.id)).toMatchObject({
      id: "C1",
      cost: 3850,
    })
  })

  it("leaves the first phase of IGA-2026-010 alone once it was decided or sent again by hand", async () => {
    await firstSeed()

    const of010 = "(SELECT id FROM projects WHERE request_id = 'IGA-2026-010')"

    await database.pool.query(
      `INSERT INTO phase_submissions (project_id, workbook, submitted_by, submitted_at, check_results, limit_values)
       SELECT project_id, workbook, submitted_by, now(), check_results, limit_values
       FROM phase_submissions WHERE project_id = ${of010}`
    )
    await seed(testDatabaseUrl())

    expect(
      await rowsOf(
        `SELECT decision FROM phase_submissions WHERE project_id = ${of010} ORDER BY submitted_at`
      )
    ).toEqual([{ decision: "approved" }, { decision: null }])
  })

  it("has three machines of IGA-2026-014 waiting to be started by its leader", async () => {
    await firstSeed()

    const [line] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-014'"
    )

    const [leader] = await rowsOf(
      "SELECT id FROM people WHERE email = 'process.lead@university.example'"
    )

    const view = await readLinked({
      ctx: { database, actor: leader.id },
      input: { projectId: line.id },
    })

    expect(view).toMatchObject({ started: 0, whyNone: undefined })
    expect(
      view.rows.map(({ result, status, start }) => [result.id, status, start])
    ).toEqual(
      ["EQ-02", "EQ-05", "EQ-07"].map((id) => [
        id,
        "waiting",
        { refused: undefined },
      ])
    )
    expect(
      await rowsOf(
        `SELECT tool_id, state::text AS state
         FROM tool_records WHERE project_id = '${line.id}' AND tool_id LIKE '03C-%'
         ORDER BY tool_id`
      )
    ).toEqual([
      { tool_id: "03C-P3.1", state: "locked" },
      { tool_id: "03C-P3.2", state: "locked" },
      { tool_id: "03C-P3.3", state: "locked" },
      { tool_id: "03C-P3.4", state: "locked" },
    ])
  })

  it("has a project started from EQ-02 of IGA-2026-017, whose length changed since", async () => {
    await firstSeed()

    const [linked] = await rowsOf(
      "SELECT id, name FROM projects WHERE request_id = 'IGA-2026-019'"
    )

    const [{ id: leader }] = await rowsOf(
      "SELECT id FROM people WHERE email = 'process.analyst@university.example'"
    )

    expect(linked.name).toBe("Abrasive Drum Peeler (Food-Grade)")

    const origin = await readOrigin({
      ctx: { database, actor: leader },
      input: { projectId: linked.id },
    })

    expect(origin).toMatchObject({
      source: { title: "Gari Processing Line", code: "IGA-2026-017" },
      result: { id: "EQ-02" },
      version: 1,
      started: { by: "Mawuli Tetteh" },
      note: "P4 changed after this project started. It is now version 2.",
    })
    expect(origin!.facts.filter(({ now }) => now)).toEqual([
      { key: "length", label: "Length", value: "1800 mm", now: "1600 mm" },
    ])
    expect(
      await rowsOf(
        `SELECT id FROM tool_records WHERE project_id = '${linked.id}'`
      )
    ).toEqual([])

    const [gariLine] = await rowsOf(
      "SELECT id FROM projects WHERE request_id = 'IGA-2026-017'"
    )

    expect(
      await rowsOf(
        `SELECT r.tool_id, r.state::text AS state,
           r.payload->'unitOperations'->4->>'name' AS dryer,
           r.payload->'streams'->6->>'name' AS product
         FROM tool_records r
         WHERE r.project_id = '${gariLine.id}' AND r.tool_id LIKE '03C-%'
         ORDER BY r.tool_id`
      )
    ).toEqual([
      {
        tool_id: "03C-P3.1",
        state: "locked",
        dryer: "500-DRY: Gari Roaster",
        product: null,
      },
      {
        tool_id: "03C-P3.2",
        state: "locked",
        dryer: null,
        product: "Finished Dry Gari Product",
      },
      { tool_id: "03C-P3.3", state: "locked", dryer: null, product: null },
      { tool_id: "03C-P3.4", state: "locked", dryer: null, product: null },
    ])
  })

  it("goes on with IGA-2026-008 when a seed stopped halfway, and leaves a decided request alone", async () => {
    await firstSeed()
    await database.pool.query(
      "DELETE FROM phase_change_requests WHERE status = 'requested'"
    )
    await seed(testDatabaseUrl())

    const statuses = () =>
      rowsOf(
        `SELECT status FROM phase_change_requests
         WHERE project_id = (SELECT id FROM projects WHERE request_id = 'IGA-2026-008')
         ORDER BY requested_at`
      )

    expect(await statuses()).toEqual([
      { status: "applied" },
      { status: "requested" },
    ])
    await database.pool.query(
      `UPDATE phase_change_requests SET status = 'withdrawn', decided_by = requested_by, decided_at = now()
       WHERE status = 'requested'`
    )
    await seed(testDatabaseUrl())
    expect(await statuses()).toEqual([
      { status: "applied" },
      { status: "withdrawn" },
    ])
  })

  it("goes on with IGA-2026-008 when its second phase was sent back", async () => {
    await firstSeed()

    const of008 = "(SELECT id FROM projects WHERE request_id = 'IGA-2026-008')"

    // As when the seed stopped once the second phase was submitted, before the
    // change to the first.
    await database.pool.query(
      "TRUNCATE phase_marks, phase_change_requests, phase_version_records, phase_versions"
    )
    await database.pool.query(
      `UPDATE project_phases SET version = 1 WHERE workbook = '02A' AND project_id = ${of008}`
    )
    await database.pool.query(
      `DELETE FROM project_phases WHERE workbook = '02C' AND project_id = ${of008}`
    )
    await database.pool.query(
      `UPDATE project_phases SET state = 'in_review', approved_at = NULL WHERE workbook = '02B' AND project_id = ${of008}`
    )
    await database.pool.query(
      `UPDATE phase_submissions SET decision = NULL, decided_by = NULL, decided_at = NULL WHERE workbook = '02B' AND project_id = ${of008}`
    )
    await database.pool.query(
      `UPDATE tool_records SET state = 'submitted', approved_by = NULL, approved_at = NULL WHERE tool_id LIKE '02B-%' AND project_id = ${of008}`
    )

    const [submission] = await rowsOf(
      `SELECT id, project_id FROM phase_submissions WHERE workbook = '02B' AND project_id = ${of008}`
    )

    const [supervisor] = await rowsOf(
      "SELECT id FROM people WHERE email = 'supervisor.cl3@university.example'"
    )

    await sendBackPhase({
      ctx: { database, actor: supervisor.id, transport: createFakeTransport() },
      input: {
        projectId: submission.project_id,
        workbook: "02B",
        submissionId: submission.id,
        reason: "Say how the cover opens.",
      },
    })
    await seed(testDatabaseUrl())

    expect(
      await rowsOf(
        `SELECT state FROM project_phases WHERE workbook = '02B' AND project_id = ${of008}`
      )
    ).toEqual([{ state: "approved" }])
    // And on to the end, as a first seed does.
    expect(
      await rowsOf(
        `SELECT status FROM phase_change_requests
         WHERE project_id = ${of008} ORDER BY requested_at`
      )
    ).toEqual([{ status: "applied" }, { status: "requested" }])
  })

  it("voids a record of IGA-2026-020 whose screen is gone, and no other", async () => {
    await firstSeed()

    const of020 = "(SELECT id FROM projects WHERE request_id = 'IGA-2026-020')"

    const records = () =>
      rowsOf(
        `SELECT tool_id, state, payload, updated_at FROM tool_records
         WHERE project_id = ${of020} ORDER BY tool_id`
      )

    const before = await records()

    await database.pool.query(
      `INSERT INTO tool_records (project_id, tool_id) VALUES (${of020}, 'OLD-SAMPLE')`
    )
    await seed(testDatabaseUrl())

    const after = await records()

    expect(after.filter(({ tool_id: id }) => id !== "OLD-SAMPLE")).toEqual(
      before
    )
    expect(after).toHaveLength(before.length + 1)
    expect(after).toContainEqual(
      expect.objectContaining({ tool_id: "OLD-SAMPLE", state: "void" })
    )

    await seed(testDatabaseUrl())
    expect(await records()).toEqual(after)
  })

  it("changes nothing when it runs again", async () => {
    await firstSeed()

    const first = await seeded()

    await seed(testDatabaseUrl())

    expect(await seeded()).toEqual(first)
  })

  it.each([
    ["the supervisor", "supervisor.cl3@university.example"],
    ["who ticked the release list", "design.lead@university.example"],
  ])(
    "leaves the review of IGA-2026-006 alone once %s is off it",
    async (_who, email) => {
      await firstSeed()

      const of006 =
        "(SELECT id FROM projects WHERE request_id = 'IGA-2026-006')"

      await database.pool.query(
        `DELETE FROM person_project_roles WHERE project_id = ${of006}
         AND person_id = (SELECT id FROM people WHERE email = '${email}')`
      )
      await database.pool.query(
        `DELETE FROM project_limits WHERE project_id = ${of006}`
      )
      await database.pool.query(
        `DELETE FROM phase_releases WHERE project_id = ${of006}`
      )

      const before = await seeded()

      await seed(testDatabaseUrl())
      expect(await seeded()).toEqual(before)
    }
  )

  it("fills in no screen for someone who left the team", async () => {
    await firstSeed()

    const of006 = "(SELECT id FROM projects WHERE request_id = 'IGA-2026-006')"

    await database.pool.query("TRUNCATE tool_records CASCADE")
    await database.pool.query(
      `DELETE FROM person_project_roles WHERE project_id = ${of006}
       AND person_id = (SELECT id FROM people WHERE email = 'design.lead@university.example')`
    )
    await seed(testDatabaseUrl())

    expect(
      await rowsOf(
        `SELECT tool_id FROM tool_records WHERE project_id = ${of006}`
      )
    ).toEqual([{ tool_id: "02A-P1.5" }])
  })

  it("leaves a project someone made by hand alone when it has a sample's ID", async () => {
    await database.pool.query(
      `INSERT INTO projects (request_id, name, service_track)
       VALUES ('IGA-2026-007', 'My own project', 'AC-PD')`
    )
    await seed(testDatabaseUrl())
    // The next start finds the same.
    await seed(testDatabaseUrl())

    const mine = "(SELECT id FROM projects WHERE name = 'My own project')"

    for (const table of [
      "supervisor_requests",
      "person_project_roles",
      "project_details",
      "project_phases",
      "project_limits",
    ]) {
      expect(
        await rowsOf(`SELECT 1 FROM ${table} WHERE project_id = ${mine}`)
      ).toEqual([])
    }

    expect(
      await rowsOf("SELECT 1 FROM projects WHERE request_id = 'IGA-2026-006'")
    ).toHaveLength(1)
  })

  it("leaves a newer request of the project that went to IMHOGEN alone", async () => {
    await firstSeed()

    const requestsOf005 = () =>
      database
        .select({ request: supervisorRequests })
        .from(supervisorRequests)
        .innerJoin(projects, eq(projects.id, supervisorRequests.projectId))
        .where(eq(projects.requestId, "IGA-2026-005"))
        .orderBy(asc(supervisorRequests.askedAt))

    const [{ request: first } = { request: undefined }] = await requestsOf005()

    const ctx = {
      database,
      actor: first!.askedBy,
      transport: createFakeTransport(),
    }

    await withdrawRequest({ ctx, input: { requestId: first!.id } })

    const again = await askForSupervisor({
      ctx,
      input: {
        projectId: first!.projectId,
        teamKind: first!.teamKind,
        groupId: first!.groupId,
        name: "Dr. Efua Quaye",
        email: "efua.quaye@university.example",
      },
    })

    expect(again).toMatchObject({ status: "waiting", waitsFor: "contact" })

    await seed(testDatabaseUrl())

    const after = await requestsOf005()

    expect(after).toHaveLength(2)
    expect(after[1]!.request).toEqual(again)
  })

  it("moves the request to IMHOGEN when an earlier seed stopped before that, on the day its limit passed", async () => {
    await firstSeed()

    const [moved] = await database
      .select()
      .from(supervisorRequests)
      .where(eq(supervisorRequests.imhogenReason, "no_answer"))

    await database
      .update(supervisorRequests)
      .set({ waitsFor: "contact", imhogenReason: null, movedAt: null })
      .where(eq(supervisorRequests.id, moved!.id))
    await seed(testDatabaseUrl())

    const [again] = await database
      .select()
      .from(supervisorRequests)
      .where(eq(supervisorRequests.id, moved!.id))

    expect(again).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_answer",
    })
    expect(workingDaysWaited(again!.askedAt, again!.movedAt!)).toBe(5)
  })

  it("has a request the job reminds the department contact of", async () => {
    await firstSeed()

    // The end of today, or of Monday on a weekend.
    const now = new Date(`${new Date().toISOString().slice(0, 10)}T23:00:00Z`)

    while (!isReminderTime(now)) {
      now.setUTCDate(now.getUTCDate() + 1)
    }

    await followUpRequests({
      ctx: { database, transport: createFakeTransport() },
      now,
    })

    expect(
      await rowsOf(
        `SELECT person.email, project.request_id
         FROM notifications n
         JOIN people person ON person.id = n.person_id
         JOIN projects project ON project.id = n.project_id
         WHERE n.kind = 'supervisor_reminder'`
      )
    ).toEqual([
      {
        email: "department.contact@university.example",
        request_id: "IGA-2026-002",
      },
    ])
  })

  it("has a phase the other job reminds Dr. Tetteh of, whose team may then ask, once", async () => {
    await firstSeed()

    const now = new Date(`${new Date().toISOString().slice(0, 10)}T23:00:00Z`)

    while (!isReminderTime(now)) {
      now.setUTCDate(now.getUTCDate() + 1)
    }

    const run = () =>
      followUpWaits({
        ctx: { database, transport: createFakeTransport() },
        now,
      })

    const lines = () =>
      rowsOf(
        `SELECT person.email, n.kind, n.path = '/projects/' || project.id || CASE n.kind
             WHEN 'phase_reminder' THEN '/phases/02A' ELSE '/team' END AS opens
         FROM notifications n
         JOIN people person ON person.id = n.person_id
         JOIN projects project ON project.id = n.project_id
         WHERE n.kind IN ('phase_reminder', 'supervisor_silent')
           AND project.request_id = 'IGA-2026-009'
         ORDER BY person.email`
      )

    await run()

    const told = [
      {
        email: "test.engineer@university.example",
        kind: "supervisor_silent",
        opens: true,
      },
      {
        email: "visiting.lecturer@university.example",
        kind: "phase_reminder",
        opens: true,
      },
    ]

    expect(await lines()).toEqual(told)

    expect(await run()).toMatchObject({ supervisorsReminded: 0, teamsTold: 0 })
    expect(await lines()).toEqual(told)
  })

  it("dates the screens of IGA-2026-008 as its phases, not as the seed", async () => {
    await firstSeed()

    const shown = await rowsOf(
      `SELECT r.id, r.created_at < r.submitted_at AS started_before,
         r.approved_at = s.decided_at AND r.locked_at = s.decided_at AS as_approved,
         r.submitted_at = s.submitted_at AS as_submitted, s.decided_at
       FROM tool_records r
       JOIN projects p ON p.id = r.project_id
       JOIN LATERAL (
         SELECT * FROM phase_submissions s
         WHERE s.project_id = p.id
           AND s.workbook = left(r.tool_id, 3)::workbook
         ORDER BY s.submitted_at DESC LIMIT 1
       ) s ON true
       WHERE p.request_id = 'IGA-2026-008' AND r.state = 'locked'`
    )

    // The eight of the first phase, and the six of the second.
    expect(shown).toHaveLength(14)

    const [supervisor] = await rowsOf(
      "SELECT id FROM people WHERE email = 'supervisor.cl3@university.example'"
    )

    for (const { id, decided_at: day, ...dates } of shown) {
      expect(dates).toEqual({
        started_before: true,
        as_approved: true,
        as_submitted: true,
      })

      // What the document control says, which also reads the audit log.
      const control = await getDocumentControl(database, supervisor.id, id)

      expect(control).toMatchObject({ approvedAt: day, completedAt: day })
      expect(control.checkedAt).toEqual(day)
      expect(control.durationSeconds).toBeGreaterThan(0)
    }

    // And of a screen of the version before the change, as its page asks for it.
    const kept = await rowsOf(
      `SELECT r.record_id, r.submitted_by, r.submitted_at, r.approved_by, r.approved_at
       FROM phase_version_records r JOIN tool_records t ON t.id = r.record_id
       WHERE t.project_id = (SELECT id FROM projects WHERE request_id = 'IGA-2026-008')`
    )

    expect(kept).toHaveLength(8)

    for (const copy of kept) {
      expect(
        await getDocumentControl(database, supervisor.id, copy.record_id, {
          submittedBy: copy.submitted_by,
          submittedAt: copy.submitted_at,
          approvedBy: copy.approved_by,
          approvedAt: copy.approved_at,
        })
      ).toMatchObject({
        checkedAt: copy.approved_at,
        approvedAt: copy.approved_at,
        completedAt: copy.approved_at,
      })
    }

    // The version kept before the change has the day of the first approval.
    expect(
      await rowsOf(
        `SELECT DISTINCT r.approved_at = s.decided_at AS same
         FROM phase_version_records r
         JOIN phase_versions v ON v.id = r.version_id
         JOIN phase_submissions s ON s.id = v.submission_id`
      )
    ).toEqual([{ same: true }])
  })

  it("refuses a database that is not local", async () => {
    const remote = new URL(testDatabaseUrl())

    remote.hostname = "db.example.com"

    await expect(seed(remote.toString())).rejects.toThrow(
      "Refusing to seed a database that is not local: db.example.com"
    )
  })
})
