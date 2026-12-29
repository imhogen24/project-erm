import { LookCell, LookFrame } from "@/components/look/frame"
import { ComingSoon } from "@/components/website/coming-soon"
import { comingSoon, routeCells } from "@/lib/website"

// A route's phases on a thin line, a short bar across it for each approval. Under each
// other in a narrow column, and one after the other in lines where the cell is wide.
function PhaseList({ name, phases }: { name: string; phases: string[] }) {
  return (
    <ol
      aria-label={`Phases of ${name}`}
      className="look-small flex flex-wrap items-center gap-x-2.5 gap-y-1 lg:flex-col lg:flex-nowrap lg:items-start lg:gap-0"
    >
      {phases.map((phase, index) => (
        <li
          key={phase}
          className="flex items-center gap-2.5 whitespace-nowrap lg:block lg:whitespace-normal"
        >
          {index > 0 && (
            <span
              role="img"
              aria-label="Your supervisor approves"
              className="relative block h-3.5 w-[7px] max-lg:rotate-90"
            >
              <span className="absolute inset-x-0 top-1/2 h-px bg-(--look-quiet)" />
              <span className="absolute inset-y-0 left-[3px] w-px bg-(--look-line-strong)" />
            </span>
          )}
          <span className="flex items-center gap-3">
            <span
              aria-hidden
              className="hidden size-[7px] shrink-0 border border-(--look-quiet) lg:block"
            />
            {phase}
          </span>
        </li>
      ))}
    </ol>
  )
}

// The four routes in one frame, each with its phases and what it leaves out. The last
// row says so while no team can reach the end of one.
export function RouteCells() {
  return (
    <LookFrame className="sm:grid-cols-2 lg:grid-cols-4">
      {routeCells().map(
        ({ track, name, isFor, phases, leavesOut, isComing }) => (
          <LookCell key={track} className="gap-6 p-(--look-pad)">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="look-name look-caption">{name}</h3>
                {isComing && <ComingSoon />}
              </div>
              <p className="look-body lg:min-h-12">{isFor}</p>
            </div>
            <p className="look-name look-small">{phases.length} phases</p>
            <PhaseList name={name} phases={phases} />
            <p className="look-small mt-auto">{leavesOut}</p>
          </LookCell>
        )
      )}
      {comingSoon.everyPhase && (
        <LookCell className="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-(--look-pad) py-5 sm:col-span-2 lg:col-span-4">
          <p className="look-name look-body">Every phase</p>
          <ComingSoon />
          <p className="look-body">No team can finish a whole route yet.</p>
        </LookCell>
      )}
    </LookFrame>
  )
}
