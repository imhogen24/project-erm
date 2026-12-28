// A box's title as the screen shows it: in sentence case, without the
// sheet's step code. The sheet's titles mix ALL CAPS ("EVALUATION
// CRITERIA"), codes ("P4 — Establish the TS(s)-Organ Structure") and title
// case ("Review Comments"); on screen each reads "Evaluation criteria",
// "Establish the TS(s)-organ structure", "Review comments".
//
// A word of two capitals or more is an acronym and stays (TS, SID, TS(s)),
// unless the whole title is in capitals, where there is no telling; a word
// with a digit (2.0, P2) and a single letter (Concept A) stay too, and so does a
// person's name, and an acronym written with a small letter in it.
const names = new Set(["Pasteur's", "Pugh", "PoC"])

export function headingOf(text: string): string {
  const bare = text.replace(/^P\d+(?:\.\d+)*[a-z]?\s+—\s+/, "")
  const shouting = !/[a-z]/.test(bare)

  const words = bare.split(/([\s\-/]+)/).map((word, index) => {
    if (
      index % 2 === 1 ||
      /\d/.test(word) ||
      word.length < 2 ||
      names.has(word)
    ) {
      return word
    }

    if (shouting) {
      return word.toLowerCase()
    }

    // Title case ("Comments") goes down; an acronym ("TS", "TS(s)") stays.
    return /^[A-Z][a-z]/.test(word) ? word.toLowerCase() : word
  })

  // The first word starts with a capital, after any number ("2.0 Context").
  return words.join("").replace(/[A-Za-z]/, (first) => first.toUpperCase())
}
