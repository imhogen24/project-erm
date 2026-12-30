"use client"

import { CaretDownIcon, TreeStructureIcon } from "@phosphor-icons/react"

import { LookMenuScroll } from "@/components/look/menu-scroll"
import {
  LookPhaseTree,
  type PhaseTreeProps,
} from "@/components/look/phase-tree"
import { NavMenu } from "@/components/nav-menu"

// The tree of phases where it has no room beside the page: one tap away, over it.
export const LookTreeButton = (tree: PhaseTreeProps) => (
  <div className="look-tree-button">
    <NavMenu
      label="Phases of the project"
      className="look-menu-tree"
      trigger={
        <button type="button" className="look-tab">
          <TreeStructureIcon aria-hidden className="look-icon" />
          Phases
          <CaretDownIcon aria-hidden className="look-icon" />
        </button>
      }
    >
      <LookMenuScroll>
        <LookPhaseTree {...tree} />
      </LookMenuScroll>
    </NavMenu>
  </div>
)
