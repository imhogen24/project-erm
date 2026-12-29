import type { EmailStatus } from "@imhogen/engine/db/schema"

// How an invitation went, from the email log.

export type InvitationState = "sent" | "sending" | "not_sent"

export const invitationStateNames = {
  sent: "Sent",
  sending: "Sending",
  not_sent: "Not sent",
} as const satisfies Record<InvitationState, string>

const states = {
  sent: "sent",
  delivered: "sent",
  queued: "sending",
  failed: "not_sent",
  bounced: "not_sent",
  complained: "not_sent",
} as const satisfies Record<EmailStatus, InvitationState>

// Undefined for an email the log has no line of.
export const invitationStateOf = (
  status: EmailStatus | undefined
): InvitationState => (status === undefined ? "not_sent" : states[status])

export type LastTry = { state: InvitationState; nextKey: string }

export type EmailTry = { key: string; status: EmailStatus }

// The first try has the plain key, and each later one its number after it.
const numberOf = (key: string, first: string) =>
  key === first ? 1 : Number(key.slice(first.length + 1))

// How the last try of one email went, and the key to send it again with. A failed key is
// sent again as it is. One that went out and came back is never sent twice, so it gets a
// new key.
export function lastTryOf(first: string, log: readonly EmailTry[]): LastTry {
  const last = log
    .filter(({ key }) => key === first || key.startsWith(`${first}-`))
    .toSorted(
      (one, other) => numberOf(one.key, first) - numberOf(other.key, first)
    )
    .at(-1)

  const cameBack = last?.status === "bounced" || last?.status === "complained"

  return {
    state: invitationStateOf(last?.status),
    nextKey: cameBack
      ? `${first}-${numberOf(last.key, first) + 1}`
      : (last?.key ?? first),
  }
}
