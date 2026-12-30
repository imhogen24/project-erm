import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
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
    <LookBlock title="Vouchers" count={vouchers.length}>
      <LookList
        label="Vouchers"
        columns={{ name: "Code", facts: ["Teams", "Last day"] }}
        template="minmax(0, 1fr) 9rem 11rem"
      >
        {vouchers.map(({ id, code, teams, used, lastDay }) => (
          <LookListRow
            key={id}
            name={
              <LookListName label="Code">
                <VoucherCode code={code} />
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Teams">
                  <span className="whitespace-nowrap tabular-nums">
                    {leftText({ used, teams })}
                  </span>
                </LookListFact>
                <LookListFact label="Last day" says>
                  <span className="whitespace-nowrap">{shownDay(lastDay)}</span>
                </LookListFact>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}
