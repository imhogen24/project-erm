import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"

export type HistoryLine = { id: string; day: string; who: string; what: string }

// What was done to a payment or a voucher, the newest first.
export function HistoryBox({ lines }: { lines: readonly HistoryLine[] }) {
  return (
    <LookBlock title="History">
      <LookList
        label="History"
        columns={{ name: "What", facts: ["Who", "Date"] }}
        template="minmax(0, 1fr) minmax(6rem, max-content) max-content"
      >
        {lines.map(({ id, day, who, what }) => (
          <LookListRow
            key={id}
            name={
              <LookListName label="What">
                <span className="look-list-title whitespace-pre-line">
                  {what}
                </span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Who">{who}</LookListFact>
                <LookListFact label="Date">
                  <span className="whitespace-nowrap tabular-nums">{day}</span>
                </LookListFact>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
