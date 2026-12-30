import type { CSSProperties } from "react"
import { ChatCircleIcon, FileTextIcon } from "@phosphor-icons/react/ssr"

import { Measured } from "@/components/design/measured"
import { DesignSection, Spec } from "@/components/design/spec"
import { DEMO_TITLE } from "@/lib/demo-project"

// SAFETY: React hands custom properties to the DOM untouched; CSSProperties only leaves them
// out of its list of known names.
const step = (name: string) => ({ "--step": `var(${name})` }) as CSSProperties

const texts = [
  { name: "title", job: "The title of a page" },
  { name: "strong", job: "The name of a panel" },
  { name: "normal", job: "What matters in a row" },
  { name: "small", job: "What stands beside it" },
]

const corners = [
  { name: "large", job: "A page, a dialog" },
  { name: "normal", job: "A panel, a menu" },
  { name: "small", job: "A row, a field" },
  { name: "round", job: "A button, a chip" },
]

const controls = ["small", "normal", "large"]

const rowsHigh = ["one", "two"]

const spaces = ["1", "2", "3", "4", "6", "8", "12"]

const inks = [
  { name: "full", job: "What matters" },
  { name: "quiet", job: "What stands beside it" },
  { name: "off", job: "What cannot be used" },
]

const weights = ["normal", "medium", "strong"]

const surfaces = [
  { name: "--look-ground", job: "Ground" },
  { name: "--look-panel-1", job: "Page" },
  { name: "--look-panel-2", job: "Panel" },
  { name: "--look-panel-3", job: "What lies over it" },
]

const colours = [
  { name: "--foreground", job: "Ink, and the main button" },
  {
    name: "--look-mark",
    job: "The light: a state that moves, waits or is in order",
  },
  { name: "--destructive", job: "What failed or was refused" },
  { name: "--look-band", job: "The head of a group" },
  { name: "--look-fill", job: "A control" },
  { name: "--look-fill-hover", job: "A control under the pointer" },
  { name: "--look-panel-line", job: "The edge of a panel" },
]

export function ScalePart() {
  return (
    <DesignSection part="scale">
      <Spec name="Words" job="Four sizes.">
        <ul className="look-scale-words">
          {texts.map(({ name, job }) => (
            <li key={name} data-step={name}>
              <span className="look-scale-sample">{DEMO_TITLE}</span>
              <span>
                {job} <Measured name={`--look-text-${name}`} />
              </span>
            </li>
          ))}
        </ul>
      </Spec>
      <Spec name="Weights" job="Three, and three inks.">
        <div className="look-states">
          {weights.map((name) => (
            <span
              key={name}
              style={{ fontWeight: `var(--look-weight-${name})` }}
              className="look-scale-ink"
            >
              {name[0]!.toUpperCase() + name.slice(1)}
            </span>
          ))}
          {inks.map(({ name, job }) => (
            <span key={name} style={{ color: `var(--look-ink-${name})` }}>
              {job}
            </span>
          ))}
        </div>
      </Spec>
      <Spec
        name="Heights"
        job="What is pressed, and a row. With a finger all of them are large."
      >
        <div className="look-scale-heights">
          {controls.map((name) => (
            <span key={name} style={step(`--look-control-${name}`)}>
              {name[0]!.toUpperCase() + name.slice(1)}{" "}
              <Measured name={`--look-control-${name}`} />
            </span>
          ))}
          {rowsHigh.map((name) => (
            <span key={name} data-row style={step(`--look-row-${name}`)}>
              {name === "one" ? "A row" : "Two lines"}{" "}
              <Measured name={`--look-row-${name}`} />
            </span>
          ))}
        </div>
      </Spec>
      <Spec name="Corners" job="What lies inside has the smaller one.">
        <div className="look-scale-corners">
          {corners.reduceRight<React.ReactNode>(
            (inside, { name, job }) => (
              <div style={step(`--look-corner-${name}`)}>
                <span>
                  {job}{" "}
                  {name !== "round" && (
                    <Measured name={`--look-corner-${name}`} />
                  )}
                </span>
                {inside}
              </div>
            ),
            null
          )}
        </div>
      </Spec>
      <Spec name="Space" job="Steps of four.">
        <div className="look-scale-spaces">
          {spaces.map((name) => (
            <span key={name} style={step(`--look-space-${name}`)}>
              <Measured name={`--look-space-${name}`} />
            </span>
          ))}
        </div>
      </Spec>
      <Spec name="Icons" job="Beside words, and alone.">
        <div className="look-states">
          <span className="look-state">
            <FileTextIcon aria-hidden className="look-icon" />
            <span>
              Beside words <Measured name="--look-icon-small" />
            </span>
          </span>
          <span className="look-state">
            <ChatCircleIcon aria-hidden className="look-icon-alone" />
            <span>
              Alone <Measured name="--look-icon-alone" />
            </span>
          </span>
        </div>
      </Spec>
    </DesignSection>
  )
}

export function ColoursPart() {
  return (
    <DesignSection part="colours">
      <Spec
        name="Surfaces"
        job="Each is a step lighter than the one it lies on."
      >
        <div className="look-surfaces">
          {surfaces.reduceRight<React.ReactNode>(
            (inside, { name, job }) => (
              <div style={{ background: `var(${name})` }}>
                <span>{job}</span>
                {inside}
              </div>
            ),
            null
          )}
        </div>
      </Spec>
      <Spec name="Colours" job="One light, and red only for what went wrong.">
        <ul className="look-colours">
          {colours.map(({ name, job }) => (
            <li key={name}>
              <span aria-hidden style={{ background: `var(${name})` }} />
              {job}
            </li>
          ))}
        </ul>
      </Spec>
    </DesignSection>
  )
}
