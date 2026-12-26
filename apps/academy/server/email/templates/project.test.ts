import { describe, expect, it } from "vitest"

import { calendarProposed } from "./calendar-proposed"
import { calendarSentBack } from "./calendar-sent-back"
import { projectInvitation } from "./project-invitation"
import { projectReady } from "./project-ready"
import { supervisorDeclined } from "./supervisor-declined"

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
    ]) {
      expect(html).not.toContain("<b>")
      expect(text).toContain(typed)
    }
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
