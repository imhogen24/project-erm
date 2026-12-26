// The inbox an address reaches, to compare two addresses: upper and lower case
// are the same, and so is a tag after a plus sign, so Ama+sup@x.example is
// ama@x.example.
export function inboxOf(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/^([^+@]+)\+[^@]*@/, "$1@")
}

// Whether the part after the @ is exactly one of a department's domains. A
// longer one, such as st.university.example, is not: many universities give
// those to students. Only shown to the contact; it never confirms anyone.
export function isUniversityEmail(
  email: string,
  domains: readonly string[]
): boolean {
  const domain = email.trim().toLowerCase().split("@").at(-1)

  return domains.some((each) => each.toLowerCase() === domain)
}
