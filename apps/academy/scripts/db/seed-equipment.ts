import type { JsonObject } from "@/db/schema"
import {
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import {
  BUY,
  CUSTOM,
  DATASHEETS,
  EQUIPMENT,
  MACHINE,
} from "@/workbooks/03D/equipment"
import {
  CIVIL_TIES,
  COMPRESSOR,
  CONFIRMED,
  DEFAULT_POWER_FACTOR,
  EQUIPMENT_DEMAND,
  GENERATOR,
  INFRASTRUCTURE,
  LOCKED,
  OTHER_CONSUMERS,
  WATER_FILTER,
  WATER_TANK,
} from "@/workbooks/03D/utilities"

import type { SeedPerson, SeedScreens } from "./seed-data"

// The answers of the phase P4 Equipment and utilities, from the sheet's flour line (03D).

const MAINS = "400V / 3-Ph / 50Hz"

// The ten machines of the tab P4.1. The app gives them EQ-01 to EQ-10 as it saves them.
// The sheet counts four unit operations and P3 has five, so they name those of P3.
export const sampleSchedule: JsonObject = {
  [EQUIPMENT]: [
    {
      name: "Rotary Drum Root Washer & Spray",
      unitOperations: "UOP-01",
      duty: "1,150 kg/hr roots; 2.5 bar spray",
      material: "AISI 304 SS",
      unitPower: 3,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Abrasive Drum Peeler (Food-Grade)",
      unitOperations: "UOP-02",
      duty: "1,150 kg/hr; <2% peel residue",
      material: "AISI 304 SS",
      unitPower: 5.5,
      quantity: 1,
      route: CUSTOM,
    },
    {
      name: "Hammer-Mill Wet Cassava Grater",
      unitOperations: "UOP-03",
      duty: "1,020 kg/hr peeled; <1.5 mm mesh",
      material: "AISI 316L SS",
      unitPower: 15,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Progressive Cavity Mash Pump",
      unitOperations: "UOP-03, UOP-04",
      duty: "1,250 kg/hr wet mash; 2.0 bar",
      material: "AISI 316L SS",
      unitPower: 2.2,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Automated Hydraulic Dewatering Press",
      unitOperations: "UOP-04",
      duty: "1,250 kg/hr -> 42% MC cake",
      material: "AISI 304 SS / CS",
      unitPower: 7.5,
      quantity: 1,
      route: CUSTOM,
    },
    {
      name: "Cake Breaker & Metering Screw Feeder",
      unitOperations: "UOP-04, UOP-05",
      duty: "650 kg/hr wet cake; VFD feed",
      material: "AISI 304 SS",
      unitPower: 3,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Pneumatic Flash Dryer Column (18 m)",
      unitOperations: "UOP-05",
      duty: "345 kg/hr water evap; 140 °C in",
      material: "AISI 304 SS",
      unitPower: 0,
      quantity: 1,
      route: CUSTOM,
    },
    {
      name: "Biomass Indirect Hot-Air Furnace",
      unitOperations: "UOP-05",
      duty: "310 kW_th clean air @ 140 °C",
      material: "310S / Refractory",
      unitPower: 4,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Twin-Cyclone & Pulse-Jet Baghouse",
      unitOperations: "UOP-05",
      duty: "305 kg/hr HQCF @ <=10% MC",
      material: "AISI 304 SS",
      unitPower: 1.5,
      quantity: 1,
      route: BUY,
    },
    {
      name: "Main Induced-Draft Process Blower",
      unitOperations: "UOP-05",
      duty: "4,800 Nm³/hr @ 3.5 kPa static",
      material: "Carbon Steel / SS",
      unitPower: 18.5,
      quantity: 1,
      route: BUY,
    },
  ],
}

// The six datasheets of the tab P4.2, DSH-01 to DSH-06.
export const sampleDatasheets: JsonObject = {
  [DATASHEETS]: [
    {
      [MACHINE]: "EQ-01",
      length: 2400,
      width: 1100,
      height: 1450,
      dryMass: 420,
      operatingMass: 880,
      supply: MAINS,
      interfaces: "DN50 Water In; DN100 Drain",
      finish: "SS304 2B; CIP Spray",
    },
    {
      [MACHINE]: "EQ-02",
      length: 1800,
      width: 1000,
      height: 1350,
      dryMass: 380,
      operatingMass: 610,
      supply: MAINS,
      interfaces: "300x300 Chute; DN80 Peel Drain",
      finish: "SS304; Food-Grade Rollers",
    },
    {
      [MACHINE]: "EQ-03",
      length: 1400,
      width: 950,
      height: 1500,
      dryMass: 510,
      operatingMass: 650,
      supply: MAINS,
      interfaces: "350x350 Hopper; DN100 Mash Out",
      finish: "SS316L Rotor; Ra<=1.6 um",
    },
    {
      [MACHINE]: "EQ-05",
      length: 1900,
      width: 1400,
      height: 2200,
      dryMass: 1150,
      operatingMass: 1650,
      supply: MAINS,
      interfaces: "DN80 Filtrate; 210 bar Hyd Pack",
      finish: "SS304 Contact; Drip Tray",
    },
    {
      [MACHINE]: "EQ-07",
      length: 2200,
      width: 1800,
      height: 18_000,
      dryMass: 1600,
      operatingMass: 1720,
      supply: "N/A (Pneumatic)",
      interfaces: "DN400 Hot Air In; DN350 Top Out",
      finish: "SS304 Insulated (50 mm)",
    },
    {
      [MACHINE]: "EQ-10",
      length: 1300,
      width: 1100,
      height: 1400,
      dryMass: 490,
      operatingMass: 490,
      supply: "400V / 3-Ph / 50Hz (VFD)",
      interfaces: "DN350 Suction; DN350 Stack",
      finish: "Dynamic Bal G6.3; Silencer",
    },
  ],
}

// The site supply limits for P4 of the cassava flour line, set by the supervisor.
export const sampleSiteSupplyLimits = [
  {
    limit: "site_power_supply" as const,
    value: "120",
    reason: "Verified site grid transformer supply",
  },
  {
    limit: "site_water_supply" as const,
    value: "6",
    reason: "Verified borehole and site water supply",
  },
] as const

export const siteSupplyLimits = (by: SeedPerson) =>
  sampleSiteSupplyLimits.map((entry) => ({ by, ...entry }))

// The site utility balance of tab P4.3: load factors, water, compressed air and heat for
// EQ-01 to EQ-10, plus AUX-01.
export const sampleUtilityBalance: JsonObject = {
  powerFactor: DEFAULT_POWER_FACTOR,
  [EQUIPMENT_DEMAND]: [
    { id: "EQ-01", loadFactor: 0.85, water: 2.2, air: 0, thermal: 0 },
    { id: "EQ-02", loadFactor: 0.85, water: 0.4, air: 0, thermal: 0 },
    { id: "EQ-03", loadFactor: 0.9, water: 0.2, air: 0, thermal: 0 },
    { id: "EQ-04", loadFactor: 0.85, water: 0, air: 0, thermal: 0 },
    { id: "EQ-05", loadFactor: 0.75, water: 0, air: 0, thermal: 0 },
    { id: "EQ-06", loadFactor: 0.85, water: 0, air: 0, thermal: 0 },
    { id: "EQ-07", loadFactor: 0, water: 0, air: 0, thermal: 0 },
    { id: "EQ-08", loadFactor: 0.85, water: 0, air: 0, thermal: 310 },
    { id: "EQ-09", loadFactor: 0.85, water: 0, air: 18, thermal: 0 },
    { id: "EQ-10", loadFactor: 0.92, water: 0, air: 0, thermal: 0 },
  ],
  [OTHER_CONSUMERS]: [
    {
      name: "CIP Washdown Pump, Borehole & Hall Lighting",
      installedKw: 5.5,
      loadFactor: 0.65,
      water: 1.5,
      air: 4,
      thermal: 0,
    },
  ],
  notes: "Includes inline Y-strainer for silt.",
}

// The utility infrastructure and civil tie-ins of tab P4.4: INF-01 to INF-04 and
// CIV-01 to CIV-04.
export const sampleUtilityInfra: JsonObject = {
  [INFRASTRUCTURE]: [
    {
      subsystem: "Potable Process Water Buffer Tank",
      kind: WATER_TANK,
      designBasis: "6-hr peak autonomy @ 4.95 m³/hr",
      sizedCapacity: 30,
      details: "HDPE / SS",
      interface: "DN50 Header + Booster Pump",
      owner: "DE, AN",
      scopeBoundary: "S03 Spec Only (Client Installs)",
      status: LOCKED,
    },
    {
      subsystem: "Standby Diesel Generator + ATS",
      kind: GENERATOR,
      designBasis: "100% peak plant load (<= 80% load)",
      sizedCapacity: 150,
      details: "400V 3-Ph",
      interface: "Main MDB + Auto Transfer Switch",
      owner: "AN",
      scopeBoundary: "S03 Spec Only (Client Procures)",
      status: LOCKED,
    },
    {
      subsystem: "Compressed Air Skid & Receiver",
      kind: COMPRESSOR,
      designBasis: "Pulse-jet baghouse + pneumatic gates",
      sizedCapacity: 30,
      details: "7 bar + 500 L receiver",
      interface: '1/2" Ring Main + FRL Drop',
      owner: "DE",
      scopeBoundary: "OEM Package Spec",
      status: LOCKED,
    },
    {
      subsystem: "Borehole Dual Y-Strainer & Sand Filter",
      kind: WATER_FILTER,
      designBasis: "Prevent EQ-01 spray nozzle clogging",
      sizedCapacity: 8,
      details: "50 micron",
      interface: "Pre-Buffer Tank Inlet",
      owner: "DE",
      scopeBoundary: "Fixes 03A ISS-04 Clogging",
      status: LOCKED,
    },
  ],
  [CIVIL_TIES]: [
    {
      requirement: "Reinforced Concrete Plinths",
      equipment: "EQ-03, EQ-05",
      designLoad: "2.5x static weight; anti-vib pads",
      hygieneSafety: "Sealed epoxy curb; zero grout cracks",
      excludedScope: "Structural rebar & pouring by Client",
      verifiedBy: "DE",
      status: CONFIRMED,
    },
    {
      requirement: "Sloped Epoxy Floor & Trench Drains",
      equipment: "EQ-01, EQ-02",
      designLoad: "2.0% slope to DN150 SS grate",
      hygieneSafety: "Basket traps for peel/solids",
      excludedScope: "Civil slab & sewer tie by Client",
      verifiedBy: "DE",
      status: CONFIRMED,
    },
    {
      requirement: "18 m Flash Dryer Roof Penetration",
      equipment: "EQ-07, EQ-09",
      designLoad: "20 m structural steel frame + flashing",
      hygieneSafety: "Weatherproof boot; lightning rod",
      excludedScope: "Roof steelwork by Client EPC",
      verifiedBy: "AN",
      status: CONFIRMED,
    },
    {
      requirement: "Biomass Furnace Flue & Ash Bay",
      equipment: "EQ-08",
      designLoad: "22 m insulated stack; fire wall",
      hygieneSafety: "2-hr fire-rated partition",
      excludedScope: "Building masonry by Client",
      verifiedBy: "DE",
      status: CONFIRMED,
    },
  ],
}

// Every screen of the phase, complete, in the order of the menu, for the seed, the tests
// of the server and the browser tests (fillScreens). A new screen of 03D is added here
// once.
export const equipmentPhaseRecords = (
  by: SeedPerson
): SeedScreens["records"] => [
  { by, toolId: EQUIPMENT_SCHEDULE, values: sampleSchedule },
  {
    by,
    toolId: EQUIPMENT_DATASHEETS,
    values: sampleDatasheets,
    drawings: [{ field: "arrangement", picture: "equipment-arrangement" }],
  },
  { by, toolId: SITE_UTILITY_BALANCE, values: sampleUtilityBalance },
  { by, toolId: UTILITY_INFRA_CIVIL, values: sampleUtilityInfra },
]
