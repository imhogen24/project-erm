// One option of a pick list with a search box (SearchSelect).
export type SearchOption = {
  // What is stored, and what the option is called in full.
  value: string
  // What the list shows, beside the mark.
  label: string
  // A short mark at the start, such as initials.
  mark?: string
  // What it is called, for a value that is no name, such as an ID. The value is then
  // never searched or read out.
  name?: string
  // A quiet second line, searched too, such as the words of a picked row.
  detail?: string
}

// What an option is called in full.
export const optionName = ({ value, name }: SearchOption) => name ?? value

// A name as it is kept: no spaces around it, and one between words.
export const tidy = (text: string) => text.trim().replace(/\s+/g, " ")

// Read the same whatever the case or the accents.
export const plain = (text: string) =>
  tidy(text)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

// Whether a text holds every word of a search, in any order. A word may be part
// of a longer one. `alsoCounts` lets a word the text does not hold count too.
export function holdsEveryWord(
  text: string,
  search: string,
  alsoCounts: (word: string) => boolean = () => false
): boolean {
  const held = plain(text)

  return plain(search)
    .split(" ")
    .every((word) => held.includes(word) || alsoCounts(word))
}

// The options that hold every word of a search, in any order, and whether the
// search is one of them written out, so it needs no option of its own.
export function matching(options: SearchOption[], search: string) {
  const wanted = plain(search)

  return {
    found: options.filter((option) =>
      holdsEveryWord(
        [
          optionName(option),
          option.label,
          option.mark ?? "",
          option.detail ?? "",
        ].join(" "),
        search
      )
    ),
    exact: options.some((option) =>
      [optionName(option), option.label, option.mark ?? ""].some(
        (name) => plain(name) === wanted
      )
    ),
  }
}
