import type { JsonObject } from "@/db/schema"
import { CONTROL_LIMITS, HAZOP_MATRIX, SAFETY_CLOSURE } from "@/lib/tool-id"
import { INTERLOCKS, VARIABLES } from "@/workbooks/03E/tables"

import type { SeedPerson, SeedScreens } from "./seed-data"
import { sampleHazop, sampleSafetyClosure } from "./seed-hazop"
import { instrumentRecord } from "./seed-instruments"

// The control limits and interlocks of tab P5.1, with the machines as P4.1 numbers them.
// The sheet's words beside a limit are in Action.
export const sampleControlLimits: JsonObject = {
  [VARIABLES]: [
    {
      machines: "EQ-01",
      variable: "Wash Water Header Pressure",
      unit: "bar",
      target: 2.5,
      lowAlarm: 1.8,
      highAlarm: 3.2,
      highTrip: 4,
      action: "Relief",
      layer: "BPCS",
    },
    {
      machines: "EQ-02",
      variable: "Drive Motor Current (Amps)",
      unit: "A",
      target: 11.5,
      highAlarm: 13.5,
      highTrip: 15.5,
      action: "Jam warning; overload trip",
      layer: "BPCS + SIS",
    },
    {
      machines: "EQ-03",
      variable: "Bearing Housing Temp",
      unit: "°C",
      target: 48,
      highAlarm: 65,
      highTrip: 75,
      action: "High alarm; trip",
      layer: "BPCS + SIS",
    },
    {
      machines: "EQ-05",
      variable: "Hydraulic Cake Pressure",
      unit: "bar",
      target: 180,
      highAlarm: 200,
      highTrip: 220,
      action: "High alarm; PRV",
      layer: "BPCS + SIS",
    },
    {
      machines: "EQ-07",
      variable: "Hot Air Inlet Temperature",
      unit: "°C",
      target: 140,
      lowAlarm: 130,
      highAlarm: 150,
      highTrip: 165,
      action: "Fuel cut",
      layer: "SIS (Safety)",
    },
    {
      machines: "EQ-07",
      variable: "Dryer Exhaust Outlet Temp",
      unit: "°C",
      target: 65,
      lowAlarm: 58,
      highAlarm: 72,
      highTrip: 85,
      action: "Fire trip",
      layer: "BPCS + SIS",
    },
    {
      machines: "EQ-09",
      variable: "Cyclone Differential Pressure",
      unit: "kPa",
      target: 1.2,
      highAlarm: 1.8,
      highTrip: 2.4,
      action: "Plugging alarm; blower trip",
      layer: "BPCS",
    },
    {
      machines: "EQ-09",
      variable: "Filter Baghouse ΔP",
      unit: "kPa",
      target: 0.9,
      highAlarm: 1.6,
      highTrip: 2.2,
      action: "Pulse clean; dust trip",
      layer: "BPCS + SIS",
    },
  ],
  [INTERLOCKS]: [
    {
      name: "Dryer Purge & Ignition Sequence",
      condition: "Startup cmd + Cyclone fan running",
      action: "Purge duct 60 s before burner/heater start",
      failSafe: "Fuel/Heater Valve Closed",
      layer: "SIS",
      owner: "CA",
      verified: "Yes",
    },
    {
      name: "Dryer Over-Temp Thermal Trip",
      condition: "TT-701 > 165 °C OR Blower VFD fault",
      action: "Cut heater fuel, open dump damper, keep fan on",
      failSafe: "Heater Off / Damper Safe",
      layer: "SIS",
      owner: "CA",
      verified: "Yes",
    },
    {
      name: "Grater & Peeler Jam Overload",
      condition: "IT-401 > 15.5 A for > 3 s",
      action: "Stop feeder conveyor first, then trip mill",
      failSafe: "Motor De-Energized",
      layer: "BPCS + SIS",
      owner: "DE",
      verified: "Yes",
    },
    {
      name: "Emergency Stop (E-Stop Loop)",
      condition: "Any field E-Stop (HS-001..004) pressed",
      action: "Hardwired safety relay drops MCC contactors",
      failSafe: "Zero-Energy Safe Stop",
      layer: "SIS",
      owner: "CA",
      verified: "Yes",
    },
    {
      name: "Power Loss Transfer Interlock",
      condition: "Grid under-voltage < 340 V",
      action: "Controlled batch hold; prevent hot restart",
      failSafe: "Manual Reset Required",
      layer: "BPCS",
      owner: "AN",
      verified: "Yes",
    },
  ],
}

// Every screen of the phase, complete, in the order of the menu, for the seed, the tests
// of the server and the browser tests (fillScreens). A new screen of 03E is added here
// once.
export const controlPhaseRecords = (
  by: SeedPerson
): SeedScreens["records"] => [
  { by, toolId: CONTROL_LIMITS, values: sampleControlLimits },
  instrumentRecord(by),
  { by, toolId: HAZOP_MATRIX, values: sampleHazop },
  { by, toolId: SAFETY_CLOSURE, values: sampleSafetyClosure },
]
