import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { VoucherCode } from "@/components/vouchers/voucher-code"
import { listMyVouchersOf } from "@/lib/my-vouchers"
import { leftText } from "@/lib/vouchers"

// The box Vouchers on a department's page: the codes its contact hands to the teams.
// Not there for IMHOGEN's staff, or while every voucher was stopped or ran out.
export async function ContactVouchers({ groupId }: { groupId: string }) {
  const vouchers = await listMyVouchersOf(groupId)

  if (vouchers.length === 0) {
    return null
  }

  return (
    <TableBox title="Vouchers">
      <DataTable
        label="Vouchers"
        columns={["Code", "Teams", "Last day"]}
        widths={widthsOf(["text", "short", "standard"])}
      >
        {vouchers.map(({ id, code, teams, used, lastDay }) => (
          <DataRow key={id}>
            <DataCell label="Code">
              <VoucherCode code={code} />
            </DataCell>
            <DataCell label="Teams">
              <span className="whitespace-nowrap tabular-nums">
                {leftText({ used, teams })}
              </span>
            </DataCell>
            <DataCell label="Last day">
              <span className="whitespace-nowrap">{shownDay(lastDay)}</span>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
