import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { AppFrame } from "@/components/app-frame"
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
          <ul className="relative grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {invitations.map(({ id, project, invitedBy, kind }) => (
              <li key={id} className="tile flex flex-col justify-between gap-6">
                <div className="flex min-w-0 flex-col gap-2">
                  <h2 className="text-lg leading-snug font-semibold [overflow-wrap:anywhere]">
                    {project.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Badge variant="secondary" className="whitespace-normal">
                      {project.route}
                    </Badge>
                    <span className="tabular-nums">{project.code}</span>
                  </div>
                  <p className="text-sm [overflow-wrap:anywhere]">
                    Invited by {invitedBy}
                  </p>
                  <p className="text-sm">As {asKind[kind]}</p>
                </div>
                <AnswerButtons invitationId={id} project={project.title} />
              </li>
            ))}
          </ul>
        )}
      </PageSheet>
    </AppFrame>
  )
}
