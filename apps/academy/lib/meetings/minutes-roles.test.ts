import { expect, it } from "vitest"

import { minutesRolesOf } from "./minutes-roles"

const LEADER = "leader"

const SUPERVISOR = "supervisor"

// In the order of the minutes, as the app gives them.
const FIRST = "first student"

const SECOND = "second student"

it.each([
  [LEADER, true, false, LEADER, LEADER],
  [LEADER, true, true, LEADER, LEADER],
  [LEADER, false, false, FIRST, FIRST],
  [LEADER, false, true, FIRST, FIRST],
  [SUPERVISOR, true, false, LEADER, LEADER],
  [SUPERVISOR, true, true, LEADER, LEADER],
  [SUPERVISOR, false, true, SUPERVISOR, FIRST],
  [SUPERVISOR, false, false, FIRST, FIRST],
])(
  "confirmed by the %s, leader invited %s, supervisor invited %s: %s leads and %s writes",
  (actor, hasLeader, hasSupervisor, facilitatorId, noteTakerId) => {
    const others: [string, string] = [FIRST, SECOND]

    const students: [string, ...string[]] = hasLeader
      ? [LEADER, ...others]
      : others

    expect(
      minutesRolesOf({
        actor,
        leaderId: LEADER,
        invited: [...students, ...(hasSupervisor ? [SUPERVISOR] : [])],
        students,
      })
    ).toEqual({ facilitatorId, noteTakerId })
  }
)
