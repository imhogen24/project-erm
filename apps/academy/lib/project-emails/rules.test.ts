import { describe, expect, it } from "vitest"

import { emailTemplateKeys } from "@/db/project-email-lists"

import {
  composedOf,
  copiesOf,
  emailValues,
  isInTime,
  momentText,
  newEmailFields,
  ourTeamText,
  problemsOf,
  recipientText,
  stateNow,
  type EmailValues,
} from "./rules"
import { emailMarkers, emailTemplates } from "./templates"

const FACTS = {
  projectTitle: "Palm Kernel Sheller with Hopper",
  requestId: "IGA-2026-466",
  senderName: "Efua Lamptey",
  replyTo: "emails.lead@university.example",
  ourTeam: "a student project team from Mechanical, KNUST",
}

const typed = (change: Partial<EmailValues> = {}): EmailValues => ({
  recipientName: "Mr. Kwame Boakye",
  organisation: "Boakye Metal Works",
  recipientEmail: "sales@boakye-metal.example",
  copiesTo: "",
  subject: "Request for a quotation",
  message: "Dear [Recipient name],",
  ...change,
})

const linesOf = (change: Partial<EmailValues>) =>
  problemsOf(typed(change)).map(({ line }) => line)

describe("the templates", () => {
  it("are seven, each with its four parts as paragraphs", () => {
    expect(emailTemplateKeys.map((key) => emailTemplates[key].name)).toEqual([
      "Request a visit",
      "Ask for information",
      "Ask for a quotation",
      "Ask to use a lab or workshop",
      "Share results",
      "Say thank you",
      "Blank email",
    ])
    expect(emailTemplates.blank).toMatchObject({ subject: "", message: "" })
    expect(emailTemplates.quotation).toEqual({
      name: "Ask for a quotation",
      subject: "Request for a quotation: [Item]",
      message: `Dear [Recipient name],

We are [Our team], working on the project "[Project title]".

Please send us a quotation for [Item], quantity [Quantity]. The attached documents give the details.

Please include the price in Ghana cedis, the delivery time and how long the quotation is valid. We need it by [Date].

Yours sincerely,
[Sender name]
[Project title]`,
    })
    expect(emailTemplates.results.message).toContain(
      "Please find attached [What is attached]. The main result is: [Main result]."
    )
  })

  it("name every marker once", () => {
    expect([...emailMarkers].toSorted()).toEqual([
      "Date",
      "Details",
      "End",
      "Equipment",
      "Item",
      "Lab or workshop",
      "Length",
      "Main result",
      "Number",
      "Our team",
      "Place",
      "Project title",
      "Quantity",
      "Recipient name",
      "Sender name",
      "Start",
      "Topic",
      "What is attached",
      "What it made possible",
      "What they did",
      "What you need to know",
      "What you want to see",
      "Work to be done",
    ])
  })

  it("must be picked", () => {
    expect(newEmailFields.safeParse({ template: "visit" }).success).toBe(true)

    for (const template of ["", "letter", undefined]) {
      expect(
        newEmailFields.safeParse({ template }).error?.issues[0]?.message
      ).toBe("Choose a template.")
    }
  })
})

describe("what the app fills in", () => {
  it("fills its four markers and leaves the others", () => {
    const { subject, message } = composedOf(
      typed({
        subject: "Results of our project: [Project title]",
        message:
          "Dear [Recipient name],\nWe are [Our team]. See [Date] and [1].\n[Sender name]",
      }),
      FACTS
    )

    expect(subject).toBe(
      "Results of our project: Palm Kernel Sheller with Hopper"
    )
    expect(message).toBe(
      "Dear Mr. Kwame Boakye,\nWe are a student project team from Mechanical, KNUST. See [Date] and [1].\nEfua Lamptey"
    )
  })

  it("never fills what a value itself says", () => {
    expect(
      composedOf(typed({ recipientName: "[Project title]" }), FACTS).message
    ).toBe("Dear [Project title],")
  })

  it("names the team by its kind", () => {
    expect(ourTeamText("university_course", "Mechanical, KNUST")).toBe(
      "a student project team from Mechanical, KNUST"
    )
    expect(ourTeamText("student_association", "MechEng Student Assoc.")).toBe(
      "a student project team from MechEng Student Assoc."
    )
    expect(ourTeamText("independent", "")).toBe(
      "an independent student project team"
    )
  })

  it("closes every email with the sender and where replies go", () => {
    expect(composedOf(typed(), FACTS)).toMatchObject({
      senderLine:
        "Sent by Efua Lamptey for the student project Palm Kernel Sheller with Hopper (IGA-2026-466) with IMHOGEN Academy.",
      replyLine: "Replies go to emails.lead@university.example.",
    })
  })
})

describe("what is still missing", () => {
  it("is a marker of the list that has no value", () => {
    expect(linesOf({})).toEqual([])
    expect(linesOf({ recipientName: " " })).toEqual([
      "Recipient name is required.",
    ])
    expect(linesOf({ message: "on [Date], or [Date]" })).toEqual([
      "Replace [Date] in the message.",
    ])
    // Existing drafts still have [Details], which stays on the list of markers.
    expect(linesOf({ message: "The details are: [Details]." })).toEqual([
      "Replace [Details] in the message.",
    ])
    expect(linesOf({ message: "Please find attached [What is attached]." })).toEqual([
      "Replace [What is attached] in the message.",
    ])
    expect(linesOf({ subject: "Visit to [Place]" })).toEqual([
      "Replace [Place] in the subject.",
    ])
    expect(linesOf({ message: "see source [1]" })).toEqual([])
  })

  it("is each field a letter cannot go without", () => {
    const empty = typed({
      recipientName: "",
      organisation: "",
      recipientEmail: "",
      subject: "",
      message: "",
    })

    expect(
      problemsOf(empty).map(({ field, message }) => [field, message])
    ).toEqual([
      ["recipientName", "Required"],
      ["recipientEmail", "Required"],
      ["subject", "Required"],
      ["message", "Required"],
    ])
  })

  it("is an address that is not one", () => {
    expect(linesOf({ recipientEmail: "sales@" })).toEqual([
      "Enter a full email address.",
    ])
    expect(linesOf({ copiesTo: "lab@x.example\nlab\n\nshop@" })).toEqual([
      "Line 2 is not a full email address.",
      "Line 4 is not a full email address.",
    ])
  })

  it("is a sixth copy, but not one that is there twice", () => {
    const five = ["a", "b", "c", "d", "e"].map((name) => `${name}@x.example`)

    expect(linesOf({ copiesTo: [...five, "A@x.example"].join("\n") })).toEqual(
      []
    )
    expect(linesOf({ copiesTo: [...five, "f@x.example"].join("\n") })).toEqual([
      "At most 5 copies.",
    ])
  })
})

describe("the copies", () => {
  it("are trimmed, in lower case, each once and never the recipient", () => {
    expect(copiesOf(" A@x.example \n\na@x.example", "b@x.example")).toEqual({
      copies: ["a@x.example"],
      wrongLines: [],
    })
    expect(copiesOf("b@x.example", " B@x.example").copies).toEqual([])
  })
})

describe("a draft's fields", () => {
  it("keep a line in one line and refuse what is too long", () => {
    expect(
      emailValues.parse(
        typed({ subject: "One\r\nBcc: two", message: "a\r\nb\u0000" })
      )
    ).toMatchObject({ subject: "One Bcc: two", message: "a\nb" })

    for (const [field, max] of [
      ["recipientName", 120],
      ["organisation", 160],
      ["subject", 200],
      ["message", 10_000],
    ] as const) {
      const fits = (length: number) =>
        emailValues.safeParse(typed({ [field]: "x".repeat(length) })).success

      expect([fits(max), fits(max + 1)]).toEqual([true, false])
    }
  })
})

describe("an email that was cut off", () => {
  const at = (minutes: number) => new Date(minutes * 60_000)

  it("counts as not sent after ten minutes", () => {
    const email = {
      state: "sending",
      firstTriedAt: at(0),
      lastTriedAt: at(0),
    } as const

    expect(stateNow(email, at(10))).toBe("sending")
    expect(stateNow(email, at(10.1))).toBe("not_sent")
    expect(stateNow({ ...email, state: "sent" }, at(99))).toBe("sent")
  })

  it("can be tried again for 24 hours", () => {
    expect(isInTime({ firstTriedAt: at(0) }, at(24 * 60 - 1))).toBe(true)
    expect(isInTime({ firstTriedAt: at(0) }, at(24 * 60))).toBe(false)
  })
})

it("shows a time in UTC and a recipient with the organisation", () => {
  expect(momentText(new Date("2027-01-12T10:42:31Z"))).toBe(
    "12 Jan 2027, 10:42"
  )
  expect(recipientText(typed())).toBe("Mr. Kwame Boakye, Boakye Metal Works")
  expect(recipientText({ recipientName: " ", organisation: "" })).toBe("-")
})
