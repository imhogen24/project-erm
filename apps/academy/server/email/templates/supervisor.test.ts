import { describe, expect, it } from "vitest"

import { supervisorDecided } from "./supervisor-decided"
import { supervisorReminder } from "./supervisor-reminder"
import { supervisorToConfirm } from "./supervisor-to-confirm"

const link = "http://localhost:3001/supervisors"

describe("the email to whoever confirms a supervisor", () => {
  const data = {
    name: "Prof. Akua Sarpong",
    project: "Cassava Flour Line",
    askedBy: "Abena Darkoa",
    supervisor: {
      name: "Dr. Efua Quaye",
      email: "efua.quaye@university.example",
    },
    link,
  }

  it("tells a contact who asked for whom, and how to get in without an account", () => {
    const email = supervisorToConfirm(data)

    expect(email.subject).toBe("Confirm a supervisor for Cassava Flour Line")
    expect(email.text.replaceAll("\n\n", " ")).toBe(
      `Hello Prof. Akua Sarpong, Abena Darkoa asked for Dr. Efua Quaye (efua.quaye@university.example) to supervise Cassava Flour Line. Sign in with this email address to decide. If you have no account yet, create one with it. Open the request: ${link}`
    )
  })

  it("tells IMHOGEN why it came to them", () => {
    const { text } = supervisorToConfirm({ ...data, reason: "No contact" })

    expect(text).toContain("It came to IMHOGEN because: No contact.")
    expect(text).not.toContain("create one")
  })
})

describe("the reminder to a contact", () => {
  it("names the project, the supervisor and the working days, and how to get in", () => {
    const email = supervisorReminder({
      name: "Prof. Akua Sarpong",
      project: "Cassava Flour Line",
      askedBy: "Abena <b>Darkoa</b>",
      supervisor: {
        name: "Dr. Efua Quaye",
        email: "efua.quaye@university.example",
      },
      days: 3,
      link,
    })

    expect(email.subject).toBe(
      "Reminder: confirm a supervisor for Cassava Flour Line"
    )
    expect(email.text.replaceAll("\n\n", " ")).toBe(
      `Hello Prof. Akua Sarpong, Abena <b>Darkoa</b> asked for Dr. Efua Quaye (efua.quaye@university.example) to supervise Cassava Flour Line. The request has waited 3 working days. Sign in with this email address to decide. If you have no account yet, create one with it. Open the request: ${link}`
    )
    expect(email.html).not.toContain("<b>")
  })
})

describe("the email about a decision", () => {
  const data = {
    name: "Abena Darkoa",
    project: "Cassava Flour Line",
    supervisor: "Dr. Efua Quaye",
    link,
  }

  it("says the supervisor is confirmed", () => {
    expect(supervisorDecided(data).subject).toBe(
      "Dr. Efua Quaye is confirmed for Cassava Flour Line"
    )
  })

  it("says they were not, and why, with nothing in it read as markup", () => {
    const email = supervisorDecided({ ...data, reason: "<b>Not staff</b>" })

    expect(email.subject).toBe(
      "Dr. Efua Quaye was not confirmed for Cassava Flour Line"
    )
    expect(email.text).toContain("Reason: <b>Not staff</b>")
    expect(email.html).not.toContain("<b>")
  })
})
