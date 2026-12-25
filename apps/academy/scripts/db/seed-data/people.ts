// The seeded people. Their addresses end in .example, a reserved ending that
// never receives mail. Whether someone is a student or a lecturer is not
// stored yet, so `who` is only for the accounts doc.
export const seedPeople = [
  {
    name: "Kwaku Boateng",
    email: "student.lead@university.example",
    who: "Student",
  },
  {
    name: "Esi Mansah",
    email: "design.lead@university.example",
    who: "Student",
  },
  {
    name: "Dr. K. Mensah-Bonsu",
    email: "supervisor.cl3@university.example",
    who: "Lecturer",
  },
] as const

export const SEED_PASSWORD = "password"
