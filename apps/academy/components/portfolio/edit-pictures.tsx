"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import { useRef, useState, type ComponentProps } from "react"
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form"

import { PictureView } from "@imhogen/ui/components/picture-view"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { TextField } from "@/components/projects/text-field"
import {
  MOST_PICTURES,
  pictureFields,
  portfolioMessages,
  type PictureFields,
} from "@/lib/portfolio"
import { savePicturesAction } from "@/lib/portfolio-actions"

import { useShownSave } from "./use-shown-save"

export type PictureOption = { fileId: string; name: string; src: string }

type Props = {
  projectId: string
  revision: number
  pictures: PictureFields["pictures"]
  options: PictureOption[]
}

type Direction = "up" | "down"

const RowButton = (props: ComponentProps<typeof Button>) => (
  <Button
    type="button"
    variant="secondary"
    size="icon"
    className="tile-action size-12 shrink-0"
    {...props}
  />
)

function PicturesForm({
  projectId,
  revision,
  pictures,
  options,
  save,
}: Props & { save: SaveForm }) {
  // The page these were read from, also when it is read again behind the dialog.
  const [seen] = useState(revision)
  const untilShown = useShownSave()
  const [tooMany, setTooMany] = useState<string>()
  const [moved, setMoved] = useState("")
  const box = useRef<HTMLDivElement>(null)

  const { control, formState, handleSubmit, setError, trigger } =
    useForm<PictureFields>({
      resolver: zodResolver(pictureFields, undefined, { raw: true }),
      defaultValues: { pictures },
      // `focusOnWrong` does it, in the order of the page.
      shouldFocusError: false,
    })

  const rows = useFieldArray({ control, name: "pictures" })

  const focusOn = (...selectors: string[]) =>
    requestAnimationFrame(() => {
      selectors
        .map((each) => box.current?.querySelector<HTMLElement>(each))
        .find((element) => element)
        ?.focus()
    })

  const focusOnWrong = () => focusOn('[aria-invalid="true"]')

  // One picture twice is a mistake of two rows, so a change to either checks all of
  // them, once the form was sent.
  function checkPicks(count = rows.fields.length) {
    if (formState.isSubmitted) {
      void trigger(
        Array.from(
          { length: count },
          (_, index) => `pictures.${index}.picture` as const
        )
      )
    }
  }

  function add() {
    if (rows.fields.length >= MOST_PICTURES) {
      setTooMany(portfolioMessages.tooManyPictures)

      return
    }

    rows.append(
      { picture: "", caption: "" },
      { focusName: `pictures.${rows.fields.length}.picture` }
    )
  }

  function remove(index: number) {
    setTooMany(undefined)
    rows.remove(index)
    checkPicks(rows.fields.length - 1)
    focusOn(
      `[data-remove="${index}"]`,
      `[data-remove="${index - 1}"]`,
      "[data-add]"
    )
  }

  function move(index: number, direction: Direction) {
    const to = direction === "up" ? index - 1 : index + 1

    rows.move(index, to)
    checkPicks()
    setMoved(
      `Picture ${index + 1} is now picture ${to + 1} of ${rows.fields.length}`
    )
    focusOn(`[data-${direction}="${to}"]`, `[data-row="${to}"] [data-move]`)
  }

  const sendRows = (values: PictureFields) => {
    setTooMany(undefined)

    return save(
      () => untilShown(() => savePicturesAction(projectId, seen, values)),
      ({ pictures: whole, ...errors }) => {
        setTooMany(whole?.[0])

        // Each is named by its row, such as "pictures.0.caption".
        Object.entries(errors).forEach(([name, messages]) => {
          if (messages?.[0]) {
            // SAFETY: the server names the fields as this form does (savePictures).
            setError(name as FieldPath<PictureFields>, { message: messages[0] })
          }
        })
        focusOnWrong()
      }
    )
  }

  const picked = useWatch({ control, name: "pictures" })

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={() => void handleSubmit(sendRows, focusOnWrong)()}
    >
      <div ref={box} className="flex flex-col border">
        {rows.fields.map(({ id }, index) => {
          const option = options.find(
            ({ fileId }) => fileId === picked[index]?.picture
          )

          return (
            <div
              key={id}
              role="group"
              aria-label={`Picture ${index + 1}`}
              data-row={index}
              className="flex min-w-0 flex-col gap-4 border-b p-4"
            >
              <div className="flex min-h-12 items-center justify-between gap-3">
                <h3 className="text-sm font-medium">Picture {index + 1}</h3>
                <div className="flex gap-2">
                  {index > 0 && (
                    <RowButton
                      aria-label={`Move up, picture ${index + 1}`}
                      title="Move up"
                      data-move
                      data-up={index}
                      onClick={() => move(index, "up")}
                    >
                      <ArrowUpIcon aria-hidden className="size-5" />
                    </RowButton>
                  )}
                  {index < rows.fields.length - 1 && (
                    <RowButton
                      aria-label={`Move down, picture ${index + 1}`}
                      title="Move down"
                      data-move
                      data-down={index}
                      onClick={() => move(index, "down")}
                    >
                      <ArrowDownIcon aria-hidden className="size-5" />
                    </RowButton>
                  )}
                  <RowButton
                    aria-label={`Remove picture ${index + 1}`}
                    title="Remove"
                    data-remove={index}
                    onClick={() => remove(index)}
                  >
                    <TrashIcon aria-hidden className="size-5" />
                  </RowButton>
                </div>
              </div>
              <Controller
                name={`pictures.${index}.picture`}
                control={control}
                render={({ field, fieldState }) => (
                  <DialogField
                    required
                    label="Picture *"
                    error={fieldState.error}
                  >
                    {(props) => (
                      <Select
                        value={field.value}
                        onValueChange={(next) => {
                          field.onChange(next)
                          checkPicks()
                        }}
                      >
                        <SelectTrigger
                          ref={field.ref}
                          onBlur={field.onBlur}
                          {...props}
                          className="h-auto min-h-12 py-2 whitespace-normal"
                        >
                          <SelectValue placeholder="Choose" />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map(({ fileId, name, src }) => (
                            <SelectItem key={fileId} value={fileId}>
                              <span className="flex min-w-0 items-center gap-3 text-start whitespace-normal">
                                {/* eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised */}
                                <img
                                  src={src}
                                  alt=""
                                  loading="lazy"
                                  className="size-12 shrink-0 bg-white object-contain"
                                />
                                <span className="min-w-0 [overflow-wrap:anywhere]">
                                  {name}
                                </span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </DialogField>
                )}
              />
              {option && (
                <PictureView
                  size="small"
                  src={option.src}
                  label={option.name}
                />
              )}
              <TextField
                control={control}
                name={`pictures.${index}.caption`}
                label="Caption *"
                required
              />
            </div>
          )
        })}
        <div className="flex flex-col gap-3 p-4">
          <Button
            type="button"
            variant="secondary"
            data-add
            className="tile-action w-fit"
            onClick={add}
          >
            <PlusIcon aria-hidden />
            Add picture
          </Button>
          {tooMany && (
            <FieldError role="alert" className="text-sm">
              {tooMany}
            </FieldError>
          )}
        </div>
        <p role="status" className="sr-only">
          {moved}
        </p>
      </div>
    </DialogForm>
  )
}

export function EditPictures(props: Props) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      isWide
      title="Pictures"
      onClose={onClose}
      trigger={
        <Button variant="secondary" aria-label="Edit pictures">
          Edit
        </Button>
      }
    >
      {(save) => <PicturesForm {...props} save={saving(save)} />}
    </FormDialog>
  )
}
