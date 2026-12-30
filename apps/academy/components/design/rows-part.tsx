import { shownDay } from "@imhogen/engine/fields/shown-day"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { DesignSection, Spec } from "@/components/design/spec"
import { LookFace } from "@/components/look/face"
import { LookFaces } from "@/components/look/faces"
import {
  LookList,
  LookListAction,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookState, RingSign, StateRing } from "@/components/look/state"
import { PhaseRows } from "@/components/projects/road-rows"
import { DEMO_PHASES, DEMO_SUPERVISOR, DEMO_TEAM } from "@/lib/demo-project"
import { phasePath, DEMO_PROJECT_ID } from "@/lib/project-paths"

export function RowsPart() {
  return (
    <DesignSection part="rows">
      <Spec name="One line" job="Each row opens or is followed.">
        <PhaseRows
          phases={DEMO_PHASES.map(({ phase, state, targetDate, isOpened }) => ({
            phase,
            state,
            targetDate,
            href: isOpened
              ? phasePath(DEMO_PROJECT_ID, phase.workbook)
              : undefined,
          }))}
        />
      </Spec>
      <Spec name="More lines" job="Each one more is a whole line.">
        <LookList
          label="Sign-off"
          columns={{
            name: "Name",
            state: "Sign-off",
            action: "Action",
            texts: ["Note"],
          }}
          template="minmax(0, 1fr) max-content max-content"
        >
          <LookListRow
            name={
              <LookListName
                label="Name"
                lead={<LookFace name={DEMO_SUPERVISOR} size="large" />}
              >
                <span className="look-list-title">{DEMO_SUPERVISOR}</span>
                <span>Supervisor</span>
              </LookListName>
            }
            state={
              <LookListState label="Sign-off">
                <LookState kind="signature" is="revision" />
              </LookListState>
            }
            texts={
              <LookListText label="Note">
                Show how the load on the shaft was measured.
              </LookListText>
            }
            action={
              <LookListAction label="Action">
                <Button variant="secondary">Sign</Button>
              </LookListAction>
            }
          />
          <LookListRow
            name={
              <LookListName
                label="Name"
                lead={<LookFace name={DEMO_TEAM[1]!.name} size="large" />}
              >
                <span className="look-list-title">{DEMO_TEAM[1]!.name}</span>
                <span>{DEMO_TEAM[1]!.roleText}</span>
              </LookListName>
            }
            state={
              <LookListState label="Sign-off">
                <LookState kind="signature" is="approved" />
              </LookListState>
            }
            action={<LookListAction label="Action" />}
          />
          <LookListRow
            isQuiet
            name={
              <LookListName
                label="Name"
                lead={<RingSign ring="nobody" className="look-ring-seat" />}
              >
                <span className="look-list-title">Nobody yet</span>
                <span>Test Engineer</span>
              </LookListName>
            }
          />
        </LookList>
      </Spec>
      <Spec name="Faces" job="Who is on it.">
        <LookFaces names={DEMO_TEAM.map(({ name }) => name)} />
      </Spec>
      <Spec name="Table" job="What is typed, compared or added up.">
        <div className="@container min-w-0">
          <TableBox title="Target dates">
            <DataTable
              label="Target dates"
              columns={["Phase", "Gate", "Target date", "Days"]}
              widths="minmax(12rem, 1fr) max-content max-content 6rem"
            >
              {DEMO_PHASES.slice(0, 3).map(({ phase, state, targetDate }) => (
                <DataRow key={phase.number}>
                  <DataCell label="Phase">
                    <span className="look-state">
                      <StateRing kind="phase" is={state} />
                      {phase.name}
                    </span>
                  </DataCell>
                  <DataCell label="Gate">{phase.gate}</DataCell>
                  <DataCell label="Target date">
                    {shownDay(targetDate)}
                  </DataCell>
                  <DataCell label="Days">
                    <Input
                      aria-label={`Days for ${phase.name}`}
                      inputMode="numeric"
                      defaultValue="14"
                    />
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
        </div>
      </Spec>
    </DesignSection>
  )
}
