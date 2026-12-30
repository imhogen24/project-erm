import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"

export type HistoryLine = { id: string; day: string; who: string; what: string }

// What was done to a payment or a voucher, the newest first.
export function HistoryBox({ lines }: { lines: readonly HistoryLine[] }) {
  return (
    <LookPart title="History">
      <LookList
        label="History"
        columns={["What", "Who", "Date"]}
        widths="minmax(0, 1fr) minmax(6rem, max-content) max-content"
      >
        {lines.map(({ id, day, who, what }) => (
          <LookEntry key={id}>
            <LookEntryName>
              <span className="whitespace-pre-line">{what}</span>
            </LookEntryName>
            <LookEntryFact isLong>{who}</LookEntryFact>
            <LookEntryFact className="whitespace-nowrap tabular-nums">
              {day}
            </LookEntryFact>
          </LookEntry>
        ))}
      </LookList>
    </LookPart>
  )
}
