// The numbers and the IDs of a text, so that what the AI wrote can be compared with the
// rows it names. It checks them whole and never what a sentence means.

export type Tokens = { numbers: ReadonlySet<string>; ids: ReadonlySet<string> }

// The part of a word up to its last piece with a digit: "DS-022" of "DS-022-based".
function idIn(word: string): string | undefined {
  const pieces = word.split("-")
  const last = pieces.findLastIndex((piece) => /\d/.test(piece))

  return last === -1
    ? undefined
    : pieces
        .slice(0, last + 1)
        .join("-")
        .toUpperCase()
}

// m² and m2 are one unit. The sign of a diameter is a letter to Unicode, and would make
// an ID of its number.
const plain = (text: string) =>
  text
    .replace(/(?<=\p{L})²/gu, "2")
    .replace(/(?<=\p{L})³/gu, "3")
    // CO₂ and CO2 are one name.
    .replace(/(?<=\p{L})[₀-₉]/gu, (each) => String(each.charCodeAt(0) - 0x2080))
    .replace(/[Øø⌀](?=\s*\d)/gu, " ")
    .replace(/\u2212/g, "-")
    // An en dash is a minus where nothing before it makes it a range, such as "to –5 °C".
    // After a number on its line it is a range, also when typed as "220 –240 V".
    .replace(/(?<=^|[\s([{<>=≤≥≈~])(?<!\d[^\S\n]*)\u2013(?=\.?\d)/gu, "-")

const words = /[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu

// With its sign, unless the line before it joins two numbers, such as 10-20.
const numbers =
  /(?:(?<![\p{L}\p{N})\]%])-)?(?:\d+(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?|(?<![\d.])\.\d+)/gu

// 1,150 is 1150, and 94.20 is 94.2. Kept as text, so a long one loses no digit.
function valueOf(written: string): string {
  const bare = written.replace(/,/g, "")
  const isNegative = bare.startsWith("-")
  const [whole = "", part = ""] = bare.replace("-", "").split(".")
  const digits = whole.replace(/^0+(?=\d)/, "") || "0"
  const rest = part.replace(/0+$/, "")
  const value = rest === "" ? digits : `${digits}.${rest}`

  return isNegative && value !== "0" ? `-${value}` : value
}

export function tokensOf(text: string): Tokens {
  const ids = new Set<string>()

  // A word that starts with a letter and has a digit is an ID, such as DS-022, P6.3 or
  // S355, and its digits are no number.
  const rest = plain(text).replace(words, (word) => {
    const id = /^\p{L}/u.test(word) ? idIn(word) : undefined

    if (id === undefined) {
      return word
    }

    ids.add(id)

    return " "
  })

  return {
    ids,
    numbers: new Set([
      ...[...rest.matchAll(numbers)].map(([written]) => valueOf(written)),
      // A digit of another script, or one such as ½, counts as it is written.
      ...(rest.match(/(?!\d)\p{N}/gu) ?? []),
    ]),
  }
}

export const idsIn = (text: string) => tokensOf(text).ids

// Whether a text is one ID and nothing else.
export function isId(text: string): boolean {
  const ids = idsIn(text)

  return ids.size === 1 && ids.has(text.trim().toUpperCase())
}

// Whether every number and every ID of a text is in one of the others.
export function isBackedBy(text: string, sources: readonly Tokens[]): boolean {
  const said = tokensOf(text)

  return (
    [...said.numbers].every((each) =>
      sources.some(({ numbers: held }) => held.has(each))
    ) && [...said.ids].every((each) => sources.some(({ ids }) => ids.has(each)))
  )
}
