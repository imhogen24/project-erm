import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import type { FinalMinutes } from "@/lib/minutes/shown"

const DateFact = ({ date }: { date: string | null }) => (
  <LookListFact label="Date">
    {date && (
      <span className="whitespace-nowrap tabular-nums">{shownDay(date)}</span>
    )}
  </LookListFact>
)

// Under final minutes: who signed them off, and what was corrected since.
export function FinalBoxes({
  final: { signedOff, corrections },
}: {
  final: FinalMinutes
}) {
  return (
    <>
      <LookBlock title="Signed off">
        <LookList
          label="Signed off"
          columns={{ name: "Person and role", facts: ["Decision", "Date"] }}
          template="minmax(10rem, 1fr) max-content minmax(max-content, 6rem)"
        >
          {signedOff.map(({ role, person, decision, date }) => (
            <LookListRow
              key={role}
              name={
                <LookListName
                  label="Person and role"
                  lead={<LookFace name={person} size="large" />}
                >
                  <span className="look-list-title">{person}</span>
                  <span>{role}</span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Decision">
                    <span className="text-foreground">{decision}</span>
                  </LookListFact>
                  <DateFact date={date} />
                </>
              }
            />
          ))}
        </LookList>
      </LookBlock>
      {corrections.length > 0 && (
        <LookBlock title="Corrections" count={corrections.length}>
          <LookList
            label="Corrections"
            columns={{ name: "Correction", facts: ["By", "Date"] }}
            template="minmax(0, 1fr) minmax(6rem, max-content) max-content"
          >
            {corrections.map(({ id, text, person, date }) => (
              <LookListRow
                key={id}
                name={
                  <LookListName label="Correction">
                    <span className="look-list-title whitespace-pre-line">
                      {text}
                    </span>
                  </LookListName>
                }
                facts={
                  <>
                    <LookListFact label="By">{person}</LookListFact>
                    <DateFact date={date} />
                  </>
                }
              />
            ))}
          </LookList>
        </LookBlock>
      )}
    </>
  )
}
