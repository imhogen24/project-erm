import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { wordOf } from "@/lib/states"
import { StateRing } from "@/components/look/state"
import { AppFrame } from "@/components/app-frame"
import { LookBlock } from "@/components/look/block"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import { ClearSearch } from "@/components/vouchers/clear-search"
import { CreateVoucher } from "@/components/vouchers/voucher-forms"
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

async function readVouchers(search: string) {
  const vouchers = await listVouchers({
    ctx: await myContext(),
    input: { search },
  })

  return (
    <LookBlock title="Department vouchers" count={vouchers.length || undefined}>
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
          hasHead
          columns={{
            name: "Department",
            facts: ["Code", "Teams", "Used", "Paid", "Last day"],
            state: "State",
          }}
          template="minmax(12rem, 1fr) max-content max-content max-content max-content max-content 6rem"
          className="look-list-signs"
        >
          {vouchers.map((voucher) => (
            <LookListRow
              key={voucher.id}
              opens
              name={
                <LookListName
                  label="Department"
                  lead={<StateRing kind="voucher" is={voucher.state} />}
                >
                  <Link
                    href={voucherPath(voucher.id)}
                    className="look-list-title stretched-link"
                  >
                    {voucher.department}
                  </Link>
                </LookListName>
              }
              state={
                <LookListState label="State">
                  <span>{wordOf("voucher", voucher.state)}</span>
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Code">
                    <span className={`look-ink-full ${NUMBER}`}>
                      {shownCode(voucher.code)}
                    </span>
                  </LookListFact>
                  <LookListFact label="Teams" says>
                    <span className={NUMBER}>{voucher.teams}</span>
                  </LookListFact>
                  <LookListFact label="Used" says>
                    <span className={NUMBER}>{usedText(voucher)}</span>
                  </LookListFact>
                  <LookListFact label="Paid" says>
                    <span className={NUMBER}>
                      {pesewasText(voucher.amountPesewas)}
                    </span>
                  </LookListFact>
                  <LookListFact label="Last day" says>
                    <span className={NUMBER}>{shownDay(voucher.lastDay)}</span>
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
            placeholder="Name, university or code"
            query={search}
          />
        }
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={6} />
              </LookLoading>
            }
            read={() => readVouchers(search)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
