import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import type { FinalMinutes } from "@/lib/minutes/shown"

const DATE = "whitespace-nowrap tabular-nums"

// Under final minutes: who signed them off, and what was corrected since.
export function FinalBoxes({
  final: { signedOff, corrections },
}: {
  final: FinalMinutes
}) {
  return (
    <>
      <LookPart title="Signed off">
        <LookList
          label="Signed off"
          columns={["Person and role", "Decision", "Date"]}
          widths="minmax(10rem, 1fr) max-content minmax(max-content, 6rem)"
        >
          {signedOff.map(({ role, person, decision, date }) => (
            <LookEntry key={role}>
              <LookEntryName sign={<LookFace name={person} />} under={role}>
                {person}
              </LookEntryName>
              <LookEntryFact isStrong>{decision}</LookEntryFact>
              <LookEntryFact isNone={!date} className={DATE}>
                {date && shownDay(date)}
              </LookEntryFact>
            </LookEntry>
          ))}
        </LookList>
      </LookPart>
      {corrections.length > 0 && (
        <LookPart title="Corrections" count={corrections.length}>
          <LookList
            label="Corrections"
            columns={["Correction", "By", "Date"]}
            widths="minmax(0, 1fr) minmax(6rem, max-content) max-content"
          >
            {corrections.map(({ id, text, person, date }) => (
              <LookEntry key={id}>
                <LookEntryName>
                  <span className="whitespace-pre-line">{text}</span>
                </LookEntryName>
                <LookEntryFact isLong>{person}</LookEntryFact>
                <LookEntryFact isNone={!date} className={DATE}>
                  {date && shownDay(date)}
                </LookEntryFact>
              </LookEntry>
            ))}
          </LookList>
        </LookPart>
      )}
    </>
  )
}
