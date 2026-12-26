import parsePhoneNumber from "libphonenumber-js/min"

// A phone number in its one stored form, a plus sign and digits only, so two
// spellings of a number match: "+233 24 123 4567", "00233 24 123 4567" and
// "+233 (0)24 123 4567" are all +233241234567. Nothing for one without a
// country code, or with too many or too few digits for its country.
export function phoneNumber(typed: string): string | undefined {
  const parsed = parsePhoneNumber(typed.trim().replace(/^00/, "+"), {
    // Only a number, not the first one found in some text.
    extract: false,
  })

  return parsed?.isPossible() ? parsed.number : undefined
}
