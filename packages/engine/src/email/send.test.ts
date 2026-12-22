import { describe, expect, it } from "vitest"

import {
  createFakeTransport,
  deliveryOf,
  isReservedAddress,
  lookupFor,
  transportFor,
} from "./send"

// What the email service last saw of an email, as the delivery check reads it
// (RDP-151). An opened or clicked email was delivered first. An email that
// could not reach the address counts as a bounce, so it can be corrected.
describe("the delivery answer", () => {
  it.each([
    ["delivered", "delivered"],
    ["opened", "delivered"],
    ["clicked", "delivered"],
    ["bounced", "bounced"],
    ["suppressed", "bounced"],
    ["failed", "bounced"],
    ["canceled", "bounced"],
    ["complained", "complained"],
    ["sent", "sent"],
    ["queued", "sent"],
    ["scheduled", "sent"],
    ["delivery_delayed", "sent"],
  ] as const)("reads %s as %s", (event, answer) => {
    expect(deliveryOf(event)).toBe(answer)
  })
})

describe("reserved test addresses", () => {
  it.each([
    "it@imhogen.test",
    "client@acme.example",
    "pm@erm.invalid",
    "dev@box.localhost",
    "it@example.com",
    "IT@EXAMPLE.ORG",
  ])("keeps %s from the real provider", (address) => {
    expect(isReservedAddress(address)).toBe(true)
  })

  it.each(["kofi@imhogen.com", "ama@example.co", "it@testing.com"])(
    "hands %s to the real provider",
    (address) => {
      expect(isReservedAddress(address)).toBe(false)
    }
  )
})

describe("choosing the sender", () => {
  it("uses Resend with a key", () => {
    expect(
      transportFor({ resendApiKey: "test-key", production: true }).name
    ).toBe("resend")
    expect(
      lookupFor({ resendApiKey: "test-key", production: false }).name
    ).toBe("resend")
  })

  it("sends nothing without a key outside production, and calls it delivered", async () => {
    expect(transportFor({ production: false }).name).toBe("fake")

    const lookup = lookupFor({ production: false })

    expect(lookup.name).toBe("fake")
    await expect(lookup.status("fake-1")).resolves.toBe("delivered")
  })

  it("fails every send in production without a key", async () => {
    const transport = transportFor({ production: true })

    expect(transport.name).toBe("missing-key")
    await expect(
      transport.send(
        { from: "a@b.test", to: "c@d.test", subject: "", text: "", html: "" },
        { idempotencyKey: "k" }
      )
    ).rejects.toThrow("RESEND_API_KEY is not set")
  })

  it("keeps what a fake was asked to send", async () => {
    const transport = createFakeTransport()

    const message = {
      from: "noreply@erm.test",
      to: "it@erm.test",
      subject: "Hello",
      text: "Hi",
      html: "<p>Hi</p>",
    }

    const { id } = await transport.send(message, { idempotencyKey: "k" })

    expect(id).toMatch(/^fake-/)
    expect(transport.sent).toEqual([message])
  })
})
