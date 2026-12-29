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

// Unambiguous measurement units that can follow a spaced series of readings
// (such as "Runs: 233 244 255 266 kg" or "302 298 305 rpm"). Short ordinary words
// like "in" or "a" are never exempted.
const measurementUnitAfter =
  /^\s*(?:kg|g|mg|lb|lbs|rpm|cycles?|mm|cm|km|ft|ms|min|mins|hr|hrs|hz|khz|mhz|ghz|pa|kpa|mpa|gpa|bar|psi|kn|kw|mw|kj|mj|mv|ma|ml|deg|%)\b/i

// Everything libphonenumber-js finds is treated as a phone number unless it is clearly
// a measurement series. Leading brackets are stripped; a number starting with 0 or + is
// always a phone number regardless of what follows.
const isPhoneMatch = (text: string, startsAt: number, endsAt: number) => {
  const matched = text.slice(startsAt, endsAt).replace(/^[([{\s]+/, "")

  if (matched.startsWith("0") || matched.startsWith("+")) {
    return true
  }

  return !measurementUnitAfter.test(text.slice(endsAt))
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
