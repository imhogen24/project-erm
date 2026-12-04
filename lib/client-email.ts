// An email IMHOGEN sent the client, as the client's screen shows it. The
// server works it out from the tool's record (server/records/client-email).

export type Attachment = {
  label: string
  name: string
  href: string
  downloadHref: string
}

export type ClientEmail = {
  subject: string
  // The sender's name, without the company.
  from: string | null
  sentAt: string
  body: string
  facts: { label: string; value: string }[]
  attachments: Attachment[]
}
