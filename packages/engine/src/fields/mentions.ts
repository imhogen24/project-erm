// Who a comment mentions: @ and a full name, such as "@Abena Darkoa". The server
// works it out from the text when the comment is sent, and the screen marks the
// same places in one that was sent, so the two never differ.

const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")

// The same letters can be stored in two ways, such as é as one or as two.
const plain = (text: string) => text.normalize("NFC")

// @ at the start or after what is not a letter or digit, then one of the names,
// whatever its capitals, then the end or what is not a letter, digit or hyphen.
// The longest name comes first, so it counts when two fit.
function mentionOf(names: readonly string[]): RegExp | undefined {
  const known = [...new Set(names.map(plain))]
    .filter((name) => name.trim() !== "")
    .toSorted((one, other) => other.length - one.length)

  return known.length === 0
    ? undefined
    : new RegExp(
        `(?<![\\p{L}\\p{M}\\p{N}])@(?:${known.map(escaped).join("|")})(?![\\p{L}\\p{M}\\p{N}-])`,
        "giu"
      )
}

const isSame = (one: string, other: string) =>
  plain(one).toLowerCase() === plain(other).toLowerCase()

// The people the text mentions, each once. Two of the same name are both.
export function mentionedIn<Person extends { name: string }>(
  text: string,
  people: readonly Person[]
): Person[] {
  const pattern = mentionOf(people.map(({ name }) => name))

  const found = pattern
    ? [...plain(text).matchAll(pattern)].map(([match]) => match.slice(1))
    : []

  return people.filter(({ name }) => found.some((each) => isSame(each, name)))
}

export type TextPart = { text: string; isMention: boolean }

// The text of a comment that was sent, cut where it mentions one of these names.
export function mentionParts(
  text: string,
  names: readonly string[]
): TextPart[] {
  const pattern = mentionOf(names)
  const whole = plain(text)
  const parts: TextPart[] = []
  let end = 0

  for (const match of pattern ? whole.matchAll(pattern) : []) {
    parts.push(
      { text: whole.slice(end, match.index), isMention: false },
      { text: match[0], isMention: true }
    )
    end = match.index + match[0].length
  }

  return [...parts, { text: whole.slice(end), isMention: false }].filter(
    (part) => part.text !== ""
  )
}

// What is typed after the last @ before the caret, while it may still become a
// mention: @ at the start or after a space, on the same line. `at` is its place.
export function openMention(
  text: string,
  caret: number
): { at: number; typed: string } | undefined {
  const match = /(?:^|\s)@((?:[^\s@][^@\n]*)?)$/.exec(text.slice(0, caret))
  const typed = match?.[1]

  return typed === undefined
    ? undefined
    : { at: caret - typed.length - 1, typed }
}
