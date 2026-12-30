// What a Boolean search string is made of, for telling whether another one only adds words
// to it. Pure.

const QUOTED = /"([^"]*)"/g

const OPERATORS = new Set(["and", "or", "not"])

const plain = (text: string) =>
  text.replace(/[“”„]/g, '"').replace(/\s+/g, " ").trim().toLowerCase()

function wordsOf(search: string) {
  const text = plain(search)

  return {
    quoted: new Set(
      [...text.matchAll(QUOTED)].map(([, words = ""]) => words.trim())
    ),
    loose: new Set(
      (text.replace(QUOTED, " ").match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (word) => !OPERATORS.has(word)
      )
    ),
  }
}

// Whether every bracket and every quotation mark closes. A bracket in quotes is text.
export function isClosedSearch(search: string): boolean {
  const text = plain(search)

  if ((text.split('"').length - 1) % 2 !== 0) {
    return false
  }

  let open = 0

  for (const sign of text.replace(QUOTED, " ")) {
    if (sign === "(") {
      open += 1
    } else if (sign === ")") {
      open -= 1
    }

    if (open < 0) {
      return false
    }
  }

  return open === 0
}

// Whether a search has all the words of the one before, quoted ones as they were.
export function keepsSearchWords(before: string, after: string): boolean {
  const was = wordsOf(before)
  const is = wordsOf(after)

  return (
    [...was.quoted].every((words) => is.quoted.has(words)) &&
    [...was.loose].every((word) => is.loose.has(word))
  )
}
