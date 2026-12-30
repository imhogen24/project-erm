"use client"

import { DownloadSimpleIcon, PlusIcon } from "@phosphor-icons/react"
import { useId, useState } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { StepButtons } from "@imhogen/ui/components/step-buttons"
import { Button } from "@imhogen/ui/components/ui/button"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { DesignSection, Spec } from "@/components/design/spec"
import { LookHint } from "@/components/look/hint"
import { LookChip } from "@/components/look/panel"
import { LookSwitch } from "@/components/look/switch"
import { LookSearchField } from "@/components/look/search-field"
import { LookTabs } from "@/components/look/tabs"
import { ExportMenu } from "@/components/tools/export-menu"

const tones = [
  {
    variant: "default",
    label: "Submit for review",
    busy: "Submitting",
    job: "The one main action",
  },
  {
    variant: "secondary",
    label: "Send back",
    busy: "Sending back",
    job: "Any other action",
  },
  { variant: "ghost", label: "Cancel", busy: "Cancelling", job: "The way out" },
  {
    variant: "destructive",
    label: "Delete",
    busy: "Deleting",
    job: "Takes something away",
  },
] as const

const sizes = [
  { size: "small", name: "In a table" },
  { size: "normal", name: "Nearly everywhere" },
  { size: "large", name: "Before signing in" },
] as const

// A button, a field, a choice and a chip of one step, in one line.
function ControlLine({
  size,
  name,
  phases,
}: {
  size: (typeof sizes)[number]["size"]
  name: string
  phases: readonly string[]
}) {
  const [answer, setAnswer] = useState("Yes")

  return (
    <div className="look-line look-design-line" data-size={size}>
      <Button size={size === "small" ? "sm" : "default"}>Save</Button>
      <Input
        aria-label={`Project title, ${name.toLowerCase()}`}
        defaultValue="Cassava peeler"
      />
      <Select defaultValue={phases[0]}>
        <SelectTrigger aria-label={`Phase, ${name.toLowerCase()}`}>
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
      <SegmentedChoice
        label={`Tested, ${name.toLowerCase()}`}
        value={answer}
        choices={[{ value: "Yes" }, { value: "No" }]}
        onChange={setAnswer}
      />
      <LookChip>Version 2</LookChip>
    </div>
  )
}

// A field that is refused while it is empty. The message goes as soon as something is typed.
function TriedField() {
  const id = useId()
  const [title, setTitle] = useState("")
  const [says, setSays] = useState<"missing" | "saved">()
  const isMissing = says === "missing"

  return (
    <form
      noValidate
      className="look-design-form"
      onSubmit={(event) => {
        event.preventDefault()

        if (title.trim()) {
          setSays("saved")
        } else {
          setSays("missing")
          document.getElementById(id)?.focus()
        }
      }}
    >
      <Field data-invalid={isMissing}>
        <FieldLabel htmlFor={id}>Project title</FieldLabel>
        <Input
          id={id}
          value={title}
          required
          aria-invalid={isMissing}
          aria-describedby={`${id}-says`}
          onChange={(event) => {
            setTitle(event.target.value)
            setSays(undefined)
          }}
        />
        {isMissing ? (
          <FieldError id={`${id}-says`}>Enter a project title.</FieldError>
        ) : (
          <FieldDescription id={`${id}-says`} role="status">
            {says === "saved" ? "Saved." : "The team can change it later."}
          </FieldDescription>
        )}
      </Field>
      <Button type="submit">Save</Button>
    </form>
  )
}

export function ControlsPart({ phases }: { phases: readonly string[] }) {
  const id = useId()
  const [isTold, setIsTold] = useState(true)
  const [isPicked, setIsPicked] = useState(true)
  const [tab, setTab] = useState(0)

  return (
    <DesignSection part="controls">
      {sizes.map(({ size, name }) => (
        <Spec key={size} name={name}>
          <ControlLine size={size} name={name} phases={phases} />
        </Spec>
      ))}
      {tones.map(({ variant, label, busy, job }) => (
        <Spec key={variant} name={job}>
          <div className="look-line">
            <Button variant={variant}>{label}</Button>
            <Button variant={variant} aria-disabled="true">
              {busy}
            </Button>
            <Button variant={variant} disabled>
              {label}
            </Button>
          </div>
        </Spec>
      ))}
      <Spec name="With an icon" job="Beside its word, or alone.">
        <div className="look-line">
          <Button variant="secondary">
            <PlusIcon aria-hidden />
            Add a row
          </Button>
          <Button variant="secondary" size="icon" aria-label="Export PDF">
            <DownloadSimpleIcon aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Export data">
            <DownloadSimpleIcon aria-hidden />
          </Button>
        </div>
      </Spec>
      <Spec name="Undo and redo" job="First in the head of a screen.">
        <StepButtons form="design" />
      </Spec>
      <Spec name="Export" job="Every file of a screen, in one menu.">
        <div className="look-line">
          <ExportMenu
            choices={["PDF", "Excel", "Data (JSON)"].map((name) => ({
              name,
              href: "#controls",
            }))}
          />
        </div>
      </Spec>
      <Spec name="Link" job="Goes to another page.">
        <a href="#phase" className="look-text-link">
          One phase
        </a>
      </Spec>
      <Spec name="Tabs" job="The places of one thing.">
        <div
          onClickCapture={(event) => {
            // The places here are none, so a press only picks one.
            const places = [...event.currentTarget.querySelectorAll("a")]

            const at = places.findIndex(
              (place) =>
                event.target instanceof Node && place.contains(event.target)
            )

            if (at >= 0) {
              event.preventDefault()
              setTab(at)
            }
          }}
        >
          <LookTabs
            label="Example"
            current={`#example-${tab}`}
            tabs={[
              { href: "#example-0", label: "Overview" },
              { href: "#example-1", label: "Phases", count: phases.length },
              { href: "#example-2", label: "Review", ring: "waiting" },
            ]}
          />
        </div>
      </Spec>
      <Spec name="Search" job="Narrows the list under it.">
        <LookSearchField
          className="look-design-field"
          label="Search projects"
          placeholder="Project or person"
        />
      </Spec>
      <Spec name="Field" job="Save it empty to see a mistake.">
        <TriedField />
      </Spec>
      <Spec name="Long text">
        <Textarea
          aria-label="What is wrong"
          placeholder="What is wrong"
          className="look-design-field"
        />
      </Spec>
      <Spec name="Cannot be used">
        <div className="look-line look-design-line">
          <Input aria-label="Budget cap" defaultValue="4,800" disabled />
          <SegmentedChoice
            label="Reviewed"
            value="Yes"
            disabled
            choices={[{ value: "Yes" }, { value: "No" }]}
            onChange={() => {}}
          />
          <LookSwitch label="Email" isOn isOff onChange={() => {}} />
        </div>
      </Spec>
      <Spec name="Switch" job="On or off at once.">
        <LookSwitch
          label="Tell me by email"
          isOn={isTold}
          onChange={setIsTold}
        />
      </Spec>
      <Spec name="Tick" job="One of several things.">
        <label htmlFor={id} className="look-tick-line">
          <Checkbox
            id={id}
            checked={isPicked}
            onCheckedChange={(is) => setIsPicked(is === true)}
          />
          Open for this change
        </label>
      </Spec>
      <Spec name="Hint" job="What a word means.">
        <span className="look-state">
          Dry mass
          <LookHint about="Dry mass">
            The machine without anything in it, in kilograms.
          </LookHint>
        </span>
      </Spec>
      <Spec name="Chip" job="A fact that is no state.">
        <div className="look-facts">
          <LookChip>Sample project</LookChip>
          <LookChip>Data changed</LookChip>
          <LookChip>Thesis only</LookChip>
        </div>
      </Spec>
    </DesignSection>
  )
}
