import Link from "next/link"

import { LookState } from "@/components/look/state"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"

import {
  momentText,
  recipientText,
  subjectText,
} from "@/lib/project-emails/rules"
import { emailPath } from "@/lib/project-paths"
import type { EmailLine } from "@/lib/project-emails/shown"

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
    <LookBlock title={title} count={emails.length || undefined}>
      {emails.length === 0 ? (
        <LookNothing title={empty} />
      ) : (
        <LookList
          label={title}
          columns={{
            name: "Subject and recipient",
            facts: ["PDFs", "By", "When"],
            state: hasStatus ? "Status" : undefined,
          }}
          template={`minmax(10.5rem, 2fr) 3rem minmax(5rem, 0.6fr) 9rem${hasStatus ? " 7rem" : ""}`}
        >
          {emails.map((email) => (
            <LookListRow
              key={email.id}
              opens
              name={
                <LookListName label="Subject and recipient">
                  <Link
                    href={emailPath(projectId, email.id)}
                    className="look-list-title stretched-link"
                  >
                    {subjectText(email.subject)}
                  </Link>
                  <span className="[overflow-wrap:anywhere]">
                    {recipientText(email)}
                  </span>
                </LookListName>
              }
              state={
                hasStatus && (
                  <LookListState label="Status">
                    <LookState kind="email" is={email.state} />
                  </LookListState>
                )
              }
              facts={
                <>
                  <LookListFact label="PDFs">
                    {email.pdfCount > 0 && (
                      <span className="whitespace-nowrap tabular-nums">
                        {email.pdfCount === 1
                          ? "1 PDF"
                          : `${email.pdfCount} PDFs`}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="By">
                    <span className="[overflow-wrap:anywhere]">{email.by}</span>
                  </LookListFact>
                  <LookListFact label="When">
                    <span className="whitespace-nowrap tabular-nums">
                      {momentText(email.at)}
                    </span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
