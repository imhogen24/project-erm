import { LookPanel } from "@/components/look/panel"
import {
  LookBar,
  LookRowsWaiting,
  LookWaiting,
} from "@/components/look/waiting"

// The shape of a page about money: the panel with its dial, then the rows of who paid.
export function LookMoneyWaiting() {
  return (
    <div className="look-parts">
      <LookWaiting>
        <LookPanel aria-hidden step={3} className="look-money">
          <div className="look-money-inside">
            <div data-size="large" className="look-dial look-money-dial">
              <svg viewBox="-50 -50 100 100" fill="none">
                <circle r={46} stroke="var(--look-fill-hover)" />
              </svg>
            </div>
            <div className="look-money-words">
              <div>
                <LookBar className="w-20" />
                <LookBar className="h-9 w-32" />
              </div>
              <div>
                <LookBar className="w-40" />
                <LookBar className="w-28" />
              </div>
              <div className="look-money-actions">
                <span className="look-button-shape" />
              </div>
            </div>
          </div>
        </LookPanel>
      </LookWaiting>
      <LookRowsWaiting title="Payments" rows={3} />
    </div>
  )
}
