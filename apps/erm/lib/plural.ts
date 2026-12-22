// The plural of a record's noun, such as Shifts or Batches.
export function plural(noun: string): string {
  return /(s|sh|ch|x|z)$/i.test(noun) ? `${noun}es` : `${noun}s`
}
