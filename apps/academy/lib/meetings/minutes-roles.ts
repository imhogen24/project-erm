// Who leads a confirmed meeting and who takes its notes, for its draft minutes.

export type Confirming = {
  // Whoever confirms.
  actor: string
  leaderId: string | undefined
  // Everyone invited.
  invited: readonly string[]
  // The students of them, in the order of the minutes. At least one is always invited.
  students: readonly [string, ...string[]]
}

export type MinutesRoles = { facilitatorId: string; noteTakerId: string }

export function minutesRolesOf({
  actor,
  leaderId,
  invited,
  students,
}: Confirming): MinutesRoles {
  const leader = invited.find((id) => id === leaderId)

  return {
    facilitatorId: leader ?? invited.find((id) => id === actor) ?? students[0],
    noteTakerId: students.find((id) => id === actor) ?? leader ?? students[0],
  }
}
