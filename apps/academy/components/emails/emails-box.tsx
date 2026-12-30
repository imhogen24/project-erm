import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import {
  momentText,
  recipientText,
  subjectText,
} from "@/lib/project-emails/rules"
import { emailPath } from "@/lib/project-paths"
import type { EmailLine } from "@/lib/project-emails/shown"

import { EmailStateChip } from "./email-parts"

export function EmailsBox({
  title,
  empty,
  projectId,
  emails,
  hasStatus = false,
}: {
  title: string
  empty: string
  projectId: string
  emails: EmailLine[]
  hasStatus?: boolean
}) {
  return (
    <LookPart title={title} count={emails.length || undefined}>
      {emails.length === 0 ? (
        <EmptyState size="inline" className="px-2 py-3" title={empty} />
      ) : (
        <LookList
          label={title}
          columns={[
            "Subject and recipient",
            "PDFs",
            "By",
            "When",
            ...(hasStatus ? ["Status"] : []),
          ]}
          widths="minmax(10.5rem, 2fr) 3rem minmax(5rem, 0.6fr) 9rem 7rem"
        >
          {emails.map((email) => (
            <LookEntry key={email.id} opens>
              <LookEntryName under={recipientText(email)}>
                <Link
                  href={emailPath(projectId, email.id)}
                  className="stretched-link"
                >
                  {subjectText(email.subject)}
                </Link>
              </LookEntryName>
              <LookEntryFact
                isNone={email.pdfCount === 0}
                className="whitespace-nowrap tabular-nums"
              >
                {email.pdfCount === 1 ? "1 PDF" : `${email.pdfCount} PDFs`}
              </LookEntryFact>
              <LookEntryFact isLong>{email.by}</LookEntryFact>
              <LookEntryFact className="whitespace-nowrap tabular-nums">
                {momentText(email.at)}
              </LookEntryFact>
              {hasStatus && (
                <LookEntryState>
                  <EmailStateChip state={email.state} />
                </LookEntryState>
              )}
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}
