import { voucherStateNames, type VoucherState } from "@/lib/vouchers"

// Grey in every state: none of them waits for somebody.
export function VoucherStateChip({ state }: { state: VoucherState }) {
  return (
    <span className="status-chip w-fit whitespace-nowrap">
      {voucherStateNames[state]}
    </span>
  )
}
