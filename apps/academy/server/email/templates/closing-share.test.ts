import { expect, it } from "vitest"

import { closingShareAsked, closingShareReminder } from "./closing-share"

const data = {
  name: "Maame Asiedu",
  project: "Grater <2>",
  share: "GHS 50",
  link: "http://localhost:3001/projects/1/closing-fee",
}

it("asks for a share, with the amount and the page", () => {
  const { subject, text, html } = closingShareAsked(data)

  expect(subject).toBe("Your share of the closing fee of Grater <2> is GHS 50")
  expect(text).toBe(
    `Hello Maame Asiedu,\n\nYour team splits the closing fee of Grater <2> equally. Your share is GHS 50. Pay it with Mobile Money or a card.\n\nOpen Closing fee: ${data.link}`
  )
  expect(html).toContain("Grater &lt;2&gt;")
})

it("reminds of a share that still waits", () => {
  const { subject, text } = closingShareReminder(data)

  expect(subject).toBe(
    "Your share of the closing fee of Grater <2> still waits"
  )
  expect(text).toContain("is not paid yet. It is GHS 50.")
  expect(text).toContain(
    "Your supervisor can give the final approval once the whole fee is paid."
  )
  expect(text).toContain(data.link)
})
