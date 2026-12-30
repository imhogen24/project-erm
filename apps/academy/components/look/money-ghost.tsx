import { LookGhost, LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPanel } from "@/components/look/panel"

// The shape of a page about money: the panel with its dial, then the rows of who paid.
export const LookMoneyGhost = () => (
  <LookLoading>
    <LookPanel aria-hidden step={3} className="look-money">
      <div className="look-money-inside">
        <div data-size="large" className="look-dial look-money-dial">
          <svg viewBox="-50 -50 100 100" fill="none">
            <circle r={46} stroke="var(--look-fill-hover)" />
          </svg>
        </div>
        <div className="look-money-words">
          <LookGhost className="w-20" />
          <LookGhost className="look-ghost-button w-32" />
          <LookGhost className="w-40" />
        </div>
      </div>
    </LookPanel>
    <LookGhostList rows={3} hasFaces />
  </LookLoading>
)
