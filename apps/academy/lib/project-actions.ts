"use server"

import type { ServiceTrack } from "@/db/schema"
import type {
  ClientInvite,
  CoSupervisorInvite,
  LeaderFields,
  ObserverInvite,
  RolesFields,
  StudentInvite,
  SupervisorInvite,
} from "@/lib/invitation-fields"
import type {
  CalendarForm,
  CloseFields,
  ProjectForm,
  SendBackFields,
} from "@/lib/project-fields"
import {
  projectPath,
  REVIEWS_PATH,
  sharedProjectPath,
} from "@/lib/project-paths"
import type { AskForm, StopForm, SuggestForm } from "@/lib/replacement-fields"
import { runChange, type SaveResult } from "@/lib/run-change"
import { inviteClient } from "@/server/clients/invite-client"
import { removeClient } from "@/server/clients/remove-client"
import {
  acceptInvitation,
  declineInvitation,
} from "@/server/projects/answer-invitation"
import {
  agreeCalendar,
  proposeCalendar,
  reopenCalendar,
  saveCalendar,
  sendBackCalendar,
  type SeenCalendar,
} from "@/server/projects/change-calendar"
import { changeForm } from "@/server/projects/change-form"
import {
  changeRoles,
  leaveProject,
  nameLeader,
  removePerson,
} from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { createProject } from "@/server/projects/create-project"
import {
  inviteCoSupervisor,
  inviteObserver,
  inviteStudent,
  inviteSupervisor,
  sendAgain,
  withdrawInvitation,
  withdrawSupervisor,
} from "@/server/projects/invite"
import {
  askForReplacement,
  askToStop,
  suggestSupervisor,
  withdrawReplacement,
} from "@/server/supervisors/ask-for-replacement"

// Each change checks on the server that the signed-in person may make it, and
// everything that was filled in. Only what a form sends is passed on: a caller
// can send more.

export async function createProjectAction(
  workspaceId: string,
  form: ProjectForm
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { projectId } = await createProject({
      ctx,
      input: { workspaceId, form },
    })

    return { path: projectPath(projectId) }
  })
}

export async function changeFormAction(
  projectId: string,
  revision: number,
  form: ProjectForm,
  newRoute?: ServiceTrack
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeForm({ ctx, input: { projectId, revision, form, newRoute } })
  )
}

export async function closeProjectAction(
  projectId: string,
  { reason }: CloseFields
): Promise<SaveResult> {
  return runChange((ctx) => closeProject({ ctx, input: { projectId, reason } }))
}

export async function inviteStudentAction(
  projectId: string,
  { name, email, roles }: StudentInvite
): Promise<SaveResult> {
  return runChange((ctx) =>
    inviteStudent({ ctx, input: { projectId, name, email, roles } })
  )
}

export async function inviteSupervisorAction(
  projectId: string,
  { name, email, phone, title }: SupervisorInvite
): Promise<SaveResult> {
  return runChange((ctx) =>
    inviteSupervisor({ ctx, input: { projectId, name, email, phone, title } })
  )
}

export async function inviteCoSupervisorAction(
  projectId: string,
  { name, email, title }: CoSupervisorInvite
): Promise<SaveResult> {
  return runChange((ctx) =>
    inviteCoSupervisor({ ctx, input: { projectId, name, email, title } })
  )
}

export async function inviteObserverAction(
  projectId: string,
  { name, email, kind }: ObserverInvite
): Promise<SaveResult> {
  return runChange((ctx) =>
    inviteObserver({ ctx, input: { projectId, name, email, kind } })
  )
}

export async function inviteClientAction(
  projectId: string,
  { name, email }: ClientInvite
): Promise<SaveResult> {
  return runChange((ctx) =>
    inviteClient({ ctx, input: { projectId, name, email } })
  )
}

export async function removeClientAction(
  projectId: string,
  personId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    removeClient({ ctx, input: { projectId, personId } })
  )
}

export async function sendAgainAction(
  projectId: string,
  invitationId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    sendAgain({ ctx, input: { projectId, invitationId } })
  )
}

export async function withdrawInvitationAction(
  projectId: string,
  invitationId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    withdrawInvitation({ ctx, input: { projectId, invitationId } })
  )
}

export async function withdrawSupervisorAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => withdrawSupervisor({ ctx, input: { projectId } }))
}

export async function askForReplacementAction(
  projectId: string,
  { reason, details, name, email }: AskForm
): Promise<SaveResult> {
  return runChange((ctx) =>
    askForReplacement({
      ctx,
      input: { projectId, reason, details, name, email },
    })
  )
}

export async function askToStopAction(
  projectId: string,
  { details }: StopForm
): Promise<SaveResult> {
  return runChange((ctx) => askToStop({ ctx, input: { projectId, details } }))
}

export async function suggestSupervisorAction(
  projectId: string,
  { name, email }: SuggestForm
): Promise<SaveResult> {
  return runChange((ctx) =>
    suggestSupervisor({ ctx, input: { projectId, name, email } })
  )
}

export async function withdrawReplacementAction(
  projectId: string,
  replacementId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    withdrawReplacement({ ctx, input: { projectId, replacementId } })
  )
}

export async function changeRolesAction(
  projectId: string,
  personId: string,
  { roles }: RolesFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeRoles({ ctx, input: { projectId, personId, roles } })
  )
}

export async function removePersonAction(
  projectId: string,
  personId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    removePerson({ ctx, input: { projectId, personId } })
  )
}

export async function leaveProjectAction(
  projectId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await leaveProject({ ctx, input: { projectId } })

    return { path: "/" }
  })
}

export async function nameLeaderAction(
  projectId: string,
  { leaderId, leaves, roles }: LeaderFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    nameLeader({ ctx, input: { projectId, leaderId, leaves, roles } })
  )
}

export async function acceptInvitationAction(
  invitationId: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { projectId, hasReview, isClient } = await acceptInvitation({
      ctx,
      input: { invitationId },
    })

    if (isClient) {
      return { path: sharedProjectPath(projectId) }
    }

    // A new supervisor starts with the phase that waits for them.
    return { path: hasReview ? REVIEWS_PATH : projectPath(projectId) }
  })
}

export async function declineInvitationAction(
  invitationId: string
): Promise<SaveResult> {
  return runChange((ctx) => declineInvitation({ ctx, input: { invitationId } }))
}

export async function saveCalendarAction(
  projectId: string,
  seen: SeenCalendar | undefined,
  form: CalendarForm
): Promise<SaveResult> {
  return runChange((ctx) =>
    saveCalendar({ ctx, input: { projectId, seen, form } })
  )
}

export async function proposeCalendarAction(
  projectId: string,
  seen: SeenCalendar | undefined,
  form: CalendarForm
): Promise<SaveResult> {
  return runChange((ctx) =>
    proposeCalendar({ ctx, input: { projectId, seen, form } })
  )
}

export async function reopenCalendarAction(
  projectId: string,
  seen: SeenCalendar
): Promise<SaveResult> {
  return runChange((ctx) => reopenCalendar({ ctx, input: { projectId, seen } }))
}

export async function sendBackCalendarAction(
  projectId: string,
  seen: SeenCalendar,
  { reason }: SendBackFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    sendBackCalendar({ ctx, input: { projectId, seen, reason } })
  )
}

export async function agreeCalendarAction(
  projectId: string,
  seen: SeenCalendar
): Promise<SaveResult> {
  return runChange((ctx) => agreeCalendar({ ctx, input: { projectId, seen } }))
}
