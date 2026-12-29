import { CheckIcon } from "@phosphor-icons/react/ssr"

import { Avatar, AvatarFallback } from "@imhogen/ui/components/ui/avatar"
import { initialsOf } from "@imhogen/engine/fields/initials"
import { cn } from "@imhogen/ui/lib/utils"
import { phaseApproval } from "@/lib/website-pictures"

// Who signed the sample's first phase, in their order: the students, then the supervisor,
// whose tick is the one that opens the next phase. Side by side, and under each other on a
// phone.
export function Approval() {
  const signatures = phaseApproval()

  return (
    <div className="grid gap-x-8 gap-y-5 pr-(--look-pad) text-sm md:grid-cols-4">
      {signatures.map(({ key, role, name, decision, date }, index) => (
        <div
          key={key}
          className="flex items-center gap-3 md:flex-col md:items-start md:gap-4"
        >
          <Avatar className="size-9 shrink-0">
            <AvatarFallback className="avatar-soft text-xs">
              {initialsOf(name)}
            </AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-none">
            <span className="text-[0.9375rem] font-medium text-foreground">
              {name}
            </span>
            <span>{role}</span>
          </span>
          <span className="flex flex-col items-end gap-0.5 md:flex-row md:items-center md:gap-2">
            <span className="flex items-center gap-1.5 text-foreground">
              <CheckIcon
                weight="bold"
                className={cn(
                  "size-3.5",
                  index === signatures.length - 1 && "text-primary"
                )}
              />
              {decision}
            </span>
            <span className="whitespace-nowrap tabular-nums">{date}</span>
          </span>
        </div>
      ))}
    </div>
  )
}
