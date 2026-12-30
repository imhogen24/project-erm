import type { CSSProperties } from "react"

import { StateRing } from "@/components/look/state"
import { LookHeading } from "@/components/look/section"
import { Gate } from "@/components/website/gate"
import { MachinePicture } from "@/components/website/machine/machine-picture"
import { PhaseLink } from "@/components/website/scenes/phase-link"
import { sayPhases } from "@/lib/website-phases"

const phases = sayPhases()

const placeOf = (number: number) => `phase-${number}`

// SAFETY: React hands a custom property to the DOM untouched.
const at = (index: number) => ({ "--i": index }) as CSSProperties

// One machine on one round plate, which becomes real from phase to phase. The page moves,
// the plate stays, and each phase puts the machine on it in another state. All of it is
// CSS (app/showpiece.css). Where that cannot be, or somebody asks for less movement or has
// no JavaScript, the seven stand one under the other, which is also the order of this list.
export function MachinePhasesScene() {
  return (
    <section id="phases" aria-labelledby="phases-heading" className="phases">
      {/* Where the page stands when a phase is shown, for its link. */}
      {phases.map(({ number }, index) => (
        <span
          key={number}
          id={placeOf(number)}
          className="phase-place"
          style={at(index)}
        />
      ))}
      <div className="phases-stage">
        <div className="phases-inner look-width">
          <div className="look-text">
            <LookHeading
              id="phases-heading"
              second="The next one opens when your supervisor approves."
              className="phases-heading"
            >
              One phase at a time.
            </LookHeading>
          </div>
          {/* The rim of the plate: light runs once around it with every approval. */}
          <div aria-hidden className="phases-rim">
            <span />
          </div>
          <ol aria-label="The phases of a project" className="phases-list">
            {phases.map(({ number, name, has, shows }, index) => (
              <li key={number} className="phase" style={at(index)}>
                {index > 0 && <Gate className="phase-gate" />}
                <div className="phase-near">
                  <MachinePicture
                    name={`p${number}`}
                    shows={shows}
                    sizes="(min-width: 1024px) 54vw, 96vw"
                    className="phase-picture"
                  />
                </div>
                <div className="phase-words">
                  <PhaseLink
                    href={`#${placeOf(number)}`}
                    className="phase-link look-focus"
                  >
                    <span aria-hidden className="phase-ring">
                      <StateRing kind="phase" is="not_open" />
                      <StateRing kind="phase" is="open" />
                      <StateRing kind="phase" is="approved" />
                    </span>
                    <span className="phase-number">P{number}</span>{" "}
                    <span className="phase-name">{name}</span>
                  </PhaseLink>
                  <p className="phase-has">{has}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
