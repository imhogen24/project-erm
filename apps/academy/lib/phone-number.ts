// The full data. The smaller sets leave out most countries' own digit rules, so
// with them a number is hardly checked beyond its length.
import parsePhoneNumber from "libphonenumber-js/max"

// The form the database checks too (person_profiles_phone_form).
const storedForm = /^\+[1-9][0-9]{1,14}$/

// A phone number in its one stored form, a plus sign and digits only, so two
// spellings of a number match: "+233 24 123 4567", "00233 24 123 4567" and
// "+233 (0)24 123 4567" are all +233241234567. Nothing for one without a
// country code, or that is not a number its country gives out. Only checking
// the length is not enough: Ghana also has shorter numbers, so a mobile number
// with a digit missing would pass.
export function phoneNumber(typed: string): string | undefined {
  const plain = typed
    // Marks nobody sees, such as the text direction copied from another app.
    .replace(/\p{Cf}/gu, "")
    .trim()
    // "(+233) 24 123 4567" and "(00233) 24 123 4567".
    .replace(/^\(\s*((?:\+|00)\s*\d+)\s*\)/, "$1")
    .replace(/^00/, "+")

  const parsed = parsePhoneNumber(plain, {
    // Only a number, not the first one found in some text.
    extract: false,
  })

  return parsed?.isValid() && storedForm.test(parsed.number)
    ? parsed.number
    : undefined
}
