import { env } from "@/env"

export type AiMode =
  | { kind: "anthropic"; key: string }
  // A helper of Academy's own that answers in place of the AI, on a developer's computer
  // and in tests. Nothing leaves the server.
  | { kind: "practice" }
  | { kind: "off" }

// Whether the AI can be asked, and which. Without a key the live app has none.
export function aiModeOf({
  vercelEnv,
  nodeEnv,
  key,
}: {
  vercelEnv?: string
  nodeEnv?: string
  key?: string
}): AiMode {
  if (key) {
    return { kind: "anthropic", key }
  }

  return vercelEnv !== "production" && nodeEnv !== "production"
    ? { kind: "practice" }
    : { kind: "off" }
}

export const aiMode = (): AiMode =>
  aiModeOf({
    vercelEnv: env.VERCEL_ENV,
    nodeEnv: env.NODE_ENV,
    key: env.ANTHROPIC_API_KEY,
  })

export const canAskAi = () => aiMode().kind !== "off"
