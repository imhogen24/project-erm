import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { Line, LineLink } from "@/components/table-line"
import { VoucherCode } from "@/components/vouchers/voucher-code"
import { VoucherButtons } from "@/components/vouchers/voucher-forms"
import { VoucherStateChip } from "@/components/vouchers/voucher-state"
import { paymentPath } from "@/lib/finance-payments"
import { dayOf } from "@/lib/project-calendar"
import { myContext, orNotFound } from "@/lib/projects"
import {
  changeText,
  pesewasText,
  usedText,
  VOUCHER_STATE_ID,
  VOUCHERS_PATH,
} from "@/lib/vouchers"
import { openVoucher } from "@/server/vouchers/read-vouchers"

// One voucher with everything that was done to it, for IMHOGEN's finance staff. Anyone
// else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ voucherId: string }>
}) {
  const { voucherId } = await params

  const voucher = await orNotFound(
    openVoucher({ ctx: await myContext(), input: { voucherId } })
  )

  return (
    <AppFrame current={VOUCHERS_PATH}>
      <PageSheet
        above={<BackLink href={VOUCHERS_PATH}>Vouchers</BackLink>}
        title={voucher.department}
        below={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <VoucherCode code={voucher.code} />
            {/* Takes the focus once the voucher is stopped. */}
            <span id={VOUCHER_STATE_ID} tabIndex={-1} className="outline-none">
              <VoucherStateChip state={voucher.state} />
            </span>
          </div>
        }
        actions={
          voucher.state !== "stopped" && (
            <VoucherButtons voucherId={voucher.id} lastDay={voucher.lastDay} />
          )
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Voucher">
            <FieldGrid>
              <FieldItem label="Teams paid for">
                <Line>{voucher.teams}</Line>
              </FieldItem>
              <FieldItem label="Used">
                <Line>{usedText(voucher)}</Line>
              </FieldItem>
              <FieldItem label="Amount">
                <Line>{pesewasText(voucher.amountPesewas)}</Line>
              </FieldItem>
              <FieldItem label="Each team">
                <Line>
                  {pesewasText(voucher.amountPesewas / voucher.teams)}
                </Line>
              </FieldItem>
              <FieldItem label="Payment reference">
                <Line typed>{voucher.paymentReference}</Line>
              </FieldItem>
              <FieldItem label="Paid on">
                <Line>{shownDay(voucher.paidOn)}</Line>
              </FieldItem>
              <FieldItem label="Last day to use it">
                <Line>{shownDay(voucher.lastDay)}</Line>
              </FieldItem>
              <FieldItem label="Created">
                <Line typed>
                  {`${shownDay(dayOf(voucher.createdAt))}, ${voucher.createdByName}`}
                </Line>
              </FieldItem>
            </FieldGrid>
          </TableBox>
          <TableBox title="Teams">
            {voucher.projects.length === 0 ? (
              <EmptyState size="inline" title="No team has used it yet" />
            ) : (
              <DataTable
                label="Teams"
                columns={["Project", "Leader", "Used on"]}
                widths={widthsOf(["long", "text", "short"])}
              >
                {voucher.projects.map((team) => (
                  <DataRow key={team.id}>
                    <DataCell label="Project">
                      <LineLink typed href={paymentPath(team.projectId)}>
                        {team.title}
                      </LineLink>
                      <Line quiet>{team.requestId}</Line>
                    </DataCell>
                    <DataCell label="Leader">
                      <Line typed>{team.leader}</Line>
                    </DataCell>
                    <DataCell label="Used on">
                      <span className="whitespace-nowrap">
                        {shownDay(dayOf(team.usedAt))}
                      </span>
                    </DataCell>
                  </DataRow>
                ))}
              </DataTable>
            )}
          </TableBox>
          <TableBox title="History">
            <DataTable
              label="History"
              columns={["Date", "Who", "What"]}
              widths={widthsOf(["short", "standard", "long"])}
            >
              {voucher.history.map((line) => (
                <DataRow key={line.id}>
                  <DataCell label="Date">
                    <span className="whitespace-nowrap">
                      {shownDay(dayOf(line.createdAt))}
                    </span>
                  </DataCell>
                  <DataCell label="Who">
                    <Line typed>{line.who}</Line>
                  </DataCell>
                  <DataCell label="What">
                    <Line typed>{changeText(line)}</Line>
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
