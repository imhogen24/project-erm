import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookMessage } from "@/components/look/message"
import { LookBlock, LookNothing } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { Line, LineLink } from "@/components/table-line"
import { dayOf } from "@/lib/project-calendar"
import type { OriginView } from "@/lib/origin-view"

const BROUGHT = "What it brought"

// What a project was started from, and the facts it brought, beside what the source
// says now where that is something else. Nobody types here.
export function OriginBoxes({
  origin: {
    source,
    result,
    phase,
    version,
    started,
    sentBack,
    facts,
    hasChanged,
    note,
  },
}: {
  origin: OriginView
}) {
  return (
    <>
      <LookBlock title="Started from">
        <LookDetails>
          <LookDetail label="Project">
            {source.path ? (
              <LineLink typed href={source.path}>
                {source.title}
              </LineLink>
            ) : (
              <Line typed>{source.title}</Line>
            )}
            <Line quiet className="tabular-nums">
              {source.code}
            </Line>
          </LookDetail>
          <LookDetail label="Result">
            <Line typed>
              {result.id} {result.name}
            </Line>
          </LookDetail>
          <LookDetail label="Phase">
            <Line>
              {phase}, Version {version}
            </Line>
          </LookDetail>
          <LookDetail label="Started">
            <Line>
              {shownDay(dayOf(started.at))}, by {started.by}
            </Line>
          </LookDetail>
          {sentBack && (
            <LookDetail label="Sent back">
              <Line>
                {sentBack.refused ??
                  [
                    "Size and parts list",
                    ...(sentBack.at ? [shownDay(dayOf(sentBack.at))] : []),
                  ].join(", ")}
              </Line>
            </LookDetail>
          )}
        </LookDetails>
      </LookBlock>
      {note && <LookMessage role="note">{note}</LookMessage>}
      <LookBlock title={BROUGHT} count={facts.length || undefined}>
        {facts.length === 0 ? (
          <LookNothing title="No facts" />
        ) : (
          <LookList
            hasHead={hasChanged}
            label={BROUGHT}
            columns={{
              name: "What",
              facts: ["Value", ...(hasChanged ? ["Now"] : [])],
            }}
            template={`minmax(0, 0.8fr) minmax(0, 1.4fr) ${hasChanged ? "minmax(0, 1.4fr)" : ""}`}
          >
            {facts.map(({ key, label, value, now }) => (
              <LookListRow
                key={key}
                name={
                  <LookListName label="What">
                    <span>{label}</span>
                  </LookListName>
                }
                facts={
                  <>
                    <LookListFact label="Value">
                      <Line typed className="look-ink-full">
                        {value ?? "-"}
                      </Line>
                    </LookListFact>
                    {hasChanged && (
                      <LookListFact label="Now" says>
                        <Line
                          typed
                          className={
                            now === undefined ? undefined : "look-ink-full"
                          }
                        >
                          {now ?? "-"}
                        </Line>
                      </LookListFact>
                    )}
                  </>
                }
              />
            ))}
          </LookList>
        )}
      </LookBlock>
    </>
  )
}
