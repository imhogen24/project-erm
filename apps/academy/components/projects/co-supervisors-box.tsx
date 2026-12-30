import { LookState } from "@/components/look/state"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { InviteCoSupervisor } from "@/components/projects/invite-dialogs"
import {
  hasRowButtons,
  PersonName,
  RowButtons,
  SinceDay,
} from "@/components/projects/team-cells"
import { buttonAfter } from "@/lib/groups"
import type { TeamRow } from "@/lib/team-row"

const TITLE = "Co-supervisors"

const INVITE_ID = "invite-co-supervisor"

// Those who supervise beside the lead supervisor and decide nothing. They stay once the
// plan ended, and then nobody new is invited.
export function CoSupervisorsBox({
  projectId,
  titleLabel,
  coSupervisors,
  mayChange,
  mayInvite,
  nextButtonId,
}: {
  projectId: string
  // What the dialog calls their title.
  titleLabel: string
  coSupervisors: TeamRow[]
  mayChange: boolean
  mayInvite: boolean
  // Where the keyboard goes on to once the last one is removed and nobody new can be
  // invited, as the box goes too.
  nextButtonId: string
}) {
  // Those with a button that takes them away, where the keyboard goes on to.
  const removable = coSupervisors.filter(({ status }) => status !== "declined")

  return (
    <LookBlock
      title={TITLE}
      count={coSupervisors.length || undefined}
      foot={
        mayInvite && (
          <InviteCoSupervisor
            projectId={projectId}
            buttonId={INVITE_ID}
            titleLabel={titleLabel}
          />
        )
      }
    >
      {coSupervisors.length === 0 ? (
        <LookNothing title="No co-supervisors yet" />
      ) : (
        <LookList
          label={TITLE}
          columns={{
            name: "Name",
            state: "Status",
            facts: ["Title", "Since"],
            action: mayChange ? "Change" : undefined,
          }}
          template={`minmax(0, 1.3fr) minmax(0, 1fr) max-content 7rem ${mayChange ? "minmax(11rem, max-content)" : ""}`}
        >
          {coSupervisors.map((row) => (
            <LookListRow
              key={row.id}
              name={<PersonName label="Name" row={row} />}
              state={
                <LookListState label="Status">
                  <LookState kind="invitation" is={row.status} />
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Title">
                    {row.title && (
                      <span className="[overflow-wrap:anywhere]">
                        {row.title}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Since" says>
                    <SinceDay since={row.since} />
                  </LookListFact>
                </>
              }
              action={
                mayChange && (
                  <LookListAction label="Change">
                    {hasRowButtons(row) && (
                      <RowButtons
                        projectId={projectId}
                        row={row}
                        focusAfter={buttonAfter(
                          removable,
                          removable.indexOf(row),
                          mayInvite ? INVITE_ID : nextButtonId
                        )}
                      />
                    )}
                  </LookListAction>
                )
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
