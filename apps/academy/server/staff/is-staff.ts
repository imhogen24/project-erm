import { companyRolesOf, type Reader } from "@imhogen/engine/permissions"

// Whether this person is one of IMHOGEN's staff, who run Academy.
export async function isStaff(
  database: Reader,
  personId: string
): Promise<boolean> {
  return (await companyRolesOf(database, personId)).includes("IMHOGEN")
}

// Whether this person is one of IMHOGEN's finance staff, who look after vouchers. It
// gives nothing of what `isStaff` gives, and one person may be both.
export async function isFinance(
  database: Reader,
  personId: string
): Promise<boolean> {
  return (await companyRolesOf(database, personId)).includes("Finance")
}

// Whether they are either. Neither is asked to set up an account or a workspace.
export async function isAnyStaff(
  database: Reader,
  personId: string
): Promise<boolean> {
  const roles = await companyRolesOf(database, personId)

  return roles.includes("IMHOGEN") || roles.includes("Finance")
}
