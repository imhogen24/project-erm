import { randomBytes } from "node:crypto"

// The small letters and digits without 0, 1, l and o, which are easily misread: 32.
const CHARACTERS = "abcdefghijkmnpqrstuvwxyz23456789"

const LENGTH = 12

const codePattern = new RegExp(`^[${CHARACTERS}]{${LENGTH}}$`)

export const isPortfolioCode = (text: string) => codePattern.test(text)

// The end of a portfolio page's address, from the server's secure random source. It
// says nothing of the project, and nobody can guess the next one. A byte has 256
// values, so each of the 32 characters is equally likely.
export const newPortfolioCode = () =>
  Array.from(
    randomBytes(LENGTH),
    (byte) => CHARACTERS[byte % CHARACTERS.length]
  ).join("")
