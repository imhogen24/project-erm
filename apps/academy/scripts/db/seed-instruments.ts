import type { JsonObject } from "@/db/schema"
import { INSTRUMENT_PID } from "@/lib/tool-id"
import {
  CHANNELS,
  channelTypes,
  INSTRUMENTS,
  SHEETS,
} from "@/workbooks/03E/instrument-tables"

import type { SeedPerson, SeedScreens } from "./seed-data"

// The instruments of tab P5.2, with the machines as P4.1 numbers them.

const instrument = (
  tag: string,
  description: string,
  machines: string,
  measures: string,
  range: string,
  signal: string,
  ioType: string,
  ipRating: string
): JsonObject => ({
  tag,
  description,
  machines,
  measures,
  range,
  signal,
  ioType,
  ipRating,
  plcSync: "Yes",
})

const instruments = [
  instrument(
    "PT-101",
    "Wash Water Header Pressure Transmitter",
    "EQ-01",
    "CTL-01",
    "0–6 bar",
    "4–20 mA",
    "AI",
    "IP67"
  ),
  instrument(
    "FT-101",
    "Wash Water Electromagnetic Flowmeter",
    "EQ-01",
    "",
    "0–10 m³/hr",
    "4–20 mA",
    "AI",
    "IP67"
  ),
  instrument(
    "IT-201",
    "Abrasive Peeler Motor Current Transducer",
    "EQ-02",
    "CTL-02",
    "0–25 A",
    "4–20 mA",
    "AI",
    "IP65"
  ),
  instrument(
    "TT-401",
    "Hammer-Mill Bearing RTD Sensor",
    "EQ-03",
    "CTL-03",
    "0–150 °C",
    "PT100",
    "AI",
    "IP65"
  ),
  instrument(
    "VFD-401",
    "Hammer-Mill Variable Frequency Drive",
    "EQ-03",
    "",
    "0–50 Hz",
    "Modbus",
    "AO",
    "IP54"
  ),
  instrument(
    "PT-501",
    "Hydraulic Press Line Pressure Transmitter",
    "EQ-05",
    "CTL-04",
    "0–250 bar",
    "4–20 mA",
    "AI",
    "IP65"
  ),
  instrument(
    "WT-501",
    "Dewatered Cake Hopper Load Cell",
    "EQ-05",
    "",
    "0–500 kg",
    "4–20 mA",
    "AI",
    "IP67"
  ),
  instrument(
    "TT-701",
    "Flash Dryer Hot Air Inlet Thermocouple",
    "EQ-07",
    "CTL-05",
    "0–250 °C",
    "Type-K",
    "AI",
    "IP65"
  ),
  instrument(
    "TT-702",
    "Flash Dryer Exhaust Outlet Temp Sensor",
    "EQ-07",
    "CTL-06",
    "0–150 °C",
    "PT100",
    "AI",
    "IP65"
  ),
  instrument(
    "PDT-702",
    "Cyclone & Baghouse Differential Press.",
    "EQ-09",
    "CTL-07, CTL-08",
    "0–5 kPa",
    "4–20 mA",
    "AI",
    "IP65"
  ),
  instrument(
    "XV-701",
    "Dryer Fuel / Heater Safety Shutoff Valve",
    "EQ-07",
    "",
    "DN25 Fail-Close",
    "24 VDC",
    "DO",
    "IP65"
  ),
  instrument(
    "HS-001",
    "Line Emergency Stop Pushbutton Loop",
    "",
    "",
    "Dual-Ch NC",
    "24 VDC",
    "DI",
    "IP65"
  ),
]

// The four that the interlocks of P5.1 name and the sheet has in no list.
const missing = [
  instrument(
    "IT-401",
    "Grater Motor Current Transducer",
    "EQ-03",
    "",
    "0–25 A",
    "4–20 mA",
    "AI",
    "IP65"
  ),
  instrument(
    "HS-002",
    "Emergency Stop at the Press",
    "EQ-05",
    "",
    "Dual-Ch NC",
    "24 VDC",
    "DI",
    "IP65"
  ),
  instrument(
    "HS-003",
    "Emergency Stop at the Dryer",
    "EQ-07",
    "",
    "Dual-Ch NC",
    "24 VDC",
    "DI",
    "IP65"
  ),
  instrument(
    "HS-004",
    "Emergency Stop at the Blower",
    "EQ-10",
    "",
    "Dual-Ch NC",
    "24 VDC",
    "DI",
    "IP65"
  ),
]

const sheets = (first = "", second = ""): JsonObject[] => [
  {
    title: "Reception–Grating",
    machines: "EQ-01, EQ-02, EQ-03",
    tags: `PT-101, FT-101, IT-201, TT-401, VFD-401, HS-001${first}`,
  },
  {
    title: "Dewatering–Flash Drying",
    machines: "EQ-04, EQ-05, EQ-06, EQ-07, EQ-08, EQ-09, EQ-10",
    tags: `PT-501, WT-501, TT-701, TT-702, PDT-702, XV-701, HS-001${second}`,
  },
]

const channels = [
  { module: "16-Ch AI Module", chosen: 16, ups: "Yes" },
  { module: "4-Ch AO Module", chosen: 4, ups: "Yes" },
  { module: "16-Ch DI Module", chosen: 16, ups: "Yes" },
  { module: "16-Ch DO Module", chosen: 16, ups: "Yes" },
].map((row, index) => ({ ...channelTypes[index]!, ...row }))

// As the sheet has it, with the four tags in no list.
export const sampleInstruments: JsonObject = {
  [INSTRUMENTS]: instruments,
  [SHEETS]: sheets(),
  [CHANNELS]: channels,
}

// The same with every tag where it must be, for the tests.
export const completeInstruments: JsonObject = {
  [INSTRUMENTS]: [...instruments, ...missing],
  [SHEETS]: sheets(", IT-401", ", HS-002..004"),
  [CHANNELS]: channels,
}

export const instrumentRecord = (
  by: SeedPerson,
  values = completeInstruments
): SeedScreens["records"][number] => ({
  by,
  toolId: INSTRUMENT_PID,
  values,
  drawings: [
    {
      field: SHEETS,
      cell: { row: 0, column: "drawing" },
      picture: "pid-reception-grating",
    },
    {
      field: SHEETS,
      cell: { row: 1, column: "drawing" },
      picture: "pid-dewatering-drying",
    },
  ],
})
