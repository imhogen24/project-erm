import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import type { DialPart } from "@/components/look/dial"
import { shareStateNames, type ShownShares } from "@/lib/closing-shares"

// The paid ones first, so the dial fills from its top.
const ORDER: DialPart[] = ["done", "open", "waiting"]

// An arc of the dial for each share: lit once it is paid, and half lit while its payment is
// on its way.
export const shareParts = ({ rows }: ShownShares): DialPart[] =>
  rows
    .map(({ state }): DialPart =>
      state === "paid" ? "done" : state === "checking" ? "open" : "waiting"
    )
    .toSorted((one, other) => ORDER.indexOf(one) - ORDER.indexOf(other))

// "2 of 4 shares paid" on two lines, for the middle of the dial.
export const shareWords = ({ heading }: ShownShares) => {
  const [count, ...rest] = heading.split(/ (?=shares)/)

  return [count!, rest.join(" ")] as const
}

// What each student on the team pays of a fee that is split, the leader first.
export function SharesBox({
  shares: { heading, rows, nobodys },
}: {
  shares: ShownShares
}) {
  return (
    <LookPart title="Shares" note={heading}>
      <LookList
        label="Shares"
        columns={["Student", "Share", "State"]}
        widths="minmax(12rem, 1fr) max-content 6rem"
      >
        {rows.map(({ id, student, share, state }) => (
          <LookEntry key={id}>
            <LookEntryName sign={<LookFace name={student} />}>
              {student}
            </LookEntryName>
            <LookEntryFact className="whitespace-nowrap tabular-nums">
              {share}
            </LookEntryFact>
            <LookEntryState>
              <span
                className="status-chip w-fit"
                data-open={state === "waiting"}
              >
                {shareStateNames[state]}
              </span>
            </LookEntryState>
          </LookEntry>
        ))}
      </LookList>
      {nobodys && <p className="look-part-words">{nobodys}</p>}
    </LookPart>
  )
}
