import { companyRolesOf, type Reader } from "@imhogen/engine/permissions"

// Whether this person is one of IMHOGEN's staff, who run Academy.
export async function isStaff(
  database: Reader,
  personId: string
): Promise<boolean> {
  return (await companyRolesOf(database, personId)).includes("IMHOGEN")
}
