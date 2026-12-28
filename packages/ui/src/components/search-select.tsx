"use client"

import { useId, useRef, useState, type Ref } from "react"
import { CaretDownIcon } from "@phosphor-icons/react"

import { OptionRow } from "@imhogen/ui/components/option-row"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@imhogen/ui/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import {
  matching,
  optionName,
  tidy,
  type SearchOption,
} from "@imhogen/ui/lib/search-options"

// Drawn as an option of any pick list (.select-item).
const optionClass =
  "min-h-11 rounded-[calc(var(--radius-control)-0.25rem)] px-3 py-2 text-sm wrap-anywhere data-[checked=true]:bg-[var(--surface-chosen)] data-[checked=true]:font-medium data-selected:bg-[var(--surface-tile-hover)] [&>svg]:size-4 [&>svg]:text-primary!"

// A pick list with a search box, for a list too long to read through. A name
// that is not listed can be typed and kept. Closed, it looks like every other
// pick list. By keyboard: Enter, Space or the down arrow opens it, typing
// narrows it, the arrows move, Enter picks, Escape leaves it as it was.
export function SearchSelect({
  id,
  value,
  options,
  onChange,
  onBlur,
  searchLabel,
  maxLength,
  invalid,
  required,
  describedBy,
  ref,
  mayType = true,
  says,
}: {
  id: string
  // An option's value, a name typed in, or "" for nothing yet.
  value: string
  options: SearchOption[]
  onChange: (value: string) => void
  onBlur?: () => void
  // Names the search box, and shows in it while it is empty.
  searchLabel: string
  // The longest name that can be typed.
  maxLength?: number
  invalid?: boolean
  required?: boolean
  describedBy?: string
  ref?: Ref<HTMLButtonElement>
  // Whether a name that is not listed may be typed in.
  mayType?: boolean
  // What the closed field says in place of what is chosen, such as "Change" where
  // that is shown beside it.
  says?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const panel = useId()
  const list = useRef<HTMLDivElement>(null)

  const typed = tidy(search)
  const { found, exact } = matching(options, search)
  const chosen = options.find((option) => option.value === value)

  function show() {
    setSearch("")
    setOpen(true)
  }

  function pick(next: string) {
    onChange(next)
    setOpen(false)
  }

  // Left with a name that fits nothing listed, it is kept, as in a text box.
  // Letters that fit an option were a search, so they are dropped.
  function leave() {
    if (mayType && typed !== "" && found.length === 0) {
      onChange(typed)
    }

    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={(next) => (next ? show() : leave())}>
      <PopoverTrigger asChild>
        <button
          ref={ref}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={panel}
          aria-invalid={invalid}
          aria-required={required || undefined}
          aria-describedby={describedBy}
          className="select-trigger h-auto min-h-[var(--control-height)] py-2"
          data-placeholder={value === "" && !says ? "" : undefined}
          onBlur={onBlur}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault()
              show()
            }
          }}
        >
          <span className="flex min-w-0 flex-1 text-start wrap-anywhere whitespace-normal">
            {says ??
              (chosen ? (
                <Option option={chosen} isClosed />
              ) : (
                value || "Choose"
              ))}
          </span>
          <CaretDownIcon aria-hidden className="select-caret" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        id={panel}
        aria-label={searchLabel}
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
        onEscapeKeyDown={(event) => {
          // Closed here, so that it does not count as leaving.
          event.preventDefault()
          setOpen(false)
        }}
      >
        <Command
          shouldFilter={false}
          // Ctrl+K is the command menu's, where cmdk would move up.
          vimBindings={false}
          label={searchLabel}
          className="rounded-[var(--radius-control)] **:data-[slot=input-group]:h-10! **:data-[slot=input-group]:rounded-[var(--radius-control)]"
        >
          <CommandInput
            value={search}
            onValueChange={(next) => {
              setSearch(next)
              list.current?.scrollTo({ top: 0 })
            }}
            placeholder={searchLabel}
            maxLength={maxLength}
            className="text-base"
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                event.preventDefault()
                leave()
              }
            }}
          />
          <CommandList ref={list} label={searchLabel}>
            <CommandGroup>
              {found.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`option:${option.value}`}
                  aria-label={[optionName(option), option.detail]
                    .filter(Boolean)
                    .join(", ")}
                  data-checked={option.value === value}
                  className={optionClass}
                  onSelect={() => pick(option.value)}
                >
                  <Option option={option} />
                </CommandItem>
              ))}
              {mayType && typed === "" && value !== "" && !chosen && (
                <CommandItem
                  value={`typed:${value}`}
                  data-checked
                  className={optionClass}
                  onSelect={() => pick(value)}
                >
                  {value}
                </CommandItem>
              )}
              {mayType && typed !== "" && !exact && (
                <CommandItem
                  value={`typed:${typed}`}
                  className={optionClass}
                  onSelect={() => pick(typed)}
                >
                  Use “{typed}”
                </CommandItem>
              )}
            </CommandGroup>
            {!mayType && found.length === 0 && (
              <p role="status" className="px-3 py-4 text-sm">
                Nothing fits. Try other words.
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function Option({
  option,
  isClosed = false,
}: {
  option: SearchOption
  isClosed?: boolean
}) {
  return (
    <OptionRow
      mark={option.mark}
      label={
        <span className="flex flex-col whitespace-normal">
          {option.label}
          {option.detail && !isClosed && (
            <span className="text-xs text-muted-foreground">
              {option.detail}
            </span>
          )}
        </span>
      }
    />
  )
}
