// Two long texts are cut after a few lines where they are shown, so what differs may
// be out of sight. Texts that start the same are shown from a few words before their
// first difference.
const LEAD = 20

export function fromTheDifference(values: { was: string; now: string }) {
  const { was, now } = values
  let same = 0

  while (same < Math.min(was.length, now.length) && was[same] === now[same]) {
    same += 1
  }

  // Never in the middle of a word.
  const start = was.slice(0, Math.max(0, same - LEAD)).lastIndexOf(" ") + 1

  // The difference is near the start, so both are shown whole.
  if (start <= LEAD) {
    return values
  }

  const cut = (text: string) => `… ${text.slice(start)}`

  return { was: cut(was), now: cut(now) }
}
