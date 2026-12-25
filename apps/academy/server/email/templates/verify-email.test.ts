import { expect, it } from "vitest"

import { verifyEmail } from "./verify-email"

it("says what the issue says, then gives the link", () => {
  const link =
    "http://localhost:3001/api/auth/verify-email?token=a&callbackURL=b"

  const email = verifyEmail({ name: "Kwaku Boateng", link })

  expect(email.subject).toBe("Confirm your email")
  expect(email.text.replaceAll("\n\n", " ")).toBe(
    `Hello Kwaku Boateng, Confirm your email to finish making your IMHOGEN Academy account. If you did not sign up, ignore this email. Confirm it: ${link}`
  )
  expect(email.html).toContain(`href="${link.replace("&", "&amp;")}"`)
})

it("keeps a name from adding markup to the email", () => {
  const { html } = verifyEmail({
    name: '<a href="https://bad.example">Click</a>',
    link: "http://localhost:3001",
  })

  expect(html).not.toContain('<a href="https://bad.example">')
})
