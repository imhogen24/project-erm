import { randomInt } from "node:crypto"

import { CODE_CHARACTERS, CODE_LENGTH } from "@/lib/vouchers"

// A new code from the server's secure random source. It says nothing of its
// department, as a code that does can be guessed.
export const makeCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]
  ).join("")
