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

// A series of readings: three or more groups of exactly three digits with one space
// between them, and no zero in front. "24 123 4567" and "233241234567" are none.
const readings = /^[1-9]\d{2}(?: \d{3}){2,}$/

// The unit that follows readings, in its exact spelling: "G. Mensah" is no gram and "Ma
// Afia" no milliampere. Pa, bar and min are left out, as they are names or words too. A
// unit with a full stop and a word after it may be somebody's initial.
const unitAfter =
  /^ ?(?:(?:kg|g|mg|lbs?|rpm|cycles?|mm|cm|km|ft|ms|mins|hrs?|Hz|kHz|MHz|GHz|kPa|MPa|GPa|psi|kN|kW|MW|kJ|MJ|mV|mA|ml|mL|deg)(?![\p{L}\p{N}])|%)(?!\s*\.\s*\p{L})/u

// Whatever libphonenumber-js finds is a phone number, unless its own shape is that of
// readings and a unit follows. What follows never decides alone.
const isPhoneMatch = (text: string, startsAt: number, endsAt: number) =>
  !(
    readings.test(text.slice(startsAt, endsAt)) &&
    unitAfter.test(text.slice(endsAt))
  )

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
