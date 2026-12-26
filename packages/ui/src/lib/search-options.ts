// One option of a pick list with a search box (SearchSelect).
export type SearchOption = {
  // What is stored, and what the option is called in full.
  value: string
  // What the list shows, beside the mark.
  label: string
  // A short mark at the start, such as initials.
  mark?: string
}

// A name as it is kept: no spaces around it, and one between words.
export const tidy = (text: string) => text.trim().replace(/\s+/g, " ")

// Read the same whatever the case or the accents.
const plain = (text: string) =>
  tidy(text)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

// The options that hold every word of a search, in any order, and whether the
// search is one of them written out, so it needs no option of its own.
export function matching(options: SearchOption[], search: string) {
  const wanted = plain(search)
  const words = wanted.split(" ")

  return {
    found: options.filter(({ value, label, mark = "" }) => {
      const name = plain([value, label, mark].join(" "))

      return words.every((word) => name.includes(word))
    }),
    exact: options.some(({ value, label, mark = "" }) =>
      [value, label, mark].some((name) => plain(name) === wanted)
    ),
  }
}
