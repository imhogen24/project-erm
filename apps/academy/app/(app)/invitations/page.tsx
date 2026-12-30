import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel } from "@/components/look/panel"
import { AnswerButtons } from "@/components/projects/answer-buttons"
import { asKind } from "@/lib/invitation-fields"
import { INVITATIONS_PATH } from "@/lib/project-paths"
import { myContext } from "@/lib/projects"
import { listMyInvitations } from "@/server/projects/my-invitations"

// The projects the person is invited to, by their own confirmed email.
export default async function Page() {
  const invitations = await listMyInvitations(await myContext())

  return (
    <AppFrame current={INVITATIONS_PATH}>
      <PageSheet
        title="Invitations"
        below={
          <p className="text-sm text-muted-foreground">
            {invitations.length} waiting
          </p>
        }
      >
        {invitations.length === 0 ? (
          <EmptyState title="No invitations" />
        ) : (
          <ul className="look-invitations">
            {invitations.map(({ id, project, invitedBy, kind }) => (
              <li key={id}>
                <LookPanel className="look-card flex h-full flex-col justify-between gap-5">
                  <div className="flex min-w-0 flex-col items-start gap-2">
                    <h2 className="look-card-name">{project.title}</h2>
                    <div className="look-facts">
                      <LookChip className="h-6 whitespace-normal">
                        {project.route}
                      </LookChip>
                      <span className="tabular-nums">{project.code}</span>
                    </div>
                    <div className="mt-2 flex min-w-0 items-center gap-(--look-lead-gap)">
                      <LookFace name={invitedBy} size="large" />
                      <div className="flex min-w-0 flex-col text-sm">
                        <span className="[overflow-wrap:anywhere]">
                          Invited by {invitedBy}
                        </span>
                        <span className="text-foreground">
                          As {asKind[kind]}
                        </span>
                      </div>
                    </div>
                  </div>
                  <AnswerButtons
                    invitationId={id}
                    project={project.title}
                    isOnly={invitations.length === 1}
                  />
                </LookPanel>
              </li>
            ))}
          </ul>
        )}
      </PageSheet>
    </AppFrame>
  )
}
