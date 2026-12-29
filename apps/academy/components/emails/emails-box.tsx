import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line, LineLink } from "@/components/table-line"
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
    <TableBox title={title}>
      {emails.length === 0 ? (
        <EmptyState size="inline" className="p-4" title={empty} />
      ) : (
        <DataTable
          label={title}
          columns={[
            "Subject",
            "To",
            "PDFs",
            "By",
            "When",
            ...(hasStatus ? ["Status"] : []),
          ]}
          widths={widthsOf([
            "long",
            "text",
            "short",
            "standard",
            "short",
            ...(hasStatus ? (["short"] as const) : []),
          ])}
        >
          {emails.map((email) => (
            <DataRow key={email.id}>
              <DataCell label="Subject">
                <LineLink typed href={emailPath(projectId, email.id)}>
                  {subjectText(email.subject)}
                </LineLink>
              </DataCell>
              <DataCell label="To">
                <Line typed>{recipientText(email)}</Line>
              </DataCell>
              <DataCell label="PDFs">
                <span className="tabular-nums">
                  {email.pdfCount > 0 ? email.pdfCount : "-"}
                </span>
              </DataCell>
              <DataCell label="By">
                <Line typed>{email.by}</Line>
              </DataCell>
              <DataCell label="When">
                <span className="whitespace-nowrap tabular-nums">
                  {momentText(email.at)}
                </span>
              </DataCell>
              {hasStatus && (
                <DataCell label="Status">
                  <EmailStateChip state={email.state} />
                </DataCell>
              )}
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
