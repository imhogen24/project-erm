// A text a person wrote as a sentence: it ends in one mark, whether or not they typed it.
export const sentence = (text: string): string => {
  const trimmed = text.trim()

  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}
