import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { DesignSection, Spec } from "@/components/design/spec"
import { LookNothing } from "@/components/look/block"
import { LookGhostList } from "@/components/look/ghost"
import { LookMessage } from "@/components/look/message"

export function MessagesPart() {
  return (
    <DesignSection part="messages">
      <Spec name="Message" job="Stays until it is settled.">
        <div className="look-design-stack">
          <LookMessage tone="quiet">
            Version 1 of this phase. It cannot be changed.
          </LookMessage>
          <LookMessage
            action={
              <a href="#phase" className="look-text-link">
                Open the phase
              </a>
            }
          >
            Your supervisor sent this phase back.
          </LookMessage>
          <LookMessage tone="error">
            It was not saved. Check your connection, then save it again.
          </LookMessage>
        </div>
      </Spec>
      <Spec name="Empty part">
        <LookNothing
          title="No meetings yet."
          description="The first one is with your supervisor."
        />
      </Spec>
      <Spec name="Empty page">
        <EmptyState
          title="No projects yet"
          description="Start one, and its phases stand here."
          action={
            <Button asChild variant="secondary">
              <a href="#phase">Back to the first part</a>
            </Button>
          }
        />
      </Spec>
      <Spec name="Loading" job="The shape of what comes.">
        <LookGhostList rows={3} hasFaces />
      </Spec>
    </DesignSection>
  )
}
