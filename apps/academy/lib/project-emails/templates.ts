import { placeholdersIn } from "@imhogen/engine/tools/placeholders"

import {
  emailTemplateKeys,
  type EmailTemplateKey,
} from "@/db/project-email-lists"

// The ready texts of the official emails, word for word, and the markers in them. The app
// fills four markers (appMarkers). People replace every other one by hand.
export const appMarkers = [
  "Recipient name",
  "Our team",
  "Project title",
  "Sender name",
] as const

export type AppMarker = (typeof appMarkers)[number]

export type EmailTemplate = { name: string; subject: string; message: string }

// The parts every template but Blank email shares, each a paragraph of its own.
const letter = (...paragraphs: string[]) =>
  [
    "Dear [Recipient name],",
    'We are [Our team], working on the project "[Project title]".',
    ...paragraphs,
    "Yours sincerely,\n[Sender name]\n[Project title]",
  ].join("\n\n")

export const emailTemplates: Record<EmailTemplateKey, EmailTemplate> = {
  visit: {
    name: "Request a visit",
    subject: "Request to visit [Place]",
    message: letter(
      "We would like to visit [Place] on [Date], to see [What you want to see]. The visit would take about [Length], and [Number] of us would come.",
      "Please let us know if this date suits you, and what safety rules or protective equipment we should prepare for."
    ),
  },
  information: {
    name: "Ask for information",
    subject: "Request for information: [Topic]",
    message: letter(
      "For our work we need information on [Topic]: [What you need to know].",
      "We will use it only for this project and name you as the source, unless you ask us not to. An answer by [Date] would help us most."
    ),
  },
  quotation: {
    name: "Ask for a quotation",
    subject: "Request for a quotation: [Item]",
    message: letter(
      "Please send us a quotation for [Item], quantity [Quantity]. The attached documents give the details.",
      "Please include the price in Ghana cedis, the delivery time and how long the quotation is valid. We need it by [Date]."
    ),
  },
  workshop: {
    name: "Ask to use a lab or workshop",
    subject: "Request to use [Lab or workshop]",
    message: letter(
      "We ask for permission to use [Lab or workshop] on [Date], from [Start] to [End], for [Work to be done]. We need [Equipment].",
      "We will follow your safety rules and work under the supervision you require."
    ),
  },
  results: {
    name: "Share results",
    subject: "Results of our project: [Project title]",
    message: letter(
      "Please find attached [What is attached]. The main result is: [Main result].",
      "We would be glad to have your comments by [Date]."
    ),
  },
  thanks: {
    name: "Say thank you",
    subject: "Thank you for [What they did]",
    message: letter(
      "Thank you for [What they did]. It helped us to [What it made possible].",
      "We will gladly share our results with you when the project is finished."
    ),
  },
  blank: { name: "Blank email", subject: "", message: "" },
}

// For the pick list. The name is what it shows, as the value is only a key.
export const templateOptions = emailTemplateKeys.map((value) => ({
  value,
  label: emailTemplates[value].name,
  name: emailTemplates[value].name,
}))

// Kept from earlier template text so existing drafts still ask for it.
const keptMarkers = ["Details"] as const

// Every marker of the list. Other text in brackets, such as "[1]", is the team's own.
export const emailMarkers: ReadonlySet<string> = new Set([
  ...appMarkers,
  ...keptMarkers,
  ...emailTemplateKeys.flatMap((key) =>
    placeholdersIn(
      `${emailTemplates[key].subject}\n${emailTemplates[key].message}`
    )
  ),
])
