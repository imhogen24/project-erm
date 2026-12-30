import { LookState } from "@/components/look/state"
import { InviteClient, RemoveClient } from "@/components/clients/client-dialogs"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import {
  SendAgain,
  WithdrawInvitation,
} from "@/components/projects/people-dialogs"
import { PersonName, SinceDay } from "@/components/projects/team-cells"
import { buttonAfter } from "@/lib/groups"
import type { TeamRow } from "@/lib/team-row"

const TITLE = "Clients"

const TITLE_ID = "clients-heading"

const INVITE_ID = "invite-client"

// Outside clients who read only approved work of the project. Shown while the
// plan in force includes the client portal, or while the project has a client
// or a client invitation. Removing still works on a closed or finished project,
// and after the plan ended.
export function ClientsBox({
  projectId,
  clients,
  mayInvite,
  mayChangePending,
  mayRemove,
}: {
  projectId: string
  clients: TeamRow[]
  mayInvite: boolean
  mayChangePending: boolean
  mayRemove: boolean
}) {
  const removable = clients.filter(
    ({ isOnProject, status }) =>
      (isOnProject && mayRemove) || (status === "pending" && mayChangePending)
  )

  const showChange = mayRemove && (mayChangePending || removable.length > 0)

  return (
    <LookBlock
      title={TITLE}
      titleId={TITLE_ID}
      count={clients.length || undefined}
      foot={
        mayInvite && <InviteClient projectId={projectId} buttonId={INVITE_ID} />
      }
    >
      {clients.length === 0 ? (
        <LookNothing title="No clients yet" />
      ) : (
        <LookList
          label={TITLE}
          columns={{
            name: "Name",
            state: "Status",
            facts: ["Since"],
            action: showChange ? "Change" : undefined,
          }}
          template={`minmax(0, 1fr) max-content 7rem ${showChange ? "minmax(11rem, max-content)" : ""}`}
        >
          {clients.map((row) => {
            const focusAfter = buttonAfter(
              removable,
              removable.indexOf(row),
              mayInvite ? INVITE_ID : TITLE_ID
            )

            return (
              <LookListRow
                key={row.id}
                name={<PersonName label="Name" row={row} />}
                state={
                  <LookListState label="Status">
                    <LookState kind="invitation" is={row.status} />
                  </LookListState>
                }
                facts={
                  <LookListFact label="Since" says>
                    <SinceDay since={row.since} />
                  </LookListFact>
                }
                action={
                  showChange && (
                    <LookListAction label="Change">
                      {removable.includes(row) && (
                        <>
                          {row.isOnProject && (
                            <RemoveClient
                              projectId={projectId}
                              personId={row.id}
                              name={row.name}
                              focusAfter={focusAfter}
                            />
                          )}
                          {row.status === "pending" && mayChangePending && (
                            <>
                              <SendAgain
                                projectId={projectId}
                                invitationId={row.id}
                                name={row.name}
                              />
                              <WithdrawInvitation
                                projectId={projectId}
                                invitationId={row.id}
                                name={row.name}
                                focusAfter={focusAfter}
                              />
                            </>
                          )}
                        </>
                      )}
                    </LookListAction>
                  )
                }
              />
            )
          })}
        </LookList>
      )}
    </LookBlock>
  )
}
