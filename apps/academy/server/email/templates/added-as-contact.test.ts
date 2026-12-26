import { expect, it } from "vitest"

import { addedAsContact } from "./added-as-contact"

const data = {
  name: "Prof. Akua Sarpong",
  group: "Mechanical at KNUST",
  hasAccount: false,
  link: "http://localhost:3001/sign-up",
}

it("says what they confirm supervisors for, and how to start without an account", () => {
  const email = addedAsContact(data)

  expect(email.subject).toBe(
    "You now confirm supervisors for Mechanical at KNUST"
  )
  expect(email.text.replaceAll("\n\n", " ")).toBe(
    "Hello Prof. Akua Sarpong, IMHOGEN added you as a contact in IMHOGEN Academy. You now confirm supervisors for Mechanical at KNUST. Create an account with this email address to start. Create your account: http://localhost:3001/sign-up"
  )
})

it("tells someone with an account to sign in, with nothing in it read as markup", () => {
  const email = addedAsContact({ ...data, name: "<b>A</b>", hasAccount: true })

  expect(email.text).toContain("Sign in with this email address")
  expect(email.html).not.toContain("<b>")
})
