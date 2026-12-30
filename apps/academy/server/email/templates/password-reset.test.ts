import { expect, it } from "vitest"

import { passwordReset } from "./password-reset"

it("says what the issue says, then gives the link", () => {
  const link = "http://localhost:3001/reset-password?token=a&b=c"
  const email = passwordReset({ name: "Ama Owusu", link })

  expect(email.subject).toBe("Choose a new password")
  expect(email.text.replaceAll("\n\n", " ")).toBe(
    `Hello Ama Owusu, Somebody asked for a new password for your IMHOGEN Academy account. The link works once, for 30 minutes. If it was not you, ignore this email. Your password stays as it is. Choose a new password: ${link}`
  )
  expect(email.html).toContain(
    `<a href="${link.replace("&", "&amp;")}">Choose a new password</a>`
  )
})

it("keeps a name from adding markup to the email", () => {
  const { html } = passwordReset({
    name: '<a href="https://bad.example">Click</a>',
    link: "http://localhost:3001",
  })

  expect(html).not.toContain('<a href="https://bad.example">')
})
