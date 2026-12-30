import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookChip } from "@/components/look/panel"
import { ChangeLimit } from "@/components/limits/change-limit"
import { ChangeReviewMinutes } from "@/components/limits/change-review-minutes"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { dayOf } from "@/lib/project-calendar"
import { limitRules, NOT_SET, numberText } from "@/lib/project-limits"
import type { ProjectLimits } from "@/lib/work-screens"

function LastChanged({ change }: { change?: { at: Date; by: string } | null }) {
  return (
    <LookListFact label="Last changed" says>
      {change ? (
        <>
          <span className="whitespace-nowrap">
            {shownDay(dayOf(change.at))}
          </span>
          <span>{change.by}</span>
        </>
      ) : (
        "-"
      )}
    </LookListFact>
  )
}

const LIMITS = "Limits of this project"

// The numbers the project's checks read: what each may be, as large as its name, then where
// it counts.
export function LimitsBox({
  projectId,
  limits,
  mayChange,
}: {
  projectId: string
} & Pick<ProjectLimits, "limits" | "mayChange">) {
  return (
    <LookBlock title={LIMITS} count={limits.length || undefined}>
      {limits.length === 0 ? (
        <LookNothing title="No limits yet" />
      ) : (
        <LookList
          hasHead
          label={LIMITS}
          columns={{
            name: "Limit",
            facts: ["Value", "Used in", "Last changed"],
            action: mayChange ? "Change" : undefined,
          }}
          template={`minmax(0, 0.9fr) 10rem minmax(0, 1.6fr) 8rem ${mayChange ? "max-content" : ""}`}
        >
          {limits.map((limit) => (
            <LookListRow
              key={limit.key}
              name={
                <LookListName label="Limit">
                  <span className="look-list-title">{limit.name}</span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Value">
                    {limit.value === null ? (
                      <span>{NOT_SET}</span>
                    ) : (
                      <span className="look-ink-full tabular-nums">
                        {limitRules[limit.rule]}{" "}
                        {numberText(limit.value, limit.decimals)}
                        {limit.unit && ` ${limit.unit}`}
                      </span>
                    )}
                    {limit.value === null && (
                      <span>
                        {limitRules[limit.rule]}
                        {limit.unit && `, ${limit.unit}`}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Used in" says>
                    {limit.usedIn.length === 0
                      ? "-"
                      : limit.usedIn.map(({ phase, checks }) => (
                          <span key={phase}>
                            {phase}{" "}
                            <span className="look-ink-quiet">
                              {checks.join(", ")}
                            </span>
                          </span>
                        ))}
                  </LookListFact>
                  <LastChanged change={limit.lastChanged} />
                </>
              }
              action={
                mayChange && (
                  <LookListAction label="Change">
                    <ChangeLimit
                      projectId={projectId}
                      limit={limit.key}
                      name={limit.name}
                      value={limit.value === null ? "" : String(limit.value)}
                    />
                  </LookListAction>
                )
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

// The workspace's own rule on an approval.
export function ApprovalBox({
  projectId,
  approval,
}: {
  projectId: string
} & Pick<ProjectLimits, "approval">) {
  return (
    <LookBlock title="Approval">
      <LookList
        label="Approval"
        columns={{
          name: "Rule",
          state: "Value",
          facts: ["Applies to", "Last changed"],
          action: approval.mayChange ? "Change" : undefined,
        }}
        template={`minmax(0, 1.4fr) minmax(0, 1fr) 13rem max-content ${approval.mayChange ? "max-content" : ""}`}
      >
        <LookListRow
          name={
            <LookListName label="Rule">
              <span className="look-list-title">
                Finished review minutes before a phase is approved
              </span>
            </LookListName>
          }
          state={
            <LookListState label="Value">
              <LookChip>
                {approval.required ? "Required" : "Not required"}
              </LookChip>
            </LookListState>
          }
          facts={
            <>
              <LookListFact label="Applies to">
                Every project in {approval.workspaceName}
              </LookListFact>
              <LastChanged change={approval.lastChanged} />
            </>
          }
          action={
            approval.mayChange && (
              <LookListAction label="Change">
                <ChangeReviewMinutes
                  projectId={projectId}
                  required={approval.required}
                  workspaceName={approval.workspaceName}
                />
              </LookListAction>
            )
          }
        />
      </LookList>
    </LookBlock>
  )
}
