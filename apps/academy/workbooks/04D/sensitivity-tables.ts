import { tableOf } from "@/lib/gate"
import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"

import {
  keptId,
  laterPhase,
  list,
  longText,
  NO,
  OPEN,
  register,
  resultOf,
  rolePick,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { alternatives, criteria, HIGH } from "./tables"

// The two tables of P4.4 as data. What the app works out of the scenarios is in
// sensitivity.ts.

const criterionPick = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: [],
  optionsFrom: [
    {
      tool: CRITERIA_AND_WEIGHTS,
      field: criteria.field.key,
      column: "id",
      describedBy: "name",
    },
  ],
  storesId: true as const,
  required: true,
})

export const scenarios = register({
  key: "scenarios",
  label: "MCDA weight sensitivity scenarios",
  least: 3,
  plural: "scenarios",
  settledWhen: {},
  count: { key: "sameWinner", label: "Same winner" },
  columns: [
    keptId("Scen ID", "SEN-", "lastScenario"),
    text("name", "Weighting Sensitivity Scenario"),
    criterionPick("more", "More Weight On"),
    criterionPick("less", "Less Weight On"),
    workedOut("tested", "Weights Tested"),
    workedOut("winner", "Scenario Winner"),
    resultOf("same", "Same Winner?", { [YES]: "good", [NO]: "bad", "-": null }),
  ],
})

const ROUTED = "Routed"

const CLOSED = "Closed"

export const gaps = register({
  key: "gaps",
  label: "Missing information & clarification routing",
  least: 4,
  plural: "gaps",
  settledWhen: {},
  // Either of two answers settles a gap.
  traced: (payload) =>
    tableOf(payload, "gaps").map(({ status }) => status !== OPEN),
  count: { key: "gapsRouted", label: "Gaps routed or closed" },
  columns: [
    keptId("Gap ID", "GAP-B", "lastGap"),
    longText("missing", "Missing Data / Clarification Item"),
    {
      key: "targets",
      label: "Target Alt",
      type: "select",
      multiple: true,
      options: [],
      // Also one that is not included: what is missing may be why.
      optionsFrom: [
        {
          tool: TECH_REGISTRY,
          field: alternatives.field.key,
          column: "id",
          describedBy: "shortName",
        },
      ],
      required: true,
    },
    list("impact", "Impact", [HIGH, "Medium", "Low"]),
    longText("action", "Action / Test Needed"),
    laterPhase("phase", "Routed Phase", { from: 5, multiple: false }),
    rolePick("owner", "Owner"),
    list("status", "Status", [ROUTED, CLOSED, OPEN], OPEN, {
      [ROUTED]: "good",
      [CLOSED]: "good",
    }),
  ],
})
