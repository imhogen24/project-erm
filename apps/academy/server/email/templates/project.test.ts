import { describe, expect, it } from "vitest"

import { askedToStop } from "./asked-to-stop"
import { calendarProposed } from "./calendar-proposed"
import { calendarSentBack } from "./calendar-sent-back"
import { changeApproved } from "./change-approved"
import { changeRejected } from "./change-rejected"
import { changeRequested } from "./change-requested"
import { invitationReminder } from "./invitation-reminder"
import { phaseApproved } from "./phase-approved"
import { phaseReminder } from "./phase-reminder"
import { phasePutBack } from "./phase-put-back"
import { phaseSentBack } from "./phase-sent-back"
import { phaseSubmitted } from "./phase-submitted"
import { projectInvitation } from "./project-invitation"
import { projectReady } from "./project-ready"
import { quotePublished } from "./quote-published"
import { replacementAsked } from "./replacement-asked"
import { replacementDeclined } from "./replacement-declined"
import { replacementMoved } from "./replacement-moved"
import { replacementRefused } from "./replacement-refused"
import { replacementReminder } from "./replacement-reminder"
import { replacementUnanswered } from "./replacement-unanswered"
import { supervisionEnded } from "./supervision-ended"
import { supervisorDeclined } from "./supervisor-declined"
import { supervisorReplaced } from "./supervisor-replaced"
import { supervisorSilent } from "./supervisor-silent"
import { teamAsked } from "./team-asked"

const link = "http://localhost:3001/invitations"

const name = "Yaw Frimpong"

const plain = (text: string) => text.replaceAll("\n\n", " ")

describe("the invitation to a project", () => {
  const data = {
    name,
    project: "Peeler",
    invitedBy: "Kwaku Boateng",
    as: "a student",
    link,
  }

  it("names the project, who invites and as what, for someone with an account", () => {
    const email = projectInvitation({ ...data, isNew: false })

    expect(email.subject).toBe("Kwaku Boateng invites you to Peeler")
    expect(plain(email.text)).toBe(
      `Hello Yaw Frimpong, Kwaku Boateng invites you to Peeler on IMHOGEN Academy, as a student. Sign in with this email address to answer. If you do not know Kwaku Boateng, ignore this email. Open the invitation: ${link}`
    )
  })

  it("tells anyone else to make an account", () => {
    expect(projectInvitation({ ...data, isNew: true }).text).toContain(
      "Create an account with this email address to answer."
    )
  })
})

describe("what people typed", () => {
  it("is never read as markup", () => {
    const typed = "<b>Peeler</b>"

    for (const { html, text } of [
      projectInvitation({
        name: typed,
        project: typed,
        invitedBy: typed,
        as: "supervisor",
        isNew: true,
        link,
      }),
      calendarProposed({ name, leader: typed, project: typed, link }),
      calendarSentBack({ name, title: typed, reason: typed, link }),
      projectReady({ name, title: typed, link }),
      supervisorDeclined({ name, title: typed, link }),
      supervisionEnded({ name, project: typed, link }),
      supervisorReplaced({ name, title: typed, link }),
      replacementDeclined({ name, title: typed, link }),
      replacementAsked({ name, title: typed, why: "Has left", link }),
      replacementRefused({ name, title: typed, reason: typed, link }),
      askedToStop({ name, title: typed, link }),
      teamAsked({
        name,
        title: typed,
        reason: "Has left",
        endsOnDeciding: false,
        link,
      }),
      phaseSubmitted({ name, title: typed, submittedBy: typed, link }),
      phaseSentBack({ name, title: typed, reason: typed, link }),
      phaseApproved({ name, title: typed, link }),
      changeRequested({ name, title: typed, reason: typed, link }),
      changeApproved({ name, title: typed, link }),
      changeRejected({ name, title: typed, reason: typed, link }),
      phaseReminder({ name, title: typed, link }),
      supervisorSilent({ name, title: typed, link }),
      replacementReminder({ name, title: typed, days: 2, link }),
      replacementMoved({ name, title: typed, whyHere: "No contact", link }),
      replacementUnanswered({ name, title: typed, link }),
      invitationReminder({
        name,
        title: typed,
        project: typed,
        invitedBy: typed,
        days: 2,
        isNew: true,
        link,
      }),
      phasePutBack({ name, title: typed, reason: typed, link }),
      quotePublished({ name, quote: typed, beside: "Student", link }),
    ]) {
      expect(html).not.toContain("<b>")
      expect(text).toContain(typed)
    }
  })
})

describe("the emails about a supervisor who is replaced", () => {
  const title = "Dr. Efua Quaye was asked to supervise Peeler"

  it("say what happened and what is next", () => {
    expect(
      plain(supervisionEnded({ name, project: "Peeler", link }).text)
    ).toBe(
      `Hello Yaw Frimpong, You no longer supervise Peeler. What you approved stays under your name. Open Academy: ${link}`
    )
    expect(plain(supervisorReplaced({ name, title, link }).text)).toBe(
      `Hello Yaw Frimpong, ${title}. They still have to accept. Open the team: ${link}`
    )
    expect(
      plain(
        replacementDeclined({
          name,
          title: "Dr. Efua Quaye declined to supervise Peeler",
          link,
        }).text
      )
    ).toBe(
      `Hello Yaw Frimpong, Dr. Efua Quaye declined to supervise Peeler. Choose someone else to supervise the project. Open the teams: ${link}`
    )
  })
})

describe("the emails about a replacement that was asked for", () => {
  const title = "Esi Mansah asked to replace Dr. Efua Quaye on Peeler"

  it("tell whoever decides why, and why it is with IMHOGEN", () => {
    const data = { name, title, why: "Has left", link }

    expect(plain(replacementAsked(data).text)).toBe(
      `Hello Yaw Frimpong, ${title}. Reason: Has left. Sign in with this email address to decide. If you have no account yet, create one with it. Open the request: ${link}`
    )
    expect(
      replacementAsked({ ...data, whyHere: "Independent team" }).text
    ).toContain("It came to IMHOGEN because: Independent team.")
  })

  it("tell the supervisor how the request ends", () => {
    const data = { name, title, reason: "Does not answer", link }

    expect(teamAsked({ ...data, endsOnDeciding: true }).text).toContain(
      "Approve the phase that waits, or send it back, and the request ends."
    )
    expect(teamAsked({ ...data, endsOnDeciding: false }).text).toContain(
      "until somebody is chosen in your place"
    )
  })
})

describe("the emails about what waits", () => {
  const title = "P1 of Peeler has waited 2 working days"

  it("say how long, and what to do", () => {
    expect(plain(phaseReminder({ name, title, link }).text)).toBe(
      `Hello Yaw Frimpong, ${title}. Approve it, or send it back with what needs changing. Open the phase: ${link}`
    )
    expect(plain(supervisorSilent({ name, title, link }).text)).toBe(
      `Hello Yaw Frimpong, ${title}. Your team can now ask for a replacement of the supervisor. Open the team: ${link}`
    )
    expect(
      replacementReminder({ name, title: "Reminder", days: 4, link }).text
    ).toContain("Reminder. It has waited 4 working days.")
  })

  it("tell staff why a replacement is with them, and a contact how to get in", () => {
    const data = { name, title: "No answer from Dr. Efua Quaye", link }

    expect(replacementUnanswered(data).text).toContain(
      "If you have no account yet, create one with it."
    )
    expect(
      replacementUnanswered({ ...data, whyHere: "No contact" }).text
    ).toContain("It is with IMHOGEN because: No contact.")
  })

  it("tell the chosen person how to answer, with an account or without", () => {
    const data = {
      name,
      title: "Reminder",
      project: "Peeler",
      invitedBy: "Prof. Akua Sarpong",
      days: 2,
      link,
    }

    expect(invitationReminder({ ...data, isNew: false }).text).toContain(
      "Sign in with this email address to accept or decline."
    )
    expect(invitationReminder({ ...data, isNew: true }).text).toContain(
      `Create your account: ${link}`
    )
  })
})

describe("the emails about a calendar", () => {
  it("say what happened and why", () => {
    expect(
      calendarProposed({ name, leader: "Kwaku", project: "Peeler", link }).text
    ).toContain("Kwaku proposed the calendar of Peeler.")
    expect(
      calendarSentBack({
        name,
        title: "The calendar of Peeler was sent back",
        reason: "P3 is too short",
        link,
      }).text
    ).toContain("Reason: P3 is too short")
  })
})

describe("the emails about a phase", () => {
  it("say what happened, by whom and why", () => {
    expect(
      plain(
        phaseSubmitted({
          name,
          title: "P1 of Peeler waits for your review",
          submittedBy: "Abena Darkoa",
          link,
        }).text
      )
    ).toBe(
      `Hello Yaw Frimpong, P1 of Peeler waits for your review. Submitted by Abena Darkoa. Open the phase: ${link}`
    )
    expect(
      phaseSentBack({
        name,
        title: "P1 of Peeler was sent back",
        reason: "Compare a second motor",
        link,
      }).text
    ).toContain("What needs changing: Compare a second motor")
  })

  it("name the phase that opens, and none after the last", () => {
    const data = { name, title: "P7 of Peeler is approved", link }

    expect(phaseApproved({ ...data, follows: ["P2 is open"] }).text).toContain(
      "P2 is open."
    )
    expect(phaseApproved(data).text).not.toContain("is open")
    expect(phaseApproved(data).text).not.toContain("used data")
    expect(phaseApproved({ ...data, marked: ["P2"] }).text).toContain(
      "P2 used data that changed."
    )
    expect(
      phaseApproved({ ...data, marked: ["P2", "P3", "P5"] }).text
    ).toContain("P2, P3 and P5 used data that changed.")
  })
})

describe("the emails about a change to a phase", () => {
  it("say what happened and why", () => {
    const reason = "The mill needs 180 kg/hr"

    expect(
      plain(
        changeRequested({
          name,
          title: "Abena Darkoa asks to change P1 of Peeler",
          reason,
          link,
        }).text
      )
    ).toBe(
      `Hello Yaw Frimpong, Abena Darkoa asks to change P1 of Peeler. What needs to change: The mill needs 180 kg/hr Open the phase: ${link}`
    )
    expect(
      changeRejected({
        name,
        title: "The change to P1 of Peeler was rejected",
        reason: "Too late",
        link,
      }).text
    ).toContain("Reason: Too late")
    expect(
      plain(
        phasePutBack({
          name,
          title: "P1 of Peeler is back to version 1",
          reason: "Over the cap",
          link,
        }).text
      )
    ).toBe(
      `Hello Yaw Frimpong, P1 of Peeler is back to version 1. Reason: Over the cap Open the phase: ${link}`
    )
    expect(
      changeApproved({
        name,
        title: "P1 of Peeler is open for a change",
        link,
      }).text
    ).toContain("P1 of Peeler is open for a change.")
  })
})
