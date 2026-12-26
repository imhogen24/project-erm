import { layout, type RenderedEmail } from "./html"

export type AddedAsContactData = {
  name: string
  // The department with its university, or the association.
  group: string
  hasAccount: boolean
  link: string
}

export const addedAsContactTitle = (group: string) =>
  `You now confirm supervisors for ${group}`

// Sent to a contact IMHOGEN's staff added. The link never signs them in: the
// email they are known by is how they get in.
export function addedAsContact(data: AddedAsContactData): RenderedEmail {
  // A name may end in a full stop of its own, such as "MechEng Student Assoc."
  const title = addedAsContactTitle(data.group).replace(/\.$/, "")

  const lines = [
    `Hello ${data.name},`,
    `IMHOGEN added you as a contact in IMHOGEN Academy. ${title}.`,
    data.hasAccount
      ? "Sign in with this email address to see the supervisors waiting for you."
      : "Create an account with this email address to start.",
  ]

  const linkText = data.hasAccount
    ? "Open the supervisors"
    : "Create your account"

  return {
    subject: addedAsContactTitle(data.group),
    text: [...lines, `${linkText}: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, linkText),
  }
}
