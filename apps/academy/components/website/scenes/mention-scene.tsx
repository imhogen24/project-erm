import { ChatCircleIcon, RulerIcon } from "@phosphor-icons/react/ssr"

import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel, LookRow } from "@/components/look/panel"
import { LookScene } from "@/components/look/scene"
import {
  COMMENTED_ROW,
  teamMembers,
  type Pictures,
} from "@/lib/website-pictures"
import { reportSpecifications } from "@/lib/website-sample"

// The supervisor begins the comment on DS-014: the @ is typed, and the list of the team is
// open on the student it is for.
export function MentionScene({ comment }: { comment: Pictures["comment"] }) {
  const [question] = comment.comments
  const mentioned = question!.parts.find(({ isMention }) => isMention)!.text

  const row = reportSpecifications(Infinity).find(
    ({ id }) => id === COMMENTED_ROW
  )!

  return (
    <LookScene className="look-sink relative h-[25rem] overflow-hidden pt-14 pl-(--look-pad) [--sink-foot:84%] [--sink-right:70%] max-sm:pt-7">
      {/* On a phone the target stands under the name, so no word runs past the edge. */}
      <div className="flex w-[36rem] items-center gap-3 text-[0.8125rem] max-sm:w-auto max-sm:flex-wrap max-sm:gap-y-2">
        <RulerIcon className="size-4" />
        <span className="tabular-nums">{row.id}</span>
        <span className="font-medium text-foreground">{row.parameter}</span>
        <LookChip className="ml-2 tabular-nums max-sm:ml-7">
          {row.target} {row.unit}
        </LookChip>
        <ChatCircleIcon weight="fill" className="size-4 text-(--look-mark)" />
      </div>
      {/* From the row to what is said of it. */}
      <span className="mt-2 ml-2 block h-8 w-6 rounded-bl-[0.75rem] border-b border-l border-(--look-line-strong)" />
      <LookPanel className="-mt-5 ml-10 w-[30rem] p-4">
        <div className="flex items-center gap-2.5 text-[0.8125rem]">
          <LookFace name={question!.name} />
          <span className="font-medium text-foreground">{question!.name}</span>
          {question!.role}
        </div>
        <p className="mt-3 h-20 text-[0.9375rem] leading-6 text-foreground">
          <span className="font-medium">
            {mentioned.split(" ")[0]!.slice(0, 4)}
          </span>
          <span className="ml-px inline-block h-4.5 w-px translate-y-0.75 bg-foreground" />
        </p>
      </LookPanel>
      <LookPanel step={3} className="relative z-1 -mt-10 ml-14 w-80 p-1.5">
        {teamMembers().map(({ name, role }) => (
          <LookRow
            key={name}
            isChosen={mentioned === `@${name}`}
            className="min-h-9"
          >
            <LookFace name={name} />
            <span className="font-medium whitespace-nowrap text-foreground">
              {name}
            </span>
            <span className="truncate text-xs">{role}</span>
          </LookRow>
        ))}
      </LookPanel>
    </LookScene>
  )
}
