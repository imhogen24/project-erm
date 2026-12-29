import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import { findPhoneNumbersInText } from "libphonenumber-js/max"

// What of approved work never goes to the AI: who signed, and any cell that holds a
// person, an email address or a phone number.

// The columns in which a team types who somebody is. Their type says only that they hold
// text. The roles of a team, such as PL, are no person.
export const typedPeople: ReadonlySet<string> = new Set([
  "03A-P1.2:observations.witness",
  "03G-P7.3:corrections.reviewer",
  "04B-P2.2:sources.origin",
  "04C-P3.2:sources.author",
])

export function isPrivateField(
  toolId: string,
  field: Field | Column,
  table?: string
): boolean {
  return (
    field.type === "signature" ||
    field.type === "email" ||
    (field.type === "select" && field.optionsFromPeople !== undefined) ||
    ("key" in field &&
      typedPeople.has(
        `${toolId}:${table === undefined ? "" : `${table}.`}${field.key}`
      ))
  )
}

const email = /[^\s@]+@[^\s@]+\.[^\s@]+/

// A phone number starts with 0, +, or Ghana's 233 in a phone grouping, and is not a
// series of readings followed by a unit (such as "233 244 255 266 kg").
const ghanaCountry = /^233[\s-]?(?:\d{9}|\d{2}[\s-]?\d{3}[\s-]?\d{4})$/

const unitAfter =
  /^\s*(?:kg|g|mg|lb|rpm|cycles?|mm|cm|m|km|in|ft|s|ms|min|hr|h|hz|khz|mhz|pa|kpa|mpa|gpa|bar|psi|n|kn|w|kw|mw|j|kj|mj|v|mv|a|ma|l|ml|%)\b/i

const isPhoneMatch = (text: string, startsAt: number, endsAt: number) => {
  const matched = text.slice(startsAt, endsAt)

  return (
    (matched.startsWith("0") ||
      matched.startsWith("+") ||
      ghanaCountry.test(matched)) &&
    !unitAfter.test(text.slice(endsAt))
  )
}

// A national number is read as one of Ghana. A shorter run of digits is a measurement.
const hasPhone = (text: string) =>
  (text.match(/\d/g)?.length ?? 0) >= 9 &&
  findPhoneNumbersInText(text, "GH").some(({ startsAt, endsAt }) =>
    isPhoneMatch(text, startsAt, endsAt)
  )

const spaced = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `

// Whether a text holds an email address, a phone number or the full name of one of
// these people. One word alone is no full name: "Grace" is also a word.
export const privateIn = (people: readonly string[]) => {
  const names = people.flatMap((person) => {
    const name = spaced(person)

    return name.trim().includes(" ") ? [name] : []
  })

  return (text: string): boolean => {
    if (email.test(text) || hasPhone(text)) {
      return true
    }

    const said = spaced(text)

    return names.some((name) => said.includes(name))
  }
}
