import { TextPage } from "@/components/website/text-page"
import { metadataOf } from "@/lib/texts/metadata"
import { privacyPage } from "@/lib/texts/privacy"
import { aiMode } from "@/server/ai/ai-mode"

// Asked each time, so the page never says anything else about the AI than what the running
// app does: a build may not have the key.
export const dynamic = "force-dynamic"

export const metadata = metadataOf(privacyPage({ asksAi: false }))

export default function Page() {
  return (
    <TextPage
      content={privacyPage({ asksAi: aiMode().kind === "anthropic" })}
    />
  )
}
