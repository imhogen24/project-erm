// Instrument tags as ISA-5.1 writes them, such as PT-101, read out of what people type.
// Nothing here needs the server.

// The app's own IDs look like tags, but never are.
const OWN_IDS: ReadonlySet<string> = new Set([
  "CTL",
  "INT",
  "INS",
  "PID",
  "EQ",
  "UOP",
  "HAZ",
  "SIS",
])

const MOST_IN_A_RANGE = 50

// A tag with its short forms: IT-201/401 is two tags, HS-001..004 is four. Nothing that
// belongs to a longer word may touch a number on either side.
const written =
  /(?<![\p{L}\p{N}-])([A-Z]{1,5})-(\d{3,4}[A-Z]?)(?![\p{L}\p{N}-])((?:\/\d{3,4}[A-Z]?(?![\p{L}\p{N}-]))*)(?:\.\.(\d{3,4})(?![\p{L}\p{N}-]))?/gu

type Found = {
  // As it stands in the text.
  text: string
  tags: string[]
  // False for a range that goes down or is too long, of which only the start counts.
  isWhole: boolean
}

// The numbers after the first of a range, or nothing for one that does not count.
function restOfRange(first: string, last: string): string[] | undefined {
  const from = Number(first)
  const count = Number(last) - from + 1

  return /^\d+$/.test(first) && count > 1 && count <= MOST_IN_A_RANGE
    ? Array.from({ length: count - 1 }, (_, index) =>
        String(from + index + 1).padStart(first.length, "0")
      )
    : undefined
}

function foundIn(text: string): Found[] {
  return [...text.matchAll(written)].flatMap(
    ([whole, letters = "", first = "", others = "", last]) => {
      if (OWN_IDS.has(letters)) {
        return []
      }

      const numbers = [first, ...others.split("/").filter(Boolean)]
      const range = last && restOfRange(numbers.at(-1)!, last)

      return [
        {
          text: whole,
          tags: [...numbers, ...(range || [])].map(
            (number) => `${letters}-${number}`
          ),
          isWhole: last === undefined || range !== undefined,
        },
      ]
    }
  )
}

// The tags a text names, each once, in the order they stand in it. Only capitals count.
export const tagsIn = (text: string): string[] => [
  ...new Set(foundIn(text).flatMap(({ tags }) => tags)),
]

// The one tag a cell holds, in capitals, or nothing when it holds anything else.
export function tagOf(text: string): string | undefined {
  const tag = text.trim().toUpperCase()
  const [found] = tagsIn(tag)

  return found === tag ? tag : undefined
}

// The tags of a list, where small letters count too.
export const listedTags = (text: string): string[] => tagsIn(text.toUpperCase())

// What stands in a list and is no tag, as it was typed.
export const notTagsIn = (text: string): string[] =>
  text.split(/[\s,;]+/).filter((word) => {
    if (word === "") {
      return false
    }

    const capitals = word.toUpperCase()
    const found = foundIn(capitals)

    const rest = found.reduce(
      (left, { text: tag }) => left.replace(tag, ""),
      capitals
    )

    return (
      found.length === 0 ||
      found.some(({ isWhole }) => !isWhole) ||
      !/^\/*$/.test(rest)
    )
  })
