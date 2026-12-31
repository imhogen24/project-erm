import { contact, EMAIL_HREF } from "@/lib/contact"
import { ghsText } from "@/lib/closing-fee"

// What a page of text of the public website is made of. Each page has its own file beside
// this one, and components/website/text-page.tsx draws them all.

export type TextLink = { text: string; href: string }

// A paragraph, with its links in place.
export type Words = string | (string | TextLink)[]

export type TextTable = {
  label: string
  columns: readonly string[]
  // The first cell names its row.
  rows: readonly (readonly string[])[]
}

export type TextBlock =
  | Words
  // Names with what is said of each.
  | { facts: readonly { name: string; says: Words }[] }
  | { table: TextTable }

export type TextPart = {
  // Its address on the page. People share it, so it stays when the title changes.
  id: string
  title: string
  blocks: readonly TextBlock[]
}

export type TextSection = TextPart & {
  // Smaller parts with an address of their own, such as the questions of a group.
  parts?: readonly TextPart[]
}

export type TextPageContent = {
  path: string
  title: string
  // Under the title, in grey.
  second?: string
  // What the browser's tab and a search engine say.
  headTitle: string
  description: string
  // The day a policy took effect, such as "2026-12-31".
  inEffectFrom?: string
  intro: readonly TextBlock[]
  // Numbered as in the document.
  isNumbered?: boolean
  sections: readonly TextSection[]
}

// Last on every page of text.
export const contactSection: TextSection = {
  id: "contact",
  title: "Contact",
  blocks: [
    [{ text: contact.email, href: EMAIL_HREF }],
    `${contact.company}, ${contact.address}`,
  ],
}

export const emailLink: TextLink = { text: contact.email, href: EMAIL_HREF }

// No line ends between GHS and the number.
export const priceText = (amount: number) =>
  ghsText(amount).replace(" ", "\u00a0")

// No line ends between a number and the word it counts, as in "7 phases".
export const numbersKept = (words: string) =>
  words.replace(/(\d) (?=[a-z])/g, "$1\u00a0")

// "31 December 2026".
export const longDay = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day))

// "Capstone Pro (GHS 400 for 16 weeks, GHS 700 for 32 weeks)".
export const listText = (all: readonly string[], last = "and") =>
  all.length < 2
    ? all.join("")
    : `${all.slice(0, -1).join(", ")} ${last} ${all.at(-1)}`
