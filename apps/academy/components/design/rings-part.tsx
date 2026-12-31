import { DesignSection, Spec } from "@/components/design/spec"
import { LookDial } from "@/components/look/dial"
import { LookState, RingSign } from "@/components/look/state"
import {
  rings,
  ringSentences,
  shownStateOf,
  states,
  type StateKind,
  type StateOf,
} from "@/lib/states"

const kinds = {
  phase: "A phase",
  screen: "A screen",
  project: "A project",
  setup: "Setting up",
  check: "A check",
  signature: "A signature",
  review: "A decision",
  change: "A change",
  mark: "Changed data",
  minutes: "Review minutes",
  release: "A release",
  decision: "What was decided",
  calendar: "The calendar",
  meeting: "A meeting",
  meeting_invitation: "Its invitations",
  meeting_minutes: "Minutes",
  task: "A task",
  chapter: "A chapter",
  chapter_review: "Its review",
  feedback: "Defence feedback",
  app_feedback: "Feedback about Academy",
  quote: "A quote from it",
  test_plan: "A test plan",
  email: "An email",
  invitation: "An invitation",
  place: "A place in a team",
  supervisor: "A supervisor",
  linked: "A linked project",
  result: "On a public page",
  closing_fee: "The closing fee",
  payment: "A payment",
  share: "A share",
  refund: "A refund",
  voucher: "A voucher",
  linking: "What comes from a result",
  pdf: "A PDF of an email",
} as const satisfies Record<StateKind, string>

// SAFETY: the keys of `kinds` are kinds.
const allKinds = Object.keys(kinds) as StateKind[]

// Where one word stands with two rings.
const jobs: Partial<Record<StateKind, string>> = {
  check: "Red once somebody looked at it.",
  signature: "Loose while nobody has the role.",
}

// A check that nobody ran has a dash for a word, which says nothing outside its list.
const statesOf = <Kind extends StateKind>(kind: Kind) =>
  // SAFETY: the keys of the states of a kind are its states.
  (Object.keys(states[kind]) as StateOf<Kind>[]).filter(
    (is) => shownStateOf(kind, is).word !== "-"
  )

export function RingsPart() {
  return (
    <DesignSection part="rings">
      <ul className="look-ring-sheet">
        {rings.map((ring) => (
          <li key={ring}>
            <RingSign ring={ring} />
            <span>{ringSentences[ring]}</span>
          </li>
        ))}
      </ul>
      {allKinds.map((kind) => (
        <Spec key={kind} name={kinds[kind]} job={jobs[kind]}>
          <div className="look-states">
            {statesOf(kind).map((is) => (
              <LookState key={is} kind={kind} is={is} />
            ))}
          </div>
        </Spec>
      ))}
      <Spec name="Without colour" job="The form alone tells them apart.">
        <div className="look-states look-colourless">
          {rings.map((ring) => (
            <RingSign key={ring} ring={ring} />
          ))}
        </div>
      </Spec>
      <Spec name="Dial" job="How far a project or a phase is.">
        <div className="look-states">
          <LookDial
            size="large"
            className="look-design-dial"
            parts={[
              "done",
              "open",
              ...Array.from({ length: 5 }, () => "waiting" as const),
            ]}
          >
            <strong>1 of 7</strong>
            <span>approved</span>
          </LookDial>
          <LookDial
            size="large"
            className="look-design-dial"
            parts={["done", "done", "done", "failed", "done"]}
          >
            <strong>4 of 5</strong>
            <span>passed</span>
          </LookDial>
        </div>
      </Spec>
    </DesignSection>
  )
}
