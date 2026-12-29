const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Whether a text has one of the words as a whole, in any case.
export const hasRefusedWord = (
  text: string,
  words: readonly string[]
): boolean =>
  words.some((word) =>
    new RegExp(
      `(?<![\\p{L}\\p{N}_])${escaped(word)}(?![\\p{L}\\p{N}_])`,
      "iu"
    ).test(text)
  )
