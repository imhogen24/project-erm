import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { HistoryBox } from "@/components/finance/history-box"
import {
  LookDetail,
  LookDetails,
  LookFigure,
  LookFigures,
} from "@/components/look/details"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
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
        <div className="look-overview">
          <LookFigures>
            <LookFigure label="Used">{usedText(voucher)}</LookFigure>
            <LookFigure label="Teams paid for">{voucher.teams}</LookFigure>
            <LookFigure label="Amount">
              {pesewasText(voucher.amountPesewas)}
            </LookFigure>
            <LookFigure label="Each team">
              {pesewasText(voucher.amountPesewas / voucher.teams)}
            </LookFigure>
          </LookFigures>
          <div className="look-columns">
            <div className="look-parts">
              <LookPart
                title="Teams"
                count={voucher.projects.length || undefined}
              >
                {voucher.projects.length === 0 ? (
                  <EmptyState
                    size="inline"
                    className="px-2 py-3"
                    title="No team has used it yet"
                  />
                ) : (
                  <LookList
                    label="Teams"
                    columns={["Project", "Leader", "Used on"]}
                    widths="minmax(12rem, 1fr) minmax(7rem, 0.6fr) max-content"
                  >
                    {voucher.projects.map((team) => (
                      <LookEntry key={team.id} opens>
                        <LookEntryName under={team.requestId}>
                          <Link
                            href={paymentPath(team.projectId)}
                            className="stretched-link"
                          >
                            {team.title}
                          </Link>
                        </LookEntryName>
                        <LookEntryFact isLong>{team.leader}</LookEntryFact>
                        <LookEntryFact className="whitespace-nowrap tabular-nums">
                          {shownDay(dayOf(team.usedAt))}
                        </LookEntryFact>
                      </LookEntry>
                    ))}
                  </LookList>
                )}
              </LookPart>
              <HistoryBox
                lines={voucher.history.map((line) => ({
                  id: line.id,
                  day: shownDay(dayOf(line.createdAt)),
                  who: line.who,
                  what: changeText(line),
                }))}
              />
            </div>
            <LookPart title="Voucher">
              <LookDetails>
                <LookDetail label="Last day to use it">
                  {shownDay(voucher.lastDay)}
                </LookDetail>
                <LookDetail label="Payment reference">
                  {voucher.paymentReference}
                </LookDetail>
                <LookDetail label="Paid on">
                  {shownDay(voucher.paidOn)}
                </LookDetail>
                <LookDetail label="Created">
                  {`${shownDay(dayOf(voucher.createdAt))}, ${voucher.createdByName}`}
                </LookDetail>
              </LookDetails>
            </LookPart>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
