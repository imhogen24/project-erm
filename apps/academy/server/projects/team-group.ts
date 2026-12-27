import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq } from "drizzle-orm"

import {
  personProfiles,
  supervisorGroups,
  type ProjectDetails,
} from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import { groupShortName } from "@/lib/groups"

export type TeamGroups = { departments: string[]; associations: string[] }

const kindFor = {
  university_course: "department",
  student_association: "association",
} as const

const allGroups = (database: Reader) =>
  database
    .select()
    .from(supervisorGroups)
    .orderBy(
      asc(supervisorGroups.department),
      asc(supervisorGroups.name),
      asc(supervisorGroups.university)
    )

// The names the project form lists: "Mechanical, KNUST".
export async function listTeamGroups(database: Reader): Promise<TeamGroups> {
  const groups = await allGroups(database)

  const named = (kind: (typeof groups)[number]["kind"]) =>
    groups.flatMap((group) =>
      group.kind === kind ? [groupShortName(group)] : []
    )

  return {
    departments: named("department"),
    associations: named("association"),
  }
}

// The department in the student's own profile, when Academy lists it.
export async function ownDepartment(
  database: Reader,
  personId: string
): Promise<string | undefined> {
  const [profile] = await database
    .select()
    .from(personProfiles)
    .where(eq(personProfiles.personId, personId))

  const own = (await allGroups(database)).find(
    (group) =>
      group.kind === "department" &&
      group.department === profile?.department &&
      group.university?.toLowerCase() === profile?.university.toLowerCase()
  )

  return own && groupShortName(own)
}

export type TeamGroup = Pick<ProjectDetails, "groupId" | "groupName">

// The department's or association's name as the form shows it.
export async function groupShown(
  database: Reader,
  { groupId, groupName }: TeamGroup
): Promise<string> {
  if (!groupId) {
    return groupName ?? ""
  }

  const [group] = await database
    .select()
    .from(supervisorGroups)
    .where(eq(supervisorGroups.id, groupId))

  return groupShortName(group!)
}

// What is stored for a name from the form: the group's id when Academy lists
// it, whether it was picked or typed, and otherwise the text.
export async function groupStored(
  database: Reader,
  teamKind: TeamKind,
  name: string | null
): Promise<TeamGroup> {
  if (teamKind === "independent" || name === null) {
    return { groupId: null, groupName: null }
  }

  const listed = (await allGroups(database)).find(
    (group) =>
      group.kind === kindFor[teamKind] &&
      groupShortName(group).toLowerCase() === name.toLowerCase()
  )

  return listed
    ? { groupId: listed.id, groupName: null }
    : { groupId: null, groupName: name }
}
