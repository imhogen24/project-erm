"use client"

import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Sheet, SheetTrigger } from "@imhogen/ui/components/ui/sheet"
import { AskFirst } from "@/components/ask-first"
import { DesignSection, Spec } from "@/components/design/spec"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookDial } from "@/components/look/dial"
import { LookDialPanel } from "@/components/look/dial-panel"
import { LookDrawer, LookDrawerBar } from "@/components/look/drawer"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookNextRow } from "@/components/look/next-row"
import { LookToolHead } from "@/components/look/tool-head"
import type { DemoMember } from "@/lib/demo-project"

export function PanelsPart({
  phases,
  team,
  problem,
}: {
  phases: readonly string[]
  team: readonly DemoMember[]
  problem: string
}) {
  const [isDeleted, setIsDeleted] = useState(false)

  return (
    <DesignSection part="panels">
      <Spec name="Head of a page" job="The way back, the name, its state.">
        <LookToolHead
          title="P1.1 Design Brief"
          titleAs="h4"
          state="submitted"
          back={{ href: "#panels", name: "Overview" }}
          project={{ name: "Cassava peeler", route: "Product design" }}
          iteration={2}
          control={[
            { label: "Prepared by", value: team[0]?.name },
            { label: "Date checked", value: "-" },
          ]}
          action={<Button variant="secondary">Import data</Button>}
        />
      </Spec>
      <Spec name="Panel" job="What is next, once on a page.">
        <LookDialPanel
          label="Example of a panel"
          headline="3 answers missing"
          says="The team submits the phase once they are there."
          dial={
            <LookDial size="large" parts={["done", "done", "open", "waiting"]}>
              <strong>2 of 4</strong>
              <span>passed</span>
            </LookDial>
          }
        >
          <ul>
            <LookNextRow
              href="#phase"
              title="Problem statement"
              opens="Open"
              isMain
            >
              <span>2 answers missing</span>
            </LookNextRow>
            <LookNextRow href="#rings" title="Requirements">
              <span>1 answer missing</span>
            </LookNextRow>
          </ul>
        </LookDialPanel>
      </Spec>
      <Spec name="Facts">
        <LookDetails>
          <LookDetail label="Problem statement" isWide>
            {problem}
          </LookDetail>
          <LookDetail label="Supervisor">{team.at(-1)?.name}</LookDetail>
          <LookDetail label="Team">{team.length - 1} students</LookDetail>
        </LookDetails>
      </Spec>
      <Spec name="Menu" job="One of several.">
        <Select defaultValue={phases[1]}>
          <SelectTrigger aria-label="Phase" className="look-design-field">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {phases.map((phase) => (
              <SelectItem key={phase} value={phase}>
                {phase}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Spec>
      <Spec name="Dialog" job="Asks before something is done.">
        <div className="look-line">
          <AskFirst
            trigger={<Button variant="destructive">Delete the draft</Button>}
            title="Delete this draft?"
            consequence="What was typed in it is gone."
            keep="Keep it"
            button="Delete"
            busyButton="Deleting"
            run={async () => {
              setIsDeleted(true)

              return { status: "saved" }
            }}
          />
          <span role="status" className="look-state">
            {isDeleted && "Deleted."}
          </span>
        </div>
      </Spec>
      <Spec name="Side panel" job="Beside the page, which stays.">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary">Open the team</Button>
          </SheetTrigger>
          <LookDrawer>
            <LookDrawerBar title="Team" />
            <div className="look-design-drawer">
              <LookList
                label="Team"
                isBare
                columns={{ name: "Name", facts: ["Role"] }}
                template="minmax(0, 1fr) max-content"
              >
                {team.map(({ name, roleText }) => (
                  <LookListRow
                    key={name}
                    name={
                      <LookListName
                        label="Name"
                        lead={<LookFace name={name} size="large" />}
                      >
                        <span className="look-list-title">{name}</span>
                      </LookListName>
                    }
                    facts={<LookListFact label="Role">{roleText}</LookListFact>}
                  />
                ))}
              </LookList>
            </div>
          </LookDrawer>
        </Sheet>
      </Spec>
    </DesignSection>
  )
}
