"use client"

import { AtIcon } from "@phosphor-icons/react"
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { Label } from "@imhogen/ui/components/ui/label"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@imhogen/ui/components/ui/popover"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { openMention } from "@imhogen/engine/fields/mentions"

// Someone who can be mentioned, with their roles in full.
export type MentionablePerson = { name: string; roles: string }

const LONGEST = 5000

const count = new Intl.NumberFormat("en-US")

const holds = (name: string, typed: string) =>
  name.toLocaleLowerCase().includes(typed.toLocaleLowerCase())

// The box a comment or a reply is written in, with its buttons. Typing @ at the
// start or after a space lists the people who can be mentioned; typing on narrows
// the list, the arrows move, Enter, Tab or a tap picks, and Escape closes only the
// list. The caret never leaves the box. With nobody to mention, as in an app
// without mentions, @ is ordinary text and there is no Mention button.
export function CommentForm({
  label,
  value,
  rows,
  people,
  pending,
  problem,
  autoFocus,
  className,
  name,
  onChange,
  onSend,
  children,
}: {
  label: string
  value: string
  rows: number
  people: readonly MentionablePerson[]
  pending: boolean
  // Why the server refused what was sent.
  problem?: string
  autoFocus?: boolean
  className?: string
  // What the thread list finds the box by, to put the keyboard back in it.
  name: string
  onChange: (value: string) => void
  onSend: () => void
  // The buttons, given the Mention button and whether it can be sent.
  children: (mention: ReactNode, canSend: boolean) => ReactNode
}) {
  const id = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLUListElement>(null)
  // Where the caret is. Undefined before the box was used.
  const [caret, setCaret] = useState<number>()
  // Where the caret goes once the text is drawn, after a pick.
  const goTo = useRef<number>(undefined)
  const [active, setActive] = useState(0)
  // The place of the @ whose list was closed by hand.
  const [closedAt, setClosedAt] = useState<number>()
  const [isIn, setIsIn] = useState(false)

  const mention = caret === undefined ? undefined : openMention(value, caret)

  const found = mention
    ? people.filter(({ name: each }) => holds(each, mention.typed))
    : []

  const isOpen =
    isIn && !pending && found.length > 0 && mention?.at !== closedAt

  const current = Math.min(active, found.length - 1)
  const optionId = (index: number) => `${id}-option-${index}`

  useLayoutEffect(() => {
    if (goTo.current !== undefined) {
      box.current?.setSelectionRange(goTo.current, goTo.current)
      goTo.current = undefined
    }
  }, [value])

  function write(next: string, at: number) {
    onChange(next)
    goTo.current = at
    setCaret(at)
    setActive(0)
    setClosedAt(undefined)
  }

  function pick({ name: picked }: MentionablePerson) {
    if (!mention || caret === undefined) {
      return
    }

    const before = `${value.slice(0, mention.at)}@${picked} `

    write(`${before}${value.slice(caret).replace(/^ /, "")}`, before.length)
  }

  // As typing @ does, for a keyboard that hides the key.
  function startMention() {
    // The box is emptied once its text is sent, and the caret was after it.
    const at = Math.min(caret ?? value.length, value.length)

    box.current?.focus()

    if (openMention(value, at)) {
      setCaret(at)
      setClosedAt(undefined)

      return
    }

    const sign = at === 0 || /\s$/.test(value.slice(0, at)) ? "@" : " @"

    write(`${value.slice(0, at)}${sign}${value.slice(at)}`, at + sign.length)
  }

  function move(by: number) {
    const next = (current + by + found.length) % found.length

    setActive(next)
    list.current?.children[next]?.scrollIntoView({ block: "nearest" })
  }

  const isTooLong = value.length > LONGEST

  const said = isTooLong
    ? `${count.format(value.length)} of ${count.format(LONGEST)} characters`
    : problem

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      <Popover
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) {
            setClosedAt(mention?.at)
          }
        }}
      >
        <PopoverAnchor asChild>
          <Textarea
            ref={box}
            id={id}
            data-comment-box={name}
            value={value}
            rows={rows}
            autoFocus={autoFocus}
            className="bg-background"
            readOnly={pending}
            aria-required
            aria-invalid={said ? true : undefined}
            aria-describedby={said ? `${id}-said` : undefined}
            aria-autocomplete={people.length > 0 ? "list" : undefined}
            aria-controls={isOpen ? `${id}-list` : undefined}
            aria-activedescendant={isOpen ? optionId(current) : undefined}
            onChange={(event) => {
              const at = event.target.selectionEnd

              onChange(event.target.value)
              setCaret(at)
              setActive(0)

              // Another @, though it may be in the place of the one before.
              if (!openMention(event.target.value, at)) {
                setClosedAt(undefined)
              }
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionEnd)}
            onFocus={() => setIsIn(true)}
            onBlur={() => setIsIn(false)}
            onKeyDown={(event) => {
              if (!isOpen || event.nativeEvent.isComposing) {
                return
              }

              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault()
                move(event.key === "ArrowDown" ? 1 : -1)
              } else if (
                event.key === "Enter" ||
                (event.key === "Tab" && !event.shiftKey)
              ) {
                event.preventDefault()
                pick(found[current]!)
              }
            }}
          />
        </PopoverAnchor>
        <PopoverContent
          align="start"
          className="max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) overflow-y-auto p-1"
          // Typing goes on in the box, which is outside the list.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target === box.current) {
              event.preventDefault()
            }
          }}
        >
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label="People to mention"
          >
            {found.map((person, index) => (
              <li
                key={`${index}-${person.name}`}
                id={optionId(index)}
                role="option"
                aria-selected={index === current}
                className="flex min-h-11 cursor-default items-center rounded-[calc(var(--radius-control)-0.25rem)] px-3 py-2 text-sm wrap-anywhere select-none aria-selected:bg-[var(--surface-tile-hover)]"
                onPointerMove={() => setActive(index)}
                // The box keeps the caret.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(person)}
              >
                <span>
                  {person.name}
                  <span className="text-muted-foreground">
                    , {person.roles}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
      {said && (
        <p id={`${id}-said`} role="alert" className="text-sm text-destructive">
          {said}
        </p>
      )}
      {children(
        people.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="tile-action"
            disabled={pending}
            onClick={startMention}
          >
            <AtIcon aria-hidden />
            Mention
          </Button>
        ),
        !pending && !isTooLong && value.trim() !== ""
      )}
    </form>
  )
}
