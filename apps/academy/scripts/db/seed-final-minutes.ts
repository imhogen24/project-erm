import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { meetingMinutes } from "@/db/schema"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
// The screens, which the record pick lists.
import "@/lib/tools"
import { approveMinutes } from "@/server/minutes/approve-minutes"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { linkTargets } from "@/server/minutes/link-targets"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { phasesOf } from "@/server/phases/read-phases"

import { daysAfter, workingDayBefore } from "./seed-minutes"
import { sampleProject, type IdOf } from "./seed-supervisors"

// Two reviews of a first phase that is in review: one approved, on a team that pays, and
// one that waits for its supervisor, on the free plan.

type Known = {
  writer: string
  after: (days: number) => string
  linkTo: (name: string) => string
}

type FinalSample = {
  requestId: string
  title: string
  // Who takes the notes, leads the meeting and finalizes.
  writer: string
  approver?: string
  end: string
  values: (known: Known) => JsonObject
}

const gateReview: FinalSample = {
  requestId: "IGA-2026-007",
  title: "AG-1 Technical Gate Review",
  writer: "cad.specialist@university.example",
  approver: "supervisor.cl3@university.example",
  end: "11:00",
  values: ({ writer, after, linkTo }) => ({
    items: [
      {
        item: "Verify the throughput target",
        minutes: 15,
        evidence: "Timed hand peeling at 40 kg/hr; the mill needs 150 kg/hr.",
        decision: "Approve the throughput target.",
        link: linkTo("P1.6 · DS-001"),
        gateStatus: "Pass",
      },
      {
        item: "Verify the flesh loss limit",
        minutes: 15,
        evidence: "Operators lose 18–22% by knife; 10% halves the waste.",
        decision: "Approve the peel loss limit.",
        link: linkTo("P1.6 · DS-002"),
        gateStatus: "Pass",
      },
      {
        item: "Check the food-contact grade",
        minutes: 15,
        evidence: "The floor is washed daily; mild steel rusts in 3 months.",
        decision: "Approve SS304 for every food-contact part.",
        link: linkTo("P1.6 · DS-009"),
        gateStatus: "Pass",
      },
      {
        item: "Check the shaft factor of safety",
        minutes: 15,
        evidence: "A factor of 2.0 covers a jammed tuber at full torque.",
        decision: "Approve the factor of safety as the limit for P4.",
        link: linkTo("P1.6 · DS-013"),
        gateStatus: "Pass",
      },
    ],
    decisions: [
      {
        decision: "Keep the machine length as specified",
        why: "It must pass the workshop door on a trolley.",
        link: linkTo("P1.6 · DS-014"),
      },
    ],
    parked: [
      {
        topic: "Automated bagging conveyor downstream",
        reason: "Out of AC-PD.P1 scope; no conveyor in this project",
        owner: writer,
        targetDate: after(7),
        status: "Resolved",
      },
    ],
    tasks: [
      {
        action: "Attach the timed peeling log to the brief",
        link: linkTo("P1.6 · DS-001"),
        assignee: writer,
        dueDate: after(2),
        priority: "High",
        status: "Resolved",
      },
      {
        action: "Confirm the SS304 stock with the supplier",
        link: linkTo("P1.6 · DS-009"),
        assignee: writer,
        dueDate: after(3),
        priority: "High",
        status: "Resolved",
      },
    ],
  }),
}

const slicerReview: FinalSample = {
  requestId: "IGA-2026-009",
  title: "AG-1 Review of the Slicer Specification",
  writer: "test.engineer@university.example",
  end: "10:45",
  values: ({ writer, after, linkTo }) => ({
    items: [
      {
        item: "Verify the throughput target",
        minutes: 15,
        evidence: "The cooperative slices 1,200 kg on a market day.",
        decision: "Approve the throughput target.",
        link: linkTo("P1.6 · DS-001"),
        gateStatus: "Pass",
      },
      {
        item: "Check the noise limit",
        minutes: 15,
        evidence: "No reading of the workshop without the machine yet.",
        decision: "Measure the background noise before the gate.",
        link: linkTo("P1.6 · DS-012"),
        gateStatus: "Action Req",
      },
      {
        item: "Check the motor against the supply",
        minutes: 15,
        evidence: "The breaker is 30 A on a single phase.",
        decision: "Approve the motor draw.",
        link: linkTo("P1.6 · DS-016"),
        gateStatus: "Pass",
      },
    ],
    tasks: [
      {
        action: "Measure the background noise at the cooperative",
        link: linkTo("P1.6 · DS-012"),
        assignee: writer,
        dueDate: after(5),
        priority: "High",
        status: "Open",
      },
      {
        action: "Ask the electrician for the breaker's data sheet",
        link: linkTo("P1.6 · DS-016"),
        assignee: writer,
        dueDate: after(9),
        priority: "Medium",
        status: "In progress",
      },
    ],
  }),
}

const samples = [gateReview, slicerReview]

const START = "10:00"

const WORKBOOK = "02A"

async function seedFinal(
  database: Database,
  idOf: IdOf,
  { requestId, title, approver, end, values, ...sample }: FinalSample
): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const projectId = project.id
  const writer = await idOf(sample.writer)
  const people = await minutesPeople(database, projectId)
  const phases = await phasesOf(database, projectId)

  const minutesNow = () =>
    database
      .select()
      .from(meetingMinutes)
      .where(eq(meetingMinutes.projectId, projectId))

  const there = await minutesNow()

  // A project with minutes of its own, or another team, is left alone.
  if (
    there.some((minutes) => minutes.title !== title) ||
    !people.students.some(({ id }) => id === writer) ||
    !phases.some(
      ({ workbook, state }) => workbook === WORKBOOK && state === "in_review"
    )
  ) {
    return
  }

  const ctx = { database, actor: writer }

  if (there.length === 0) {
    await createMinutes({
      ctx,
      input: {
        projectId,
        workbook: WORKBOOK,
        form: "MIN_TECH_REVIEW",
        title,
        date: workingDayBefore(dayIn(new Date(), DEFAULT_ZONE)),
        start: START,
        end,
        zone: DEFAULT_ZONE,
      },
    })
  }

  // One a seed made and stopped goes on where it was.
  let [minutes] = await minutesNow()
  const { id: minutesId, date } = minutes!
  const input = { projectId, minutesId }

  if (
    minutes!.state === "draft" &&
    minutes!.savedAt.getTime() === minutes!.createdAt.getTime()
  ) {
    const targets = await linkTargets(database, projectId, phases)

    await saveMinutes({
      ctx,
      input: {
        ...input,
        expectedSavedAt: minutes!.savedAt,
        values: {
          title,
          date,
          start: START,
          end,
          zone: DEFAULT_ZONE,
          facilitator: writer,
          noteTaker: writer,
          recordingAgreed: false,
          attendance: people.team.map(({ id }) => ({
            name: id,
            attendance: "Present",
          })),
          ...values({
            writer,
            after: (days) => daysAfter(date!, days),
            linkTo: (name) =>
              targets.find((target) => target.name === name)!.link,
          }),
        },
      },
    })
    ;[minutes] = await minutesNow()
  }

  if (minutes!.state === "draft") {
    await finalizeMinutes({
      ctx,
      input: { ...input, expectedSavedAt: minutes!.savedAt },
    })
    ;[minutes] = await minutesNow()
  }

  if (approver && minutes!.state === "finalized") {
    await approveMinutes({
      ctx: { database, actor: await idOf(approver) },
      input,
    })
  }
}

// Runs after seedReviews, which puts their phases in review.
export async function seedFinalMinutes(
  database: Database,
  idOf: IdOf
): Promise<void> {
  for (const sample of samples) {
    await seedFinal(database, idOf, sample)
  }
}
