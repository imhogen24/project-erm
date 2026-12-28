import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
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

// Every department voucher, for IMHOGEN's finance staff. Anyone else gets the 404.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const { q } = await searchParams
  const search = (Array.isArray(q) ? q[0] : q)?.trim() ?? ""
  const ctx = await myContext()

  const [vouchers, departments] = await orNotFound(
    Promise.all([
      listVouchers({ ctx, input: { search } }),
      listDepartments({ ctx }),
    ])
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
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Department vouchers">
            {vouchers.length === 0 ? (
              <EmptyState
                size="inline"
                className="p-4"
                drawing={search === "" ? "flange" : "bracket"}
                title={search === "" ? "No vouchers yet" : "No voucher matches"}
                action={search === "" ? undefined : <ClearSearch />}
              />
            ) : (
              <DataTable
                label="Department vouchers"
                columns={[
                  "Department",
                  "Code",
                  "Teams",
                  "Used",
                  "Paid",
                  "Last day",
                  "State",
                ]}
                widths={widthsOf([
                  "text",
                  "short",
                  "short",
                  "short",
                  "short",
                  "short",
                  "short",
                ])}
              >
                {vouchers.map((voucher) => (
                  <DataRow key={voucher.id} className="link-tile relative">
                    <DataCell label="Department">
                      <Link
                        href={voucherPath(voucher.id)}
                        className="stretched-link font-medium [overflow-wrap:anywhere]"
                      >
                        {voucher.department}
                      </Link>
                    </DataCell>
                    <DataCell label="Code">
                      <span className="whitespace-nowrap tabular-nums">
                        {shownCode(voucher.code)}
                      </span>
                    </DataCell>
                    <DataCell label="Teams">
                      <span className="tabular-nums">{voucher.teams}</span>
                    </DataCell>
                    <DataCell label="Used">
                      <span className="whitespace-nowrap tabular-nums">
                        {usedText(voucher)}
                      </span>
                    </DataCell>
                    <DataCell label="Paid">
                      <span className="whitespace-nowrap tabular-nums">
                        {pesewasText(voucher.amountPesewas)}
                      </span>
                    </DataCell>
                    <DataCell label="Last day">
                      <span className="whitespace-nowrap">
                        {shownDay(voucher.lastDay)}
                      </span>
                    </DataCell>
                    <DataCell label="State">
                      <VoucherStateChip state={voucher.state} />
                    </DataCell>
                  </DataRow>
                ))}
              </DataTable>
            )}
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
