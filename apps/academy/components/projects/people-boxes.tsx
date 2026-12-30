import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import { LookState, RingSign } from "@/components/look/state"
import { LookBlock, LookNothing } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import {
  InviteObserver,
  InviteStudent,
} from "@/components/projects/invite-dialogs"
import {
  hasRowButtons,
  PersonName,
  RowButtons,
  SinceDay,
} from "@/components/projects/team-cells"
import { buttonAfter } from "@/lib/groups"
import { kindNames } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { roleNames, roleTitle, teamRoles } from "@/lib/role-names"
import type { TeamRow } from "@/lib/team-row"
import type { Team } from "@/lib/work-screens"

const INVITE_STUDENT_ID = "invite-student"

export const INVITE_OBSERVER_ID = "invite-observer"

// Students and observers, in the same list but for what one column holds.
function PeopleList({
  projectId,
  title,
  about,
  rows,
  mayChange,
  addButtonId,
}: {
  projectId: string
  title: string
  about: { label: string; of: (row: TeamRow) => ReactNode }
  rows: TeamRow[]
  mayChange: boolean
  addButtonId: string
}) {
  // Those with a button that takes them away, where the keyboard goes on to.
  const removable = rows.filter(
    ({ roles, status }) => !roles.includes("PL") && status !== "declined"
  )

  return (
    <LookList
      label={title}
      columns={{
        name: "Name",
        state: "Invite Status",
        facts: [about.label],
        action: mayChange ? "Change" : undefined,
      }}
      template={`minmax(0, 1.3fr) minmax(0, 1fr) 11rem ${mayChange ? "minmax(11rem, max-content)" : ""}`}
    >
      {rows.map((row) => (
        <LookListRow
          key={row.id}
          name={<PersonName label="Name" row={row} />}
          state={
            <LookListState label="Invite Status">
              <span className="look-list-stack">
                <LookState kind="invitation" is={row.status} />
                <SinceDay since={row.since} />
              </span>
            </LookListState>
          }
          facts={
            <LookListFact label={about.label}>{about.of(row)}</LookListFact>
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
                      addButtonId
                    )}
                  />
                )}
              </LookListAction>
            )
          }
        />
      ))}
    </LookList>
  )
}

export function StudentsBox({
  projectId,
  students,
  mayChange,
}: {
  projectId: string
  students: TeamRow[]
  mayChange: boolean
}) {
  const open = teamRoles.filter(
    (role) =>
      !students.some(
        ({ roles, status }) => status !== "declined" && roles.includes(role)
      )
  )

  return (
    <LookBlock
      title="Students"
      count={students.length}
      foot={
        (open.length > 0 || mayChange) && (
          <>
            {open.length > 0 && (
              // The place nobody has yet, in line with the faces over it.
              <span className="flex min-w-0 flex-[1_1_16rem] items-center gap-(--look-lead-gap)">
                <RingSign ring="nobody" className="look-ring-seat" />
                Nobody yet: {open.map(roleTitle).join(", ")}
              </span>
            )}
            {mayChange && (
              <InviteStudent
                projectId={projectId}
                buttonId={INVITE_STUDENT_ID}
              />
            )}
          </>
        )
      }
    >
      <PeopleList
        projectId={projectId}
        title="Students"
        about={{
          label: "Academy Role",
          of: ({ roles }) =>
            roles.map((role) => (
              <span key={role}>
                {role}{" "}
                <span className="text-(--text-body)">{roleNames[role]}</span>
              </span>
            )),
        }}
        rows={students}
        mayChange={mayChange}
        addButtonId={INVITE_STUDENT_ID}
      />
    </LookBlock>
  )
}

export function ObserversBox({
  projectId,
  observers,
  mayChange,
  asksKind,
}: {
  projectId: string
  observers: TeamRow[]
  mayChange: boolean
  asksKind: boolean
}) {
  return (
    <LookBlock
      title="Observers"
      count={observers.length || undefined}
      foot={
        mayChange && (
          <InviteObserver
            projectId={projectId}
            buttonId={INVITE_OBSERVER_ID}
            asksKind={asksKind}
          />
        )
      }
    >
      {observers.length === 0 ? (
        <LookNothing title="No observers yet" />
      ) : (
        <PeopleList
          projectId={projectId}
          title="Observers"
          about={{ label: "Kind", of: ({ kind }) => kindNames[kind] }}
          rows={observers}
          mayChange={mayChange}
          addButtonId={INVITE_OBSERVER_ID}
        />
      )}
    </LookBlock>
  )
}

// Who supervised before, and when. Never why they stopped.
export function EarlierSupervisorsBox({
  supervisors,
}: {
  supervisors: Team["earlierSupervisors"]
}) {
  return (
    <LookBlock title="Earlier supervisors" count={supervisors.length} isQuiet>
      <LookList
        label="Earlier supervisors"
        columns={{ name: "Name", facts: ["From", "To"] }}
        template="minmax(0, 1fr) 10rem 10rem"
      >
        {supervisors.map(({ id, name, from, to }) => (
          <LookListRow
            key={id}
            name={
              <LookListName
                label="Name"
                lead={<LookFace name={name} size="large" />}
              >
                <span className="look-list-title">{name}</span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="From" says>
                  <span className="whitespace-nowrap">
                    {shownDay(dayOf(from))}
                  </span>
                </LookListFact>
                <LookListFact label="To" says>
                  <span className="whitespace-nowrap">
                    {shownDay(dayOf(to))}
                  </span>
                </LookListFact>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
