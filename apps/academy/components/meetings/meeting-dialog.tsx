"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
} from "react-hook-form"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { TimeInput } from "@imhogen/ui/components/time-input"
import { Button } from "@imhogen/ui/components/ui/button"
import { Field } from "@imhogen/ui/components/ui/field"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { PickField } from "@/components/projects/pick-field"
import { ReasonField } from "@/components/projects/reason-field"
import { TextField } from "@/components/projects/text-field"
import { TickTiles } from "@/components/projects/tick-tiles"
import { useFocusAfter } from "@/components/phases/change-dialog"
import { changeMeetingAction, planMeetingAction } from "@/lib/meeting-actions"
import {
  isLockedIn,
  meetingFieldNames,
  meetingFields,
  meetingFormOptions,
  peopleProblem,
  tickedPeople,
  type Invitable,
  type MeetingValues,
} from "@/lib/meetings/fields"
import { meetingWhereNames, type MeetingWhere } from "@/lib/meetings/meeting"
import { MEETING_STATE_ID } from "@/lib/meetings/page"
import { allZones, zoneOr } from "@/lib/minutes/meeting-time"
import type { SaveResult } from "@/lib/run-change"
import type {
  MeetingOptions,
  MeetingToChange,
  NewMeeting,
} from "@/lib/meetings/shown"

// Plan a meeting and Change meeting: one form.

const zones = allZones().map((zone) => ({ value: zone, label: zone }))

const wheres: readonly MeetingWhere[] = ["online", "in_person"]

type MeetingControl = Control<MeetingValues>

// `onPicked` runs after a pick, for the fields that are checked with this one.
type InForm = { control: MeetingControl; onPicked: () => void }

function DateField({ control, onPicked }: InForm) {
  return (
    <Controller
      name="date"
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required label="Date" error={fieldState.error}>
          {(props) => (
            // The picker takes no ref, and a refused form gives the focus to its first
            // wrong field.
            <div
              ref={(box) =>
                field.ref(
                  box && { focus: () => box.querySelector("button")?.focus() }
                )
              }
            >
              <DatePicker
                id={props.id}
                value={field.value}
                onChange={(day) => {
                  field.onChange(day)
                  onPicked()
                }}
                required={props["aria-required"]}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            </div>
          )}
        </DialogField>
      )}
    />
  )
}

function TimeField({
  control,
  name,
  label,
  onPicked,
}: InForm & { name: "start" | "end"; label: string }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required label={label} error={fieldState.error}>
          {(props) => (
            <TimeInput
              {...field}
              {...props}
              onChange={(event) => {
                field.onChange(event)
                onPicked()
              }}
            />
          )}
        </DialogField>
      )}
    />
  )
}

function ZoneField({ control, onPicked }: InForm) {
  return (
    <Controller
      name="timeZone"
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required label="Time zone" error={fieldState.error}>
          {(props) => (
            <SearchSelect
              id={props.id}
              ref={field.ref}
              value={field.value}
              options={zones}
              onChange={(zone) => {
                field.onChange(zone)
                onPicked()
              }}
              onBlur={field.onBlur}
              mayType={false}
              searchLabel="Search time zones"
              required={props["aria-required"]}
              invalid={props["aria-invalid"]}
              describedBy={props["aria-describedby"]}
            />
          )}
        </DialogField>
      )}
    />
  )
}

// One of the two is always chosen, so nothing can be wrong with it.
function WhereField({ control }: { control: MeetingControl }) {
  return (
    <Controller
      name="where"
      control={control}
      render={({ field }) => (
        <Field>
          <span aria-hidden className="text-sm font-medium">
            Where
          </span>
          <SegmentedChoice
            label="Where"
            value={
              meetingWhereNames[
                wheres.find((where) => where === field.value) ?? "online"
              ]
            }
            choices={wheres.map((where) => ({
              value: meetingWhereNames[where],
            }))}
            onChange={(name) => {
              const next = wheres.find(
                (where) => meetingWhereNames[where] === name
              )

              // Pressing the chosen one again keeps it.
              if (next) {
                field.onChange(next)
              }
            }}
          />
        </Field>
      )}
    />
  )
}

function PeopleField({
  control,
  invitable,
  plannerId,
}: {
  control: MeetingControl
  invitable: readonly Invitable[]
  plannerId: string
}) {
  const form = useWatch({ control, name: "form" })

  return (
    <Controller
      name="people"
      control={control}
      render={({ field, fieldState }) => {
        const at = { form, plannerId, people: field.value }

        const lockedIds = invitable
          .filter((person) => isLockedIn(person, at))
          .map(({ id }) => id)

        return (
          <TickTiles
            label="People"
            required
            wrapsNames
            tiles={invitable.map((person) => ({
              value: person.id,
              name: person.name,
              detail: person.role,
              isLocked: lockedIds.includes(person.id),
            }))}
            value={tickedPeople(at, invitable)}
            // Without those only the kind of meeting ticks, so another kind has the
            // people that were picked.
            onChange={(ids) =>
              field.onChange(
                ids.filter(
                  (id) => !lockedIds.includes(id) || field.value.includes(id)
                )
              )
            }
            onBlur={field.onBlur}
            firstRef={field.ref}
            error={fieldState.error}
          />
        )
      }}
    />
  )
}

// An answer that can no longer change, in the place of its field.
function FixedField({ label, value }: { label: string; value: string }) {
  return (
    <Field>
      <span className="text-sm font-medium">{label}</span>
      <p className="text-base">{value}</p>
    </Field>
  )
}

// Checked together, as the message of one may go with a change of another.
const TIMES: FieldPath<MeetingValues>[] = ["start", "end"]

function MeetingFields({
  options: { places, invitable },
  plannerId,
  startsAs,
  followsPlace,
  fixed,
  send,
  save,
}: {
  options: MeetingOptions
  plannerId: string
  startsAs: () => MeetingValues
  // Whether the kind of meeting is the usual one of the place until it is picked.
  followsPlace: boolean
  fixed?: MeetingToChange["fixed"]
  send: (values: MeetingValues) => Promise<SaveResult>
  save: SaveForm
}) {
  const router = useRouter()
  const isKindPicked = useRef(false)

  const ticked = (at: { form: string; people: readonly string[] }) =>
    tickedPeople({ ...at, plannerId }, invitable)

  const { control, formState, handleSubmit, setError, setValue, trigger } =
    useForm<MeetingValues>({
      resolver: zodResolver(
        meetingFields(
          () => new Date(),
          (at) =>
            peopleProblem({ form: at.form, people: ticked(at) }, invitable)
        ),
        undefined,
        { raw: true }
      ),
      defaultValues: startsAs(),
    })

  const where = useWatch({ control, name: "where" })

  // Only once the form was sent, so nothing is wrong before it was filled in.
  const checkAgain = (names: FieldPath<MeetingValues>[]) => {
    if (formState.isSubmitted) {
      void trigger(names)
    }
  }

  const checkTimes = () => checkAgain(TIMES)

  const submit = handleSubmit((values) =>
    save(
      () => send({ ...values, people: ticked(values) }),
      (errors) => {
        for (const field of meetingFieldNames) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message }, { shouldFocus: true })
          }
        }

        // Somebody joined or left, or a phase was approved, while the dialog was open:
        // it then offers what there is now, and keeps what was typed.
        if (errors.people || errors.belongsTo) {
          router.refresh()
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <TextField control={control} name="title" label="Title" required />
      {fixed ? (
        <>
          <FixedField label="Belongs to" value={fixed.belongsTo} />
          <FixedField label="Kind of meeting" value={fixed.form} />
        </>
      ) : (
        <>
          <PickField
            control={control}
            name="belongsTo"
            label="Belongs to"
            options={places}
            onPicked={(value) => {
              const usual = places.find((place) => place.value === value)?.usual

              if (followsPlace && !isKindPicked.current && usual) {
                setValue("form", usual)
                checkAgain(["people"])
              }
            }}
          />
          <PickField
            control={control}
            name="form"
            label="Kind of meeting"
            options={meetingFormOptions}
            onPicked={() => {
              isKindPicked.current = true
              checkAgain(["people"])
            }}
          />
        </>
      )}
      <div className="grid gap-5 sm:grid-cols-3">
        <DateField control={control} onPicked={checkTimes} />
        <TimeField
          control={control}
          name="start"
          label="Start"
          onPicked={checkTimes}
        />
        <TimeField
          control={control}
          name="end"
          label="End"
          onPicked={checkTimes}
        />
      </div>
      <ZoneField control={control} onPicked={checkTimes} />
      <WhereField control={control} />
      {where === "online" ? (
        <TextField
          key="link"
          control={control}
          name="link"
          label="Link"
          required
          placeholder="https://"
        />
      ) : (
        <TextField
          key="place"
          control={control}
          name="place"
          label="Place"
          required
        />
      )}
      <Controller
        name="agenda"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label={
              <>
                Agenda{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            field={field}
            error={fieldState.error}
            required={false}
          />
        )}
      />
      <PeopleField
        control={control}
        invitable={invitable}
        plannerId={plannerId}
      />
    </DialogForm>
  )
}

const newValues = ({ places, people }: NewMeeting): MeetingValues => ({
  title: "",
  belongsTo: places[0]?.value ?? "",
  form: places[0]?.usual ?? "",
  date: "",
  start: "",
  end: "",
  timeZone: zoneOr(new Intl.DateTimeFormat().resolvedOptions().timeZone),
  where: "online",
  link: "",
  place: "",
  agenda: "",
  people,
})

function PlanForm({
  projectId,
  plan,
  save,
}: {
  projectId: string
  plan: NewMeeting
  save: SaveForm
}) {
  // One for each time the dialog opens, so pressing Save twice makes one meeting.
  const [dialogId] = useState(() => crypto.randomUUID())

  return (
    <MeetingFields
      options={plan}
      plannerId={plan.plannerId}
      startsAs={() => newValues(plan)}
      followsPlace
      send={(values) => planMeetingAction(projectId, dialogId, values)}
      save={save}
    />
  )
}

export function PlanMeeting({
  projectId,
  plan,
}: {
  projectId: string
  plan: NewMeeting
}) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      title="Plan a meeting"
      isWide
      onClose={onClose}
      trigger={<Button>Plan a meeting</Button>}
    >
      {(save) => (
        <PlanForm projectId={projectId} plan={plan} save={saving(save)} />
      )}
    </FormDialog>
  )
}

type OfMeeting = {
  projectId: string
  meetingId: string
  version: number
  change: MeetingToChange
}

function ChangeForm({
  projectId,
  meetingId,
  version,
  change,
  save,
}: OfMeeting & { save: SaveForm }) {
  // The one the person started from. The page may be read again while they type.
  const [seenVersion] = useState(version)

  return (
    <MeetingFields
      options={change}
      plannerId={change.plannerId}
      startsAs={() => change.values}
      followsPlace={false}
      fixed={change.fixed}
      send={(values) =>
        changeMeetingAction(
          { projectId, meetingId, version: seenVersion },
          values
        )
      }
      save={save}
    />
  )
}

// The buttons go when the meeting starts, or somebody else cancels it.
const AFTER = [MEETING_STATE_ID]

export function ChangeMeeting(props: OfMeeting) {
  const { saving, onClose } = useReadAgain(useFocusAfter(AFTER))

  return (
    <FormDialog
      title="Change meeting"
      isWide
      onClose={onClose}
      trigger={<Button variant="secondary">Change</Button>}
    >
      {(save) => <ChangeForm {...props} save={saving(save)} />}
    </FormDialog>
  )
}
