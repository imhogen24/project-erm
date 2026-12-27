"use client"

import { ChatCircleIcon } from "@phosphor-icons/react"
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"

import {
  CommentThreads,
  isAbout,
  useDrafts,
  type CommentSource,
  type ShownRow,
  type ShownThread,
} from "@imhogen/ui/components/comment-threads"
import { CountBadge } from "@imhogen/ui/components/count-badge"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@imhogen/ui/components/ui/sheet"
import {
  leaveCommentLink,
  useCommentLink,
} from "@imhogen/ui/lib/use-comment-link"

type At = Pick<ShownRow, "field" | "key">

type Rows = {
  // Whether the rows of this table take comments.
  takes: (field: string) => boolean
  threadsOn: (row: At) => ShownThread[]
  // The rows with a thread, and whether each was there as the page was read.
  commented: (At & { isThere: boolean })[]
  canWrite: boolean
  open: (row: ShownRow) => void
  // Brings the row into view and opens its panel.
  show: (row: ShownRow) => void
}

const RowsContext = createContext<Rows | null>(null)

// The comments on the rows of the screen, for its tables and its Comments box.
// Null where there are none: in an app without them, on a screen nobody saved yet
// and on an earlier version.
export const useRowComments = () => useContext(RowsContext)

const isSame = (one: At, other: At) =>
  one.field === other.field && one.key === other.key

const nameOf = ({ field, key }: At) => JSON.stringify([field, key])

// The row's button as it is on the page now. A grid draws its rows twice, for a
// phone and for a wide screen, and hides one.
const buttonOf = (row: At) =>
  [...document.querySelectorAll<HTMLElement>("[data-comment-row]")].find(
    (button) =>
      button.dataset.commentRow === nameOf(row) && button.offsetParent !== null
  )

const bringIntoView = (row: At) =>
  buttonOf(row)?.scrollIntoView({ block: "center", inline: "nearest" })

// Around a screen's sheet and its Comments box: hands the tables inside it what
// their row buttons show, and draws the one panel they open. It is drawn here, not
// in a row, because the sheet is a form and so is the box in the panel.
// It stays around the sheet while there is nothing to comment on yet, so the sheet
// is never drawn anew, with what is typed in it, once there is.
export function RowComments({
  comments,
  tables,
  children,
}: {
  // Null on a screen nobody has saved yet: there are no buttons then.
  comments: CommentSource | null
  // The keys of the tables whose rows take comments.
  tables: readonly string[]
  children: ReactNode
}) {
  const { threads = [], canWrite = true } = comments ?? {}
  const [drafts, setDraft] = useDrafts()
  // The row whose panel is open.
  const [row, setRow] = useState<ShownRow>()

  // A notification's link opens the panel of the row its comment is on, also in place
  // of one opened by hand. Closing the panel takes the comment out of the address, so
  // the same link opens it again.
  const target = useCommentLink()
  const linkedThread = threads.find((thread) => isAbout(thread, target))
  const linked = linkedThread?.row
  const linkedRow = linked?.isThere ? linked : undefined
  const [followed, setFollowed] = useState("")

  // A link to a comment on the whole screen, or on a row that was removed, closes the
  // panel, as that comment is under the sheet. An address that only lost its comment,
  // as when a thread is folded, leaves the panel as it is.
  if (target !== followed && (linkedThread || target === "")) {
    setFollowed(target)

    if (target !== "") {
      setRow(linkedRow)
    }
  }

  // Kept while the panel closes.
  const [last, setLast] = useState<ShownRow>()

  if (row && (!last || !isSame(row, last) || row.name !== last.name)) {
    setLast(row)
  }

  const linkedName = linkedRow && nameOf(linkedRow)

  useEffect(() => {
    if (linkedName) {
      // SAFETY: nameOf wrote it, from a table's key and a row's.
      const [field, key] = JSON.parse(linkedName) as [string, string]

      requestAnimationFrame(() => bringIntoView({ field, key }))
    }
  }, [target, linkedName])

  const threadsOn = (at: At) =>
    threads.filter((thread) => thread.row && isSame(thread.row, at))

  const shownThreads = last ? threadsOn(last) : []

  return (
    <RowsContext.Provider
      value={
        comments && {
          takes: (field) => tables.includes(field),
          threadsOn,
          commented: threads.flatMap((thread) => thread.row ?? []),
          canWrite,
          open: setRow,
          show: (at) => {
            bringIntoView(at)
            setRow(at)
          },
        }
      }
    >
      {children}
      <Sheet
        open={row !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setRow(undefined)
            leaveCommentLink()
          }
        }}
      >
        <SheetContent
          side="right"
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
          onOpenAutoFocus={(event) => {
            event.preventDefault()

            // SAFETY: Radix sends this from the panel's own element.
            const panel = event.currentTarget as HTMLElement

            // On a row without comments the person came to write one.
            const box =
              shownThreads.length === 0 && panel.querySelector("textarea")

            ;(box || panel).focus()
          }}
          // The page stays where it was scrolled.
          onCloseAutoFocus={(event) => {
            event.preventDefault()

            const back =
              (last && buttonOf(last)) ??
              document.querySelector<HTMLElement>("[data-comments]")

            back?.focus({ preventScroll: true })
          }}
        >
          {comments && last && (
            <>
              <SheetHeader className="border-b pr-14">
                <SheetTitle className="text-lg wrap-anywhere">
                  {last.name}
                </SheetTitle>
                <SheetDescription className="text-sm">
                  {last.table}
                </SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <CommentThreads
                  // Another row is another list.
                  key={nameOf(last)}
                  {...comments}
                  threads={shownThreads}
                  row={last}
                  drafts={drafts}
                  setDraft={setDraft}
                  target={target}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </RowsContext.Provider>
  )
}

// The button in a row's first cell that opens its comments, with the number of open
// ones. Someone who only reads has it only on a row with comments. It draws nothing
// where rows take none.
export function RowCommentButton({ row }: { row: ShownRow }) {
  const comments = useRowComments()

  if (!comments?.takes(row.field)) {
    return null
  }

  const threads = comments.threadsOn(row)

  if (threads.length === 0 && !comments.canWrite) {
    return null
  }

  const open = threads.filter(({ resolved }) => !resolved).length

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-haspopup="dialog"
      aria-label={`Comments on ${row.name}${open > 0 ? `, ${open} open` : ""}`}
      data-comment-row={nameOf(row)}
      className="-my-1 min-w-8 px-1.5 text-muted-foreground"
      onClick={() => comments.open(row)}
    >
      <ChatCircleIcon
        aria-hidden
        weight={threads.length > 0 ? "fill" : "regular"}
      />
      <CountBadge count={open} one="open" many="open" />
    </Button>
  )
}
