import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, meetingMinutes } from "@/db/schema"
import { DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { createMinutes } from "@/server/minutes/create-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { suggestItems } from "@/server/minutes/suggest-items"
import type { AiAnswer } from "@/server/minutes/suggestion-schema"

import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Studio AI whose draft minutes have three suggestions of the AI that wait. They
// were never asked of it: the answer is written here, and goes through the app's checks.

const kofi: SeedPerson = {
  name: "Kofi Boateng",
  email: "suggest.lead@university.example",
  details: atKnust("student", "+233 24 478 4780"),
}

const ama: SeedPerson = {
  name: "Ama Serwaa",
  email: "suggest.second@university.example",
  details: atKnust("student", "+233 24 478 4781"),
}

const requestId = "IGA-2026-478"

const workspace = "Grater Studio Team 2026"

export const HUDDLE = "Weekly huddle, grater drum"

const nothing = {
  row: null,
  text: null,
  reason: null,
  record: null,
  person: null,
  date: null,
  priority: null,
}

const answer: AiAnswer = {
  suggestions: [
    {
      ...nothing,
      table: "tasks",
      text: "Weigh the drum",
      // The second of the team, after the leader.
      person: "P2",
      date: "2026-12-18",
      quote: "Ama will weigh the drum by 18 December",
    },
    {
      ...nothing,
      table: "decisions",
      text: "Use 2 mm punched sheet",
      reason: "It is in stock",
      quote: "We go with the 2 mm punched sheet",
    },
    {
      ...nothing,
      table: "tasks",
      row: "ACT-01",
      date: "2026-12-21",
      quote: "Order the bearing by Monday the 21st",
    },
  ],
}

const written: AiProvider = {
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
}

// Once. Whatever a person did with the draft since, or that they deleted it, stays.
async function writeHuddle(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const projectId = project.id

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, projectId))

  if (asked.length > 0) {
    return
  }

  const lead = await idOf(kofi.email)
  const second = await idOf(ama.email)
  const ctx = { database, actor: lead }

  const meeting = {
    title: HUDDLE,
    date: "2026-12-14",
    start: "16:00",
    end: "16:30",
    zone: DEFAULT_ZONE,
  }

  const ofHuddle = and(
    eq(meetingMinutes.projectId, projectId),
    eq(meetingMinutes.title, HUDDLE)
  )

  // One a seed made and stopped goes on where it was.
  const [there] = await database.select().from(meetingMinutes).where(ofHuddle)

  const minutesId =
    there?.id ??
    (
      await createMinutes({
        ctx,
        input: {
          projectId,
          workbook: "02A",
          form: "MIN_TEAM_SYNC",
          ...meeting,
        },
      })
    ).id

  const [draft] = await database.select().from(meetingMinutes).where(ofHuddle)

  const { savedAt } = await saveMinutes({
    ctx,
    input: {
      projectId,
      minutesId,
      expectedSavedAt: draft!.savedAt,
      values: {
        ...meeting,
        facilitator: lead,
        noteTaker: lead,
        recordingAgreed: false,
        attendance: [
          { name: lead, attendance: "Present" },
          { name: second, attendance: "Present" },
          {
            name: await idOf(mensahBonsu.email),
            attendance: "Excused",
            notes: "Optional for weekly sync",
          },
        ],
        workstreams: [
          {
            member: second,
            completed:
              "We go with the 2 mm punched sheet, because it is in stock.",
            blocker: "None",
            reference: "AC-PD.P1",
            syncStatus: "On Track",
          },
          {
            member: lead,
            completed: "Drew the drum and its two end plates.",
            blocker:
              "Ama will weigh the drum by 18 December. Order the bearing by Monday the 21st.",
            reference: "AC-PD.P1",
            syncStatus: "At Risk",
          },
        ],
        tasks: [
          {
            action: "Order the drum bearing",
            assignee: lead,
            priority: "High",
            status: "Open",
          },
        ],
      },
    },
  })

  await suggestItems({
    ctx,
    input: { projectId, minutesId, expectedSavedAt: savedAt, transcript: "" },
    provider: written,
  })
}

const path = "/projects/<the id of IGA-2026-478, from its tile>"

export const suggestedTasks: Sample = {
  people: [kofi, ama],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: kofi, members: [ama] },
  ],
  project: {
    requestId,
    name: "Cassava Grater with Suggested Tasks",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: kofi, role: "PL" },
      { person: ama, role: "DE" },
    ],
    details: {
      problemStatement:
        "Small gari makers grate cassava on a drum that throws coarse pieces and stalls when the bearing wears. Design a grater whose drum gives an even mash and whose bearing can be changed in the village.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
    },
    teamKind: "university_course",
    group: "knustMechanical",
    supervisor: {
      name: mensahBonsu.name,
      email: mensahBonsu.email,
      phone: "+233 50 123 4567",
      title: "Senior Lecturer (Course PM)",
    },
    supervisorAccepted: mensahBonsu,
    proposedFrom: "2027-01-04",
    isAgreed: true,
    calendarDaysAgo: 5,
    askedDaysAgo: 6,
  },
  more: writeHuddle,
  previews: [
    {
      screen: "Suggestions of the AI in draft minutes (RDP-478)",
      loginAs: kofi.email,
      path,
      expect:
        'Minutes has "Weekly huddle, grater drum", a draft. Above its form is "AI suggestions, 3": New task with Ama Serwaa, 18 Dec 2026 and Priority "Not given"; New decision; and Change to ACT-01 with Due Date 21 Dec 2026, tinted, over "Was: Not given". Each has its words from the notes, Accept and Reject. Accept on the task adds ACT-02 to Tasks, and typing in another cell keeps it. A due date typed in ACT-01 makes its suggestion say "This row was changed since.", with only Reject. Suggest items with the transcript "Task: Clean the drum" gives one new task; the same again says "Nothing new was found." Finalize says how many suggestions are not used. Export PDF has none of them. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Suggestions of the AI, as the supervisor (RDP-478)",
      loginAs: mensahBonsu.email,
      path,
      expect:
        "The same draft has the suggestions without Accept and Reject, and no Suggest items.",
    },
  ],
}
