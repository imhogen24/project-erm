import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import { LookRead } from "@/components/look/read"
import { LookRowsWaiting } from "@/components/look/waiting"
import { ClearSearch } from "@/components/vouchers/clear-search"
import { CreateVoucher } from "@/components/vouchers/voucher-forms"
import { VoucherStateChip } from "@/components/vouchers/voucher-state"
import { myContext, orNotFound } from "@/lib/projects"
import {
  pesewasText,
  shownCode,
  usedText,
  voucherPath,
  VOUCHERS_PATH,
} from "@/lib/vouchers"
import { listDepartments, listVouchers } from "@/server/vouchers/read-vouchers"

const NUMBER = "whitespace-nowrap tabular-nums"

async function Vouchers({ search }: { search: string }) {
  const vouchers = await listVouchers({
    ctx: await myContext(),
    input: { search },
  })

  return (
    <LookPart title="Department vouchers" count={vouchers.length || undefined}>
      {vouchers.length === 0 ? (
        <EmptyState
          size="inline"
          className="flex-wrap px-2 py-3"
          drawing={search === "" ? "flange" : "bracket"}
          title={search === "" ? "No vouchers yet" : "No voucher matches"}
          action={search === "" ? undefined : <ClearSearch />}
        />
      ) : (
        <LookList
          label="Department vouchers"
          room="large"
          hasHeads
          columns={[
            "Department",
            "Code",
            "Teams",
            "Used",
            "Paid",
            "Last day",
            "State",
          ]}
          widths="minmax(12rem, 1fr) max-content max-content max-content max-content max-content 6rem"
        >
          {vouchers.map((voucher) => (
            <LookEntry key={voucher.id} opens>
              <LookEntryName>
                <Link href={voucherPath(voucher.id)} className="stretched-link">
                  {voucher.department}
                </Link>
              </LookEntryName>
              <LookEntryFact isStrong className={NUMBER}>
                {shownCode(voucher.code)}
              </LookEntryFact>
              <LookEntryFact label="Teams" className={NUMBER}>
                {voucher.teams}
              </LookEntryFact>
              <LookEntryFact label="Used" className={NUMBER}>
                {usedText(voucher)}
              </LookEntryFact>
              <LookEntryFact label="Paid" className={NUMBER}>
                {pesewasText(voucher.amountPesewas)}
              </LookEntryFact>
              <LookEntryFact label="Last day" className={NUMBER}>
                {shownDay(voucher.lastDay)}
              </LookEntryFact>
              <LookEntryState>
                <VoucherStateChip state={voucher.state} />
              </LookEntryState>
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}

// Every department voucher, for IMHOGEN's finance staff. Anyone else gets the 404, as the
// departments are read before anything is sent.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const { q } = await searchParams
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? ""

  const departments = await orNotFound(
    listDepartments({ ctx: await myContext() })
  )

  return (
    <AppFrame current={VOUCHERS_PATH}>
      <PageSheet
        title="Vouchers"
        actions={<CreateVoucher departments={departments} />}
        toolbar={
          <ListSearch
            label="Search vouchers"
            placeholder="Search by department, university or code"
            query={search}
          />
        }
      >
        <LookRead
          waiting={<LookRowsWaiting title="Department vouchers" rows={6} />}
        >
          <Vouchers search={search} />
        </LookRead>
      </PageSheet>
    </AppFrame>
  )
}
