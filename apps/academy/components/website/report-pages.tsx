import type { ReactNode } from "react"

import {
  DataCell,
  DataRow,
  DataTable,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import {
  reportChapters,
  reportParts,
  reportSpecifications,
  reportTitleSheet,
} from "@/lib/website-sample"

function Person({ role, children }: { role: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{role}</dt>
      <dd className="text-base">{children}</dd>
    </div>
  )
}

function TitleSheet() {
  const { title, level, leader, students, supervisor } = reportTitleSheet

  return (
    <div className="flex flex-1 flex-col justify-between gap-10">
      <div className="flex flex-col gap-3">
        <p className="text-3xl leading-tight font-semibold text-balance text-foreground sm:text-4xl">
          {title}
        </p>
        <p className="text-base">{level}</p>
      </div>
      <dl className="grid gap-x-6 gap-y-4 border-t border-foreground/20 pt-6 sm:grid-cols-2">
        <Person role="Project leader">{leader}</Person>
        {students.map(({ name, roleText }) => (
          <Person key={name} role={roleText}>
            {name}
          </Person>
        ))}
        <Person role="Supervisor">{supervisor}</Person>
      </dl>
    </div>
  )
}

function Contents() {
  return (
    <ol className="flex flex-col">
      {reportChapters.map(({ id, name }) => (
        <li
          key={id}
          className="border-b border-foreground/20 py-3 text-base first:pt-0"
        >
          {name}
        </li>
      ))}
    </ol>
  )
}

function Specification() {
  return (
    <div className="@container border border-foreground/20">
      <DataTable
        label="Master design specification"
        columns={["ID", "Parameter", "Target", "Unit", "Verification method"]}
        widths={widthsOf(["short", "text", "standard", "short", "text"])}
      >
        {reportSpecifications().map(
          ({ id, parameter, target, unit, method }) => (
            <DataRow key={id}>
              <DataCell label="ID">
                <span className="whitespace-nowrap">{id}</span>
              </DataCell>
              <DataCell label="Parameter">
                <Line>{parameter}</Line>
              </DataCell>
              <DataCell label="Target">
                <Line>{target}</Line>
              </DataCell>
              <DataCell label="Unit">
                <Line>{unit}</Line>
              </DataCell>
              <DataCell label="Verification method">
                <Line>{method}</Line>
              </DataCell>
            </DataRow>
          )
        )}
      </DataTable>
    </div>
  )
}

function PartsList() {
  return (
    <div className="@container border border-foreground/20">
      <DataTable
        label="Parts list"
        columns={["Part", "Quantity", "Made or bought", "Unit cost", "Cost"]}
        widths={widthsOf(["long", "short", "short", "short", "short"])}
      >
        {reportParts().map(
          ({ name, quantity, madeOrBought, unitCost, cost }) => (
            <DataRow key={name}>
              <DataCell label="Part">
                <Line>{name}</Line>
              </DataCell>
              <DataCell label="Quantity">
                <Line className="tabular-nums">{quantity}</Line>
              </DataCell>
              <DataCell label="Made or bought">
                <Line>{madeOrBought}</Line>
              </DataCell>
              <DataCell label="Unit cost">
                <Line className="whitespace-nowrap tabular-nums">
                  {unitCost}
                </Line>
              </DataCell>
              <DataCell label="Cost">
                <Line className="whitespace-nowrap tabular-nums">{cost}</Line>
              </DataCell>
            </DataRow>
          )
        )}
      </DataTable>
    </div>
  )
}

export type ReportPage = { name: string; content: ReactNode }

// The pages of the sample report, drawn from the sample data on the server.
export const reportPages = (): ReportPage[] => [
  { name: "Title sheet", content: <TitleSheet /> },
  { name: "Contents", content: <Contents /> },
  { name: "Master design specification", content: <Specification /> },
  { name: "Parts list", content: <PartsList /> },
]
