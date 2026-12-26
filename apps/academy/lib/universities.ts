// The universities and organizations the setup form lists. To add one, add a
// line: nothing else changes. A name that is not here can still be typed.
type University = {
  // Its initials, when it has some people know it by.
  short?: string
  name: string
  // Set for an answer to "University / Organization" that is no university, so
  // it has no department to list.
  isTeam?: true
}

export const universities: University[] = [
  { short: "KNUST", name: "Kwame Nkrumah Univ. of Science & Tech" },
  { name: "External Engineering Team", isTeam: true },
]

// The name as it is stored: "KNUST — Kwame Nkrumah Univ. of Science & Tech".
export function universityName({ short, name }: University): string {
  return short ? `${short} — ${name}` : name
}

// A stored name as its initials when it is one listed above with some, such as
// "KNUST". Any other name stays whole.
export function shortUniversity(stored: string): string {
  return (
    universities.find((each) => universityName(each) === stored)?.short ??
    stored
  )
}

const optionsOf = (listed: University[]) =>
  listed.map((university) => ({
    value: universityName(university),
    label: university.name,
    mark: university.short,
  }))

// What a pick list offers (SearchSelect): everything above, or only the
// universities that can have a department.
export const universityOptions = optionsOf(universities)

export const departmentUniversityOptions = optionsOf(
  universities.filter(({ isTeam }) => !isTeam)
)

// Whether a name, listed or typed, is one of those that is no university.
export function isTeamName(name: string): boolean {
  return universities.some(
    (each) =>
      each.isTeam && universityName(each).toLowerCase() === name.toLowerCase()
  )
}
