import { expect, it } from "vitest"

import { passwordChanged } from "./password-changed"

it("says what the issue says, then gives the way to a new password", () => {
  const link = "http://localhost:3001/forgot-password"
  const email = passwordChanged({ name: "Ama Owusu", link })

  expect(email.subject).toBe("Your password was changed")
  expect(email.text.replaceAll("\n\n", " ")).toBe(
    `Hello Ama Owusu, The password of your IMHOGEN Academy account was changed, and all other devices were signed out. If it was not you, choose a new password now. Choose a new password: ${link}`
  )
  expect(email.html).toContain(`<a href="${link}">Choose a new password</a>`)
})

it("keeps a name from adding markup to the email", () => {
  const { html } = passwordChanged({
    name: '<a href="https://bad.example">Click</a>',
    link: "http://localhost:3001",
  })

  expect(html).not.toContain('<a href="https://bad.example">')
})
