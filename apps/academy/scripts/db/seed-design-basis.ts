import type { JsonObject } from "@/db/schema"

// The screen P3.1 of the cassava flour line as workbook 03C has it. The app gives the
// IDs of the rows people add, so those hold none. What differs from the sheet is in
// docs/ACADEMY_WORKBOOKS/_.md.

const LOCKED = "Locked"

const OEM = "OEM / COTS"

const CUSTOM = "Custom (AC-PD)"

export const sampleDesignBasis: JsonObject = {
  designBasis: [
    {
      id: "PDB-01",
      parameter: "Raw Feed Rate",
      value: 1000,
      unit: "kg/hr",
      standard: "Wet Basis (WB)",
      note: "Peak seasonal basis is worked out on P3.3",
      verifiedBy: "DE",
      lock: LOCKED,
    },
    {
      id: "PDB-02",
      parameter: "Raw Feed Moisture Content",
      value: 68,
      unit: "% WB",
      standard: "Lab Moisture Test",
      note: "Raw cassava roots as they arrive",
      verifiedBy: "AN",
      lock: LOCKED,
    },
    {
      id: "PDB-03",
      parameter: "Target Product Moisture",
      value: 12,
      unit: "% WB",
      standard: "ISO / GSA Flour Std",
      note: "Max 12.0% WB for 12-mo shelf life",
      verifiedBy: "DE",
      lock: LOCKED,
    },
    {
      id: "PDB-04",
      parameter: "Ambient Air & Feed Temperature",
      value: 28,
      unit: "°C",
      standard: "Site Climate",
      note: "Ghana tropical ambient baseline",
      verifiedBy: "AN",
      lock: LOCKED,
    },
    {
      id: "PDB-05",
      parameter: "Daily Operating Schedule",
      value: 8,
      unit: "hrs/day",
      standard: "Single Shift",
      note: "Nominal 8.0 t/day raw root throughput",
      verifiedBy: "PL",
      lock: LOCKED,
    },
    {
      id: "PDB-06",
      parameter: "Ambient Thermal Heat Loss Factor",
      value: 10,
      unit: "% of heat in",
      standard: "Couper Vol. 97",
      note: "10% insulated duct/cyclone heat loss",
      verifiedBy: "AN",
      lock: LOCKED,
    },
  ],
  otherParameters: [
    {
      parameter: "Dewatered Cake Target Moisture",
      value: 47.6,
      unit: "% WB",
      standard: "Press Spec",
      note: "Mechanical dewatering before thermal dry",
      verifiedBy: "DE",
      lock: LOCKED,
    },
    {
      parameter: "Flash Dryer Hot Air Inlet Temp",
      value: 140,
      unit: "°C",
      standard: "Thermal Spec",
      note: "Avoids starch gelatinization (<150°C)",
      verifiedBy: "DE",
      lock: LOCKED,
    },
  ],
  unitOperations: [
    {
      name: "100-WSH: Rotary Drum Washer",
      function: "Remove soil/grit with borehole spray water",
      temperature: 28,
      pressure: 1.01,
      buffer: "1.5 t Root Reception Hopper (90 min)",
      sourcing: OEM,
      tagged: "Yes",
    },
    {
      name: "200-PEL: Abrasive Drum Peeler",
      function: "Remove outer cortex peel (<2% residual)",
      temperature: 28,
      pressure: 1.01,
      buffer: "400 kg Washed Root Surge Bin",
      sourcing: CUSTOM,
      tagged: "Yes",
    },
    {
      name: "300-GRT: Hammer-Mill Grater",
      function: "Comminute peeled roots to <1.5 mm wet mash",
      temperature: 32,
      pressure: 1.01,
      buffer: "300 L SS304 Mash Buffer Vat",
      sourcing: OEM,
      tagged: "Yes",
    },
    {
      name: "400-PRS: Hydraulic Dewatering Press",
      function: "Express free starch water to 47.6% WB cake",
      temperature: 30,
      pressure: 120,
      buffer: "2x 250 kg Batch Press Frames (Staggered)",
      sourcing: OEM,
      tagged: "Yes",
    },
    {
      name: "500-DRY: Pneumatic Flash Dryer",
      function: "Evaporate 200.6 kg/hr water to 12.0% WB HQCF",
      temperature: 140,
      pressure: 1.01,
      buffer: "Screw Feeder + 2-Stage Cyclone Silo",
      sourcing: CUSTOM,
      tagged: "Yes",
    },
  ],
}
