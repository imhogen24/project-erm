// A text cell shown with its first word in bold, such as the action word
// of P3b.1's function names: "Position" of "Position Meat". The stored text
// stays plain; only the table, its View and the PDF set the word in bold.

// The text split into its first word and the rest, the space before the
// rest kept with it, such as ["Position", " Meat"]. Text with no word has
// no first word.
export function firstWordOf(text: string): { first: string; rest: string } {
  const trimmed = text.trim()
  const match = /^(\S+)([\s\S]*)$/.exec(trimmed)

  return match
    ? { first: match[1]!, rest: match[2]! }
    : { first: "", rest: trimmed }
}
