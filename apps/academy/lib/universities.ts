// The universities and organizations the setup form lists. To add one, add a
// line: nothing else changes. A name that is not here can still be typed.
type University = {
  // Its initials, when it has some people know it by.
  short?: string
  name: string
}

export const universities: University[] = [
  { short: "KNUST", name: "Kwame Nkrumah Univ. of Science & Tech" },
  { name: "External Engineering Team" },
]

// The name as it is stored: "KNUST — Kwame Nkrumah Univ. of Science & Tech".
export function universityName({ short, name }: University): string {
  return short ? `${short} — ${name}` : name
}
