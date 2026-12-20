import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { createTestDatabase, resetTestData } from "@/db/testing"

import {
  createFakeTransport,
  deliveryOf,
  getLookup,
  getTransport,
  sendEmail,
  type Transport,
} from "./email"
import { emailKinds, renderEmail, type EmailDataByKind } from "./templates"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

afterAll(async () => {
  await database.pool.end()
})

const sampleData: EmailDataByKind = {
  new_request: { requestId: "T1-100", link: "https://erm.example.com/a" },
  assigned: { projectName: "Conveyor", link: "https://erm.example.com/b" },
  approval_needed: {
    recordTitle: "D1.1 review",
    link: "https://erm.example.com/c",
  },
  acknowledgement: {
    subject: "Acknowledgement of Boiler request",
    body: "Dear Ama,\n\nThank you.",
  },
  verify_email: { name: "Kwaku", link: "https://erm.example.com/d" },
  meeting_times: {
    subject: "Choose a time for your discovery meeting",
    body: "Dear Ama,\n\n- Option 1: 11/08/2026 at 14:00 GMT",
    link: "https://erm.example.com/e",
  },
  calendar_invite: {
    subject: "Discovery meeting: Boiler",
    body: "Dear Ama,\n\nYour meeting is confirmed.",
    ics: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
  },
  contract_transmittal: {
    subject: "IMHO GEN Engineering Services Agreement - Boiler",
    body: "Dear Ama\n\nPlease find the draft attached.",
    attachment: { filename: "draft.pdf", content: "JVBERi0=" },
  },
  transmittal_follow_up: {
    subject: "IMHO GEN Engineering Services Agreement - Boiler",
    clientName: "Ama",
  },
  invoice_transmittal: {
    subject: "IMHO GEN Invoice IMHO-INV26-002 - Boiler",
    body: "Dear Asante Mills\n\nPlease find attached Invoice IMHO-INV26-002.",
    attachment: {
      filename: "IMHO_INV26_002_AsanteMills.pdf",
      content: "JVBERi0=",
    },
  },
  receipt_transmittal: {
    subject: "IMHO GEN Receipt IMHO-REC26-002 - Boiler",
    body: "Dear Asante Mills\n\nPlease find your official payment receipt attached.",
    attachment: {
      filename: "IMHO_REC26_002_AsanteMills.pdf",
      content: "JVBERi0=",
    },
  },
  form_waiting: {
    recordTitle: "D6.4 Client Feedback Form on Boiler",
    projectName: "Boiler",
    link: "https://erm.imhogen.test/projects/1/tools/D6.4",
  },
  package_transmittal: {
    subject: "Technical Data Package for review - Boiler",
    body: "Dear Asante Mills\n\nPlease find the package attached.",
    attachments: [
      {
        filename: "general-arrangement.pdf",
        content: "JVBERi0=",
        contentType: "application/pdf",
      },
    ],
  },
  invoice_reminder: {
    subject: "IMHO GEN Invoice IMHO-INV26-002 - Boiler",
    clientName: "Asante Mills",
    invoiceNumber: "IMHO-INV26-002",
    amount: "GHS 43,424.00",
    dueDate: "09/12/2026",
  },
  bank_check_reminder: {
    projectName: "Boiler",
    milestone: "2.2 Fabrication Milestone (Design Approval)",
    link: "https://erm.example.com/b",
  },
  payment_overdue: {
    projectName: "Boiler",
    milestone: "2.2 Fabrication Milestone (Design Approval)",
    dueDate: "14/01/2027",
    link: "https://erm.example.com/o",
  },
  follow_up_sent: { projectName: "Boiler", link: "https://erm.example.com/f" },
  lock_announced: {
    recordTitle: "D3.10 Phase Unblock Notice on Boiler",
    message: "Phase 3: Prototype Fabrication may start",
    link: "https://erm.example.com/l",
  },
  submit_announced: {
    recordTitle: "D8.1 Job Process Sheet on Boiler",
    message:
      "A machine breakdown or material shortage held up the shift of 21 Jun 2027: The MIG welder's wire feed jammed",
    link: "https://erm.example.com/u",
  },
  row_announced: {
    recordTitle: "D11.2 Post-Transit Inspection Log on Meat Slicer",
    message:
      "Paint & Cosmetic Coating arrived damaged: Scratch on the left panel from a strap. Action required: Touch-up paint on site",
    link: "https://erm.example.com/u",
  },
  sent_back: {
    recordTitle: "D2.8 Negotiation Meeting Invite on Boiler",
    reason: "D2.9 sent it back: Deadlock - Escalate",
    link: "https://erm.example.com/s",
  },
  signature_needed: {
    recordTitle: "D2.10 Finalized Contract on Boiler",
    signature: "Finance Rep",
    link: "https://erm.example.com/n",
  },
  signature_reminder: {
    subject: "IMHO GEN Engineering Services Agreement - Boiler - for signature",
    clientName: "Asante Mills",
    link: "https://erm.example.com/r",
  },
  signature_overdue: {
    projectName: "Boiler",
    link: "https://erm.example.com/o",
  },
}

function failingTransport(): Transport {
  return {
    name: "failing",
    send: async () => {
      throw new Error("Resend is down")
    },
  }
}

async function rows() {
  const { rows } = await database.pool.query<{
    id: string
    recipient: string
    kind: string
    message_id: string | null
    status: string
    error: string | null
    key: string
  }>("SELECT * FROM email_log")

  return rows
}

describe("sendEmail", () => {
  it("logs a sent row and the fake records the address, subject and sender", async () => {
    const transport = createFakeTransport()

    const row = await sendEmail(
      database,
      {
        to: "it@example.com",
        kind: "new_request",
        data: sampleData.new_request,
        key: "new_request:T1-100",
      },
      transport
    )

    const logged = await rows()

    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatchObject({
      recipient: "it@example.com",
      kind: "new_request",
      status: "sent",
      key: "new_request:T1-100",
    })
    expect(logged[0].message_id).toBeTruthy()
    expect(row.id).toBe(logged[0].id)

    expect(transport.sent).toHaveLength(1)
    expect(transport.sent[0]).toMatchObject({
      to: "it@example.com",
      from: process.env.EMAIL_FROM,
    })
    expect(transport.sent[0].subject).toBeTruthy()
  })

  it("sends from the noreply address", async () => {
    const transport = createFakeTransport()

    await sendEmail(
      database,
      {
        to: "it@example.com",
        kind: "assigned",
        data: sampleData.assigned,
        key: "assigned:1",
      },
      transport
    )

    expect(transport.sent[0].from).toBe("noreply@admin.imhogen.com")
  })

  it("sends once and keeps one row when the same key is used twice", async () => {
    const transport = createFakeTransport()

    const input = {
      to: "it@example.com",
      kind: "new_request" as const,
      data: sampleData.new_request,
      key: "new_request:T1-200",
    }

    const first = await sendEmail(database, input, transport)
    const second = await sendEmail(database, input, transport)

    expect(transport.sent).toHaveLength(1)
    expect(await rows()).toHaveLength(1)
    expect(second.id).toBe(first.id)
  })

  it("marks the row failed with the error and does not throw", async () => {
    const row = await sendEmail(
      database,
      {
        to: "it@example.com",
        kind: "approval_needed",
        data: sampleData.approval_needed,
        key: "approval_needed:1",
      },
      failingTransport()
    )

    expect(row.status).toBe("failed")

    const logged = await rows()

    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatchObject({
      status: "failed",
      error: "Resend is down",
      message_id: null,
    })
  })

  it("sends on a retry after a failure and the row becomes sent", async () => {
    const input = {
      to: "it@example.com",
      kind: "approval_needed" as const,
      data: sampleData.approval_needed,
      key: "approval_needed:2",
    }

    await sendEmail(database, input, failingTransport())

    const transport = createFakeTransport()
    const row = await sendEmail(database, input, transport)

    expect(transport.sent).toHaveLength(1)
    expect(row.status).toBe("sent")

    const logged = await rows()

    expect(logged).toHaveLength(1)
    expect(logged[0].status).toBe("sent")
    expect(logged[0].message_id).toBeTruthy()
    expect(logged[0].error).toBeNull()
  })

  it("sends each kind with a subject, a text body and an HTML body", async () => {
    const transport = createFakeTransport()

    for (const kind of emailKinds) {
      await sendEmail(
        database,
        {
          to: "it@example.com",
          kind,
          data: sampleData[kind],
          key: `${kind}:each`,
        },
        transport
      )
    }

    expect(transport.sent).toHaveLength(emailKinds.length)

    for (const message of transport.sent) {
      expect(message.subject).toBeTruthy()
      expect(message.text).toBeTruthy()
      expect(message.html).toBeTruthy()
    }
  })

  it("passes the key to the provider as its idempotency key", async () => {
    const send = vi.fn<Transport["send"]>(async () => ({ id: "message-1" }))

    await sendEmail(
      database,
      {
        to: "it@example.com",
        kind: "assigned",
        data: sampleData.assigned,
        key: "assigned:idempotent",
      },
      { name: "spy", send }
    )

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "it@example.com" }),
      { idempotencyKey: "assigned:idempotent" }
    )
  })

  it("never hands an email for a reserved test domain to the real provider", async () => {
    const send = vi.fn<Transport["send"]>(async () => ({ id: "real-1" }))

    for (const to of ["kwaku@temafoods.test", "it@example.com"]) {
      const row = await sendEmail(
        database,
        {
          to,
          kind: "assigned",
          data: sampleData.assigned,
          key: `assigned:${to}`,
        },
        { name: "resend", send }
      )

      expect(row.status).toBe("sent")
    }

    expect(send).not.toHaveBeenCalled()
  })

  it("hands a real address to the real provider", async () => {
    const send = vi.fn<Transport["send"]>(async () => ({ id: "real-2" }))

    await sendEmail(
      database,
      {
        to: "kwaku@temafoods.com.gh",
        kind: "assigned",
        data: sampleData.assigned,
        key: "assigned:real",
      },
      { name: "resend", send }
    )

    expect(send).toHaveBeenCalledOnce()
  })

  it("refuses an address that is not an email and sends nothing", async () => {
    const transport = createFakeTransport()

    await expect(
      sendEmail(
        database,
        {
          to: "not-an-email",
          kind: "new_request",
          data: sampleData.new_request,
          key: "new_request:bad",
        },
        transport
      )
    ).rejects.toThrow()

    expect(transport.sent).toHaveLength(0)
    expect(await rows()).toHaveLength(0)
  })
})

describe("templates", () => {
  it("covers the ten staff kinds and the twelve client kinds", () => {
    expect([...emailKinds].sort()).toEqual([
      "acknowledgement",
      "approval_needed",
      "assigned",
      "bank_check_reminder",
      "calendar_invite",
      "contract_transmittal",
      "follow_up_sent",
      "form_waiting",
      "invoice_reminder",
      "invoice_transmittal",
      "lock_announced",
      "meeting_times",
      "new_request",
      "package_transmittal",
      "payment_overdue",
      "receipt_transmittal",
      "row_announced",
      "sent_back",
      "signature_needed",
      "signature_overdue",
      "signature_reminder",
      "submit_announced",
      "transmittal_follow_up",
      "verify_email",
    ])
  })

  it("marks every staff wording as placeholder", () => {
    for (const kind of emailKinds.filter(
      (each) =>
        each !== "acknowledgement" &&
        each !== "verify_email" &&
        each !== "meeting_times" &&
        each !== "calendar_invite" &&
        each !== "contract_transmittal" &&
        each !== "transmittal_follow_up" &&
        each !== "signature_reminder" &&
        each !== "invoice_transmittal" &&
        each !== "receipt_transmittal" &&
        each !== "package_transmittal" &&
        each !== "form_waiting" &&
        each !== "invoice_reminder"
    )) {
      const email = renderEmail(kind, sampleData[kind])

      expect(email.subject).toContain("PLACEHOLDER")
      expect(email.text).toContain("PLACEHOLDER")
      expect(email.html).toContain("PLACEHOLDER")
    }
  })
})

describe("the invoice to the client", () => {
  it("sends the FO's own message with the invoice PDF, and a reminder still a placeholder", () => {
    const email = renderEmail(
      "invoice_transmittal",
      sampleData.invoice_transmittal
    )

    expect(email.text).toBe(sampleData.invoice_transmittal.body)
    expect(email.attachments?.[0]?.filename).toBe(
      "IMHO_INV26_002_AsanteMills.pdf"
    )

    const reminder = renderEmail(
      "invoice_reminder",
      sampleData.invoice_reminder
    )

    expect(reminder.subject).toBe(
      "Reminder: IMHO GEN Invoice IMHO-INV26-002 - Boiler"
    )
    expect(reminder.text).toContain("PLACEHOLDER")
    expect(reminder.text).toContain("09/12/2026")
  })
})

describe("the receipt to the client", () => {
  it("sends the FO's own message with the receipt PDF", () => {
    const email = renderEmail(
      "receipt_transmittal",
      sampleData.receipt_transmittal
    )

    expect(email.subject).toBe(sampleData.receipt_transmittal.subject)
    expect(email.text).toBe(sampleData.receipt_transmittal.body)
    expect(email.attachments?.[0]?.filename).toBe(
      "IMHO_REC26_002_AsanteMills.pdf"
    )
  })
})

describe("the draft contract to the client", () => {
  it("sends the CA's own subject and text, with the PDF attached as bytes", () => {
    const email = renderEmail(
      "contract_transmittal",
      sampleData.contract_transmittal
    )

    expect(email.subject).toBe(sampleData.contract_transmittal.subject)
    expect(email.text).toBe(sampleData.contract_transmittal.body)
    expect(email.attachments).toEqual([
      {
        filename: "draft.pdf",
        content: "JVBERi0=",
        contentType: "application/pdf",
        encoding: "base64",
      },
    ])
  })

  it("follows up with a reminder whose wording is still a placeholder", () => {
    const email = renderEmail(
      "transmittal_follow_up",
      sampleData.transmittal_follow_up
    )

    expect(email.subject).toBe(
      "Re: IMHO GEN Engineering Services Agreement - Boiler"
    )
    expect(email.text).toContain("Dear Ama")
    expect(email.text).toContain("PLACEHOLDER")
  })
})

describe("the acknowledgement", () => {
  it("sends the OM's own subject and text, unchanged, one paragraph per blank line", () => {
    const email = renderEmail("acknowledgement", {
      subject: "Acknowledgement of Boiler request",
      body: "Dear Ama,\n\nWe received it <today>.\nThanks.",
    })

    expect(email.subject).toBe("Acknowledgement of Boiler request")
    expect(email.text).toBe("Dear Ama,\n\nWe received it <today>.\nThanks.")
    expect(email.html).toContain("<p>Dear Ama,</p>")
    expect(email.html).toContain(
      "<p>We received it &lt;today&gt;.<br>Thanks.</p>"
    )
  })

  it("copies the CC addresses, and refuses a bad one before anything is written", async () => {
    const transport = createFakeTransport()

    await sendEmail(
      database,
      {
        to: "client@example.com",
        cc: ["om@example.com", "pm@example.com"],
        kind: "acknowledgement",
        data: sampleData.acknowledgement,
        key: "acknowledgement:cc",
      },
      transport
    )

    expect(transport.sent[0]!.cc).toEqual(["om@example.com", "pm@example.com"])

    await expect(
      sendEmail(
        database,
        {
          to: "client@example.com",
          cc: ["not an email"],
          kind: "acknowledgement",
          data: sampleData.acknowledgement,
          key: "acknowledgement:bad-cc",
        },
        transport
      )
    ).rejects.toThrow()
    expect(transport.sent).toHaveLength(1)
  })
})

describe("getTransport", () => {
  it("uses the fake when the Resend key is not set, and nothing leaves the machine", async () => {
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("VERCEL_ENV", "")

    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)

    expect(getTransport().name).toBe("fake")

    const row = await sendEmail(database, {
      to: "it@example.com",
      kind: "new_request",
      data: sampleData.new_request,
      key: "new_request:no-key",
    })

    expect(row.status).toBe("sent")
    expect(fetch).not.toHaveBeenCalled()
  })

  it("fails every send in production when the Resend key is not set", async () => {
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("VERCEL_ENV", "production")

    expect(getTransport().name).toBe("missing-key")

    const row = await sendEmail(database, {
      to: "it@example.com",
      kind: "new_request",
      data: sampleData.new_request,
      key: "new_request:production-no-key",
    })

    expect(row).toMatchObject({
      status: "failed",
      error: "RESEND_API_KEY is not set",
    })
  })

  it("uses Resend when the key is set", () => {
    vi.stubEnv("RESEND_API_KEY", "test-key")

    expect(getTransport().name).toBe("resend")
  })
})

// What the email service last saw of an email, as the delivery check reads it
// (RDP-151). An opened or clicked email was delivered first. An email that
// could not reach the address counts as a bounce, so the PM can fix it.
describe("the delivery answer", () => {
  it.each([
    ["delivered", "delivered"],
    ["opened", "delivered"],
    ["clicked", "delivered"],
    ["bounced", "bounced"],
    ["suppressed", "bounced"],
    ["failed", "bounced"],
    ["complained", "complained"],
    ["sent", "sent"],
    ["queued", "sent"],
    ["scheduled", "sent"],
    ["delivery_delayed", "sent"],
  ] as const)("reads %s as %s", (event, answer) => {
    expect(deliveryOf(event)).toBe(answer)
  })

  it("asks Resend when the key is set", () => {
    vi.stubEnv("RESEND_API_KEY", "test-key")

    expect(getLookup().name).toBe("resend")
  })

  // Local development sends nothing, so its emails count as delivered and
  // the tools after D1.4 open.
  it("asks nobody without a key, and calls every email delivered", async () => {
    vi.stubEnv("RESEND_API_KEY", "")

    const lookup = getLookup()

    expect(lookup.name).toBe("fake")
    await expect(lookup.status("fake-1")).resolves.toBe("delivered")
  })
})

describe("secrets", () => {
  function sourceFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name)

      if (entry.isDirectory()) {
        return sourceFiles(path)
      }

      return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
        ? [path]
        : []
    })
  }

  it("writes no key and no address in the code", () => {
    const files = sourceFiles(join(process.cwd(), "server/email"))

    expect(files.length).toBeGreaterThan(0)

    for (const file of files) {
      const source = readFileSync(file, "utf8")

      expect(source, file).not.toMatch(/re_[A-Za-z0-9_]{10,}/)
      expect(source, file).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
    }
  })
})
