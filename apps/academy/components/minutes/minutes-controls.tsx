"use client"

import type { OwnControl } from "@imhogen/ui/components/record-app"
import { controlClass, unpickWhen } from "@imhogen/ui/components/field-control"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import Link from "next/link"

import { issueName, issuesFor, nameOfIssue } from "@/lib/minutes/issues"
import { allZones } from "@/lib/minutes/meeting-time"
import { isRow, memberKey } from "@/lib/minutes/record-link"
import { SIGN_OFF, signOffs } from "@/lib/minutes/sign-off"
import { LONGEST_TITLE } from "@/lib/minutes/title"
import type { PersonOption, ShownMinutes } from "@/lib/minutes/shown"
import { SavingSelect } from "@/components/minutes/saving-select"
import {
  setItemStatusAction,
  setSignOffAction,
} from "@/lib/final-minutes-actions"
import { itemStatuses, whyNotSignOff, whyNotStatus } from "@/lib/minutes/steps"
import { textIn } from "@/lib/minutes/rows"

// The inputs of the minutes that the shared form does not have: a person, a zone, a
// name on the attendance, a linked record, an issue and the supervisor's sign-off.

const ariaOf = ({ id, required, invalid, describedBy }: OwnControl) => ({
  id,
  "aria-required": required || undefined,
  "aria-invalid": invalid || undefined,
  "aria-describedby": describedBy,
})

function TitleInput({ at }: { at: OwnControl }) {
  return (
    <Input
      {...ariaOf(at)}
      value={at.value}
      maxLength={LONGEST_TITLE}
      onChange={(event) => at.onChange(event.target.value)}
      className={controlClass}
    />
  )
}

const zones = allZones().map((zone) => ({ value: zone, label: zone }))

function ZoneSelect({ at }: { at: OwnControl }) {
  return (
    <SearchSelect
      {...at}
      options={zones}
      mayType={false}
      searchLabel="Search time zones"
    />
  )
}

// Someone who left since they were picked still shows. Pressing the one that is picked
// again lets it go, as in every pick list.
function PersonSelect({
  at,
  options,
  others,
}: {
  at: OwnControl
  options: readonly PersonOption[]
  others: readonly PersonOption[]
}) {
  const picked = [...options, ...others].find(({ id }) => id === at.value)

  return (
    <Select value={at.value} onValueChange={at.onChange}>
      <SelectTrigger {...ariaOf(at)}>
        <SelectValue placeholder="Choose">{picked?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map(({ id, label }) => (
          <SelectItem
            key={id}
            value={id}
            {...unpickWhen(id === at.value, () => at.onChange(""))}
          >
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function FixedText({ id, children }: { id: string; children: string }) {
  return (
    <output
      id={id}
      className="fixed-cell flex min-h-12 items-center text-base [overflow-wrap:anywhere]"
    >
      {children || "-"}
    </output>
  )
}

// Someone else on the project, or the name of a guest.
function AttendeeName({
  at,
  minutes,
}: {
  at: OwnControl
  minutes: ShownMinutes
}) {
  const there = minutes.attending.find(({ id }) => id === at.value)

  if (there) {
    return <FixedText id={at.id}>{there.label}</FixedText>
  }

  const isElsewhere = (id: string) =>
    id !== at.value && at.rows?.some(({ name }) => name === id)

  return (
    <SearchSelect
      {...at}
      options={minutes.everyone
        .filter(({ id }) => !isElsewhere(id))
        .map(({ id, label, role }) => ({
          value: id,
          name: label,
          label,
          detail: role,
        }))}
      maxLength={LONGEST_TITLE}
      searchLabel="Search or type a name"
    />
  )
}

// The record's name now, which opens it, over the list to pick from.
function LinkedRecord({
  at,
  minutes,
}: {
  at: OwnControl
  minutes: ShownMinutes
}) {
  const { targets, linkNames, canWrite } = minutes
  const target = targets.find(({ link }) => link === at.value)
  const name = target?.name ?? linkNames[at.value]

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {at.value !== "" && (
        <span className="flex min-w-0 flex-col text-sm [overflow-wrap:anywhere]">
          {target ? (
            <Link
              href={target.path}
              title={target.words}
              className="w-fit underline underline-offset-4"
            >
              {name}
            </Link>
          ) : (
            <span>{name}</span>
          )}
          {!target && isRow(at.value) && (
            <span className="text-muted-foreground">Row removed</span>
          )}
        </span>
      )}
      {canWrite ? (
        <SearchSelect
          {...at}
          options={[
            ...(at.value === ""
              ? []
              : [{ value: "", name: "No record", label: "No record" }]),
            ...targets.map(({ link, name: label, words }) => ({
              value: link,
              name: label,
              label,
              detail: words,
            })),
          ]}
          mayType={false}
          says={at.value === "" ? undefined : "Change"}
          searchLabel="Search records"
        />
      ) : (
        at.value === "" && <FixedText id={at.id}>-</FixedText>
      )}
    </div>
  )
}

// The pieces of work of the project's route. One that was picked before the route
// changed still shows.
function IssueSelect({
  at,
  minutes: { route },
}: {
  at: OwnControl
  minutes: ShownMinutes
}) {
  const options = issuesFor(route.track, route.workbook).map((issue) => ({
    value: issue.id,
    name: issueName(issue),
    label: issueName(issue),
  }))

  return (
    <SearchSelect
      {...at}
      options={[
        ...(at.value === ""
          ? []
          : [{ value: "", name: "No issue", label: "No issue" }]),
        ...options,
      ]}
      mayType={false}
      says={at.value === "" ? undefined : nameOfIssue(at.value)}
      searchLabel="Search issues"
    />
  )
}

// The supervisor's own cell. It always holds one of the three.
function SignOffSelect({ at }: { at: OwnControl }) {
  return (
    <Select value={at.value} onValueChange={at.onChange}>
      <SelectTrigger {...ariaOf(at)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {signOffs.map((each) => (
          <SelectItem key={each} value={each}>
            {each}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// SAFETY: a row's cells are plain data.
const cellOf = (row: OwnControl["row"], key: string) =>
  textIn((row ?? {}) as ShownMinutes["values"], key)

// Whether a cell of finished minutes still has its list for this person: the status of a
// task or a parked topic, and the supervisor's sign-off.
export function staysOpen(
  { state, standing, form, me }: ShownMinutes,
  column: string,
  row: OwnControl["row"] = {}
) {
  if (state === "draft") {
    return false
  }

  if (column === SIGN_OFF) {
    return !whyNotSignOff({ state, standing, form: form.code }, me)
  }

  return (
    column === "status" &&
    !whyNotStatus(
      {
        state,
        standing,
        personId: cellOf(row, "assignee") || cellOf(row, "owner"),
      },
      me
    )
  )
}

// That list, or nothing for a cell that reads as text like the rest.
function finalControl(minutes: ShownMinutes, at: OwnControl) {
  const { projectId, id: minutesId } = minutes

  if (!at.column || !staysOpen(minutes, at.column, at.row)) {
    return undefined
  }

  const row = { projectId, minutesId, rowId: cellOf(at.row, "id") }

  return at.column === SIGN_OFF ? (
    <SavingSelect
      id={at.id}
      value={signOffs.find((each) => each === at.value) ?? "Pending"}
      options={signOffs}
      save={(value, seen) => setSignOffAction({ ...row, value, seen })}
      onSaved={at.onChange}
    />
  ) : (
    <SavingSelect
      id={at.id}
      value={itemStatuses.find((each) => each === at.value) ?? "Open"}
      options={itemStatuses}
      save={(value, seen) => setItemStatusAction({ ...row, value, seen })}
      onSaved={at.onChange}
    />
  )
}

// The minutes' own input for a field or cell, or nothing for the shared one.
export function minutesControl(
  minutes: ShownMinutes,
  at: OwnControl,
  // The sign-off of a row, for someone who cannot set it.
  signOffOf: (row: OwnControl["row"]) => string
) {
  const { members, students, noteTakers, others, linkNames } = minutes

  // Someone from the app has the role they had when the row was made.
  const person = [...minutes.attending, ...minutes.everyone].find(
    ({ id }) => id === at.row?.name
  )

  switch (at.column ?? at.field) {
    case "status":
      return finalControl(minutes, at)
    case "title":
      return <TitleInput at={at} />
    case "zone":
      return <ZoneSelect at={at} />
    case "facilitator":
    case "owner":
    case "assignee":
      return <PersonSelect at={at} options={members} others={others} />
    case "noteTaker":
      return <PersonSelect at={at} options={noteTakers} others={others} />
    case "link":
      return <LinkedRecord at={at} minutes={minutes} />

    case "member": {
      const then = linkNames[memberKey(at.value)]

      return (
        <PersonSelect
          at={at}
          options={students}
          others={then === undefined ? [] : [{ id: at.value, label: then }]}
        />
      )
    }

    case "issue":
      return <IssueSelect at={at} minutes={minutes} />
    case SIGN_OFF:
      if (minutes.state !== "draft") {
        return finalControl(minutes, at)
      }

      return minutes.canSign ? (
        <SignOffSelect at={at} />
      ) : (
        <FixedText id={at.id}>{signOffOf(at.row)}</FixedText>
      )
    case "name":
      return <AttendeeName at={at} minutes={minutes} />

    case "role":
      return person && <FixedText id={at.id}>{person.role}</FixedText>
    default:
      return undefined
  }
}
