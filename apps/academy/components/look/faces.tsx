import { LookFace } from "@/components/look/face"

const MOST = 6

// The people of a project side by side, as in the approved window. Every name is said to a
// screen reader and when pointing at a face, and stands on the page Team.
export function LookFaces({ names }: { names: readonly string[] }) {
  const more = names.length - MOST

  return names.length === 0 ? null : (
    <span className="look-faces">
      <span className="sr-only">Team: {names.join(", ")}</span>
      {names.slice(0, MOST).map((name, index) => (
        <LookFace key={index} name={name} title={name} />
      ))}
      {more > 0 && (
        <span aria-hidden className="look-number ps-3">
          +{more}
        </span>
      )}
    </span>
  )
}
