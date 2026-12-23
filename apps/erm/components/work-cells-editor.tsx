"use client"

import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useId, useState, useTransition } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
} from "@imhogen/ui/components/sheet-table"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import { Input } from "@imhogen/ui/components/ui/input"
import { Label } from "@imhogen/ui/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { controlClass } from "@imhogen/ui/components/field-control"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import {
  NO_PROJECT,
  workCellStatusNames,
  workCellStatusOrder,
  type WorkCellStatus,
} from "@/lib/fabrication-hub"

export type ShownWorkCell = {
  id: string
  name: string
  status: WorkCellStatus
  projectId: string | null
}

type Values = Omit<ShownWorkCell, "id">

type Result = { status: "saved" } | { status: "error"; message: string }

export type WorkCellActions = {
  add: (values: Values) => Promise<Result>
  change: (id: string, values: Values) => Promise<Result>
  remove: (id: string) => Promise<Result>
}

const columns = [
  "SN",
  "Machine / Work Cell",
  "Current Status",
  "Assigned Project",
]

// The machines list of the fabrication page (D8). The Workshop Supervisor
// changes each machine in place, saved as they pick or leave the name, adds
// machines with Add machine and removes them; everyone else reads it.
export function WorkCellsEditor({
  cells,
  projects,
  canEdit,
  actions,
}: {
  cells: ShownWorkCell[]
  // The projects in fabrication a machine can work on, by id.
  projects: { id: string; name: string }[]
  canEdit: boolean
  actions: WorkCellActions
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const projectName = (id: string | null) =>
    projects.find((project) => project.id === id)?.name ?? NO_PROJECT

  function save(
    work: () => Promise<Result>,
    done?: () => void,
    refused: (message: string) => void = setError
  ) {
    startTransition(async () => {
      const result = await work()

      if (result.status === "error") {
        refused(result.message)

        return
      }

      setError(null)
      done?.()
      router.refresh()
    })
  }

  const widths = widthsOf([
    "serial",
    "text",
    "standard",
    "text",
    ...(canEdit ? (["action"] as const) : []),
  ])

  return (
    <div className="@container flex flex-col">
      {cells.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No machines yet"
          description={
            canEdit ? "Press Add machine to list the first one." : undefined
          }
        />
      ) : (
        <DataTable
          label="Machines and work cells"
          columns={canEdit ? [...columns, ""] : columns}
          widths={widths}
        >
          {cells.map((cell, index) =>
            canEdit ? (
              <EditableRow
                key={cell.id}
                cell={cell}
                sn={index + 1}
                projects={projects}
                pending={pending}
                onSave={(values, refused) =>
                  save(
                    () => actions.change(cell.id, values),
                    undefined,
                    (message) => {
                      setError(message)
                      refused()
                    }
                  )
                }
                onRemove={() => save(() => actions.remove(cell.id))}
              />
            ) : (
              <DataRow key={cell.id}>
                <DataCell label="SN">
                  <span className="tabular-nums">{index + 1}</span>
                </DataCell>
                <DataCell label="Machine / Work Cell">
                  <span className="[overflow-wrap:anywhere]">{cell.name}</span>
                </DataCell>
                <DataCell label="Current Status">
                  <span>{workCellStatusNames[cell.status]}</span>
                </DataCell>
                <DataCell label="Assigned Project">
                  <span className="[overflow-wrap:anywhere]">
                    {projectName(cell.projectId)}
                  </span>
                </DataCell>
              </DataRow>
            )
          )}
        </DataTable>
      )}
      {error && (
        <p role="alert" className="px-4 pb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {canEdit && (
        <div className="border-t border-foreground/20 p-4">
          <AddMachine
            projects={projects}
            onAdd={(values, done, refused) =>
              save(() => actions.add(values), done, refused)
            }
            pending={pending}
          />
        </div>
      )}
    </div>
  )
}

function StatusSelect({
  id,
  value,
  onChange,
  label,
}: {
  id?: string
  value: WorkCellStatus
  onChange: (value: WorkCellStatus) => void
  label?: string
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const status = workCellStatusOrder.find((each) => each === next)

        if (status) {
          onChange(status)
        }
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className={`${controlClass} w-full`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {workCellStatusOrder.map((status) => (
          <SelectItem key={status} value={status}>
            {workCellStatusNames[status]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ProjectSelect({
  id,
  value,
  onChange,
  projects,
  disabled,
  invalid,
  label,
}: {
  id?: string
  value: string | null
  onChange: (value: string) => void
  projects: { id: string; name: string }[]
  disabled: boolean
  invalid: boolean
  label?: string
}) {
  return (
    <Select
      value={disabled ? "" : (value ?? "")}
      onValueChange={onChange}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        className={`${controlClass} w-full`}
      >
        <SelectValue placeholder={disabled ? NO_PROJECT : "Choose"} />
      </SelectTrigger>
      <SelectContent>
        {projects.map((project) => (
          <SelectItem key={project.id} value={project.id}>
            {project.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// One machine the WS changes in place. A machine set In Use is saved once
// its project is picked; until then its project is marked to pick.
function EditableRow({
  cell,
  sn,
  projects,
  pending,
  onSave,
  onRemove,
}: {
  cell: ShownWorkCell
  sn: number
  projects: { id: string; name: string }[]
  pending: boolean
  // `refused` puts the row back to what the server holds.
  onSave: (values: Values, refused: () => void) => void
  onRemove: () => void
}) {
  const [values, setValues] = useState<Values>(cell)
  const [held, setHeld] = useState<Values>(cell)
  const [sent, setSent] = useState<Values | null>(null)
  const [confirming, setConfirming] = useState(false)

  // The server's machine changed, as after a save: shown, unless the WS
  // has changed the row again since, which their next save sends.
  if (!same(cell, held)) {
    setHeld(cell)

    if (sent === null || same(values, sent)) {
      setValues(cell)
      setSent(null)
    }
  }

  const waiting = values.status === "in_use" && !values.projectId

  function send(next: Values) {
    setSent(next)
    onSave(next, () => {
      setValues(cell)
      setSent(null)
    })
  }

  function update(next: Values) {
    setValues(next)

    if (!(next.status === "in_use" && !next.projectId)) {
      send(next)
    }
  }

  return (
    <DataRow>
      <DataCell label="SN">
        <span className="tabular-nums">{sn}</span>
      </DataCell>
      <DataCell label="Machine / Work Cell">
        <Input
          aria-label={`Machine / Work Cell, row ${sn}`}
          value={values.name}
          onChange={(event) =>
            setValues({ ...values, name: event.target.value })
          }
          onBlur={() => {
            if (values.name !== cell.name && !waiting) {
              send(values)
            }
          }}
          autoComplete="off"
          className={controlClass}
        />
      </DataCell>
      <DataCell label="Current Status">
        <StatusSelect
          label={`Current Status, row ${sn}`}
          value={values.status}
          onChange={(status) =>
            update({
              ...values,
              status,
              projectId: status === "idle" ? null : values.projectId,
            })
          }
        />
      </DataCell>
      <DataCell label="Assigned Project">
        <ProjectSelect
          label={`Assigned Project, row ${sn}`}
          value={values.projectId}
          onChange={(projectId) => update({ ...values, projectId })}
          projects={projects}
          disabled={values.status === "idle"}
          invalid={waiting}
        />
      </DataCell>
      <DataCell label="Remove" className="@xl:items-center">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${cell.name}`}
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          <TrashIcon aria-hidden />
        </Button>
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {cell.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                It leaves the machines list.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onRemove}>
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DataCell>
    </DataRow>
  )
}

function same(one: Values, other: Values) {
  return (
    one.name === other.name &&
    one.status === other.status &&
    one.projectId === other.projectId
  )
}

const blank: Values = { name: "", status: "idle", projectId: null }

function AddMachine({
  projects,
  onAdd,
  pending,
}: {
  projects: { id: string; name: string }[]
  onAdd: (
    values: Values,
    done: () => void,
    refused: (message: string) => void
  ) => void
  pending: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<Values>(blank)
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Kept open while a machine is being added, so its answer lands
        // on the dialog that sent it.
        if (pending) {
          return
        }

        setOpen(next)
        setValues(blank)
        setError(null)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" className="tile-action" disabled={pending}>
          <PlusIcon aria-hidden weight="bold" />
          Add machine
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add machine</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-name`}>Machine / Work Cell</Label>
            <Input
              id={`${id}-name`}
              value={values.name}
              onChange={(event) =>
                setValues({ ...values, name: event.target.value })
              }
              autoComplete="off"
              className={controlClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-status`}>Current Status</Label>
            <StatusSelect
              id={`${id}-status`}
              value={values.status}
              onChange={(status) =>
                setValues({
                  ...values,
                  status,
                  projectId: status === "idle" ? null : values.projectId,
                })
              }
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-project`}>Assigned Project</Label>
            <ProjectSelect
              id={`${id}-project`}
              value={values.projectId}
              onChange={(projectId) => setValues({ ...values, projectId })}
              projects={projects}
              disabled={values.status === "idle"}
              invalid={false}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            disabled={pending}
            onClick={() => onAdd(values, () => setOpen(false), setError)}
          >
            {pending ? "Adding…" : "Add machine"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
