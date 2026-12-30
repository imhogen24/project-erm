import { LookFace } from "@/components/look/face"

const MOST = 6

// The people of a project side by side, as in the approved window. Every name is said to a
// screen reader and when pointing at a face, and stands on the page Team.
export function LookFaces({ names }: { names: readonly string[] }) {
  const more = names.length - MOST

  return names.length === 0 ? null : (
    <span className="flex items-center -space-x-1.5 pl-1">
      <span className="sr-only">Team: {names.join(", ")}</span>
      {names.slice(0, MOST).map((name, index) => (
        <LookFace key={index} name={name} title={name} className="size-6" />
      ))}
      {more > 0 && (
        <span aria-hidden className="pl-3">
          +{more}
        </span>
      )}
    </span>
  )
}
