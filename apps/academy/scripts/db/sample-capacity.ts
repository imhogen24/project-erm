import type { JsonObject } from "@/db/schema"

// The sheet's sample of the four screens of 03B: a line of five stations. The app
// gives the stations, limitations, findings and actions their IDs, WS-01, LIM-01,
// TOC-01 and ACT-01 on.

const stationOf = (
  name: string,
  setup: number,
  downtime: number,
  wait: number
) => ({ name, setup, downtime, wait, isIncluded: "Yes" })

export const sampleBasis: JsonObject = {
  shift: 480,
  breaks: 30,
  throughput: 1200,
  batch: 500,
  stations: [
    stationOf("Reception, Weighing & Mud Sorting", 2.5, 1.5, 10),
    stationOf("Rotary Drum Washing & Spray Rinse", 3, 4, 5),
    stationOf("Abrasive Peeling & Manual Trimming", 4, 5, 18),
    stationOf("Hammer-Mill Grating Unit", 2, 2, 12),
    stationOf("Hydraulic Press Dewatering", 6, 8, 14),
  ],
}

const trialsOf = (id: string, ...trials: number[]) => ({
  id,
  ...Object.fromEntries(
    trials.map((trial, index) => [`trial${index + 1}`, trial])
  ),
})

const runOf = (
  id: string,
  loss: number,
  ideal: number,
  batchesRun: number,
  goodBatches: number
) => ({ id, loss, ideal, batchesRun, goodBatches })

export const sampleStudy: JsonObject = {
  trials: [
    trialsOf("WS-01", 11.5, 12, 12.5, 11.8, 12.2),
    trialsOf("WS-02", 13.5, 14.2, 14, 14.5, 13.8),
    trialsOf("WS-03", 24, 26.5, 28, 25.5, 26),
    trialsOf("WS-04", 9.5, 10.2, 10, 10.3, 10),
    trialsOf("WS-05", 32, 34.5, 36, 33.5, 34),
  ],
  oee: [
    runOf("WS-01", 55, 11.5, 13, 12),
    runOf("WS-02", 85, 13.5, 13, 12),
    runOf("WS-03", 110, 22, 10, 9),
    runOf("WS-04", 60, 9.5, 13, 13),
    runOf("WS-05", 125, 28, 8, 7),
  ],
  limitations: [
    {
      stations: "WS-01, WS-03",
      limitation:
        "Rainy-season cassava roots carry higher mud load, inflating manual scraping and trim variance.",
      impact: "+/- 12% peel trim time swing",
      mitigation: "Sample both wet and dry-harvest root batches in P6.",
      owner: "AN",
      isLogged: "Yes",
    },
    {
      stations: "WS-05",
      limitation:
        "Night-shift hydraulic press jacking cycle times rely on operator logbook rather than live stopwatch.",
      impact: "+/- 5 min press cycle uncertainty",
      mitigation: "Run 3-day timed verification during P6 simulation.",
      owner: "AN",
      isLogged: "Yes",
    },
    {
      stations: "WS-02",
      limitation:
        "Borehole water pressure drops during concurrent washdown, slowing spray rinse rate.",
      impact: "Adds 2-4 min rinse delay",
      mitigation: "Flagged for P4/P6 inline booster & Y-strainer check.",
      owner: "DE",
      isLogged: "Yes",
    },
  ],
}

export const sampleTaktAndToc: JsonObject = {
  takt: [
    { id: "WS-01", queue: "Minimal queue at weighbridge" },
    { id: "WS-02", queue: "4-hr nozzle clog backlog" },
    { id: "WS-03", queue: "Heavy tuber pileup before trim tables" },
    { id: "WS-04", queue: "Starved intermittently waiting on WS-03" },
    { id: "WS-05", queue: "Largest WIP sack backlog before press" },
  ],
  findings: [
    {
      phenomenon:
        "Dewatered cake stalls before flash dryer; press sacks pile up",
      station: "WS-05",
      classification: "Primary Bottleneck",
      rootCause:
        "Manual hydraulic jack cycle (48.0 min eff.) caps line at ~533 kg/hr.",
      gain: 420,
      targetPhase: "P6 Layout / Equip",
      verified: "Yes",
    },
    {
      phenomenon:
        "Manual knife trimming creates 18 min WIP queue after drum peeler",
      station: "WS-03",
      classification: "Secondary Constraint",
      rootCause:
        "Fixed-drum abrasive gap leaves 35% residual peel requiring 6 trimmers.",
      gain: 240,
      targetPhase: "AC-PD Custom / P6",
      verified: "Yes",
    },
    {
      phenomenon:
        "Hammer-mill grater runs idle 30% of shift despite 15 kW motor",
      station: "WS-04",
      classification: "Downstream Symptom",
      rootCause:
        "Grater is starved by upstream WS-03 trimming bottleneck, not undersized.",
      gain: 0,
      targetPhase: "No Equip Change",
      verified: "Yes",
    },
    {
      phenomenon: "Drum washer spray nozzles clog every 4 hrs",
      station: "WS-02",
      classification: "Quick-Win Loss",
      rootCause:
        "Silty borehole water lacks inline Y-strainer; easy low-cost fix.",
      gain: 60,
      targetPhase: "Immediate Quick-Win",
      verified: "Yes",
    },
  ],
}

export const sampleConstraintReport: JsonObject = {
  actions: [
    {
      finding: "TOC-01",
      intervention:
        "Replace manual jack with motorized twin-cage screw/hydraulic press + dual-rack staging",
      routing: "AC-PR.P6 (Layout/Sim)",
      owner: "DE, AN",
      status: "Planned",
    },
    {
      finding: "TOC-02",
      intervention:
        "Redesign abrasive drum clearance & roller geometry to cut manual re-trimming by 70%",
      routing: "AC-PD (Custom Equip)",
      machine: "Abrasive Drum Peeler",
      owner: "DE",
      status: "Route AC-PD",
    },
    {
      finding: "TOC-03",
      intervention:
        "Re-layout tub transfer path & add continuous chute feed once WS-03/05 debottlenecked",
      routing: "AC-PR.P6 (Layout/Sim)",
      owner: "CA, AN",
      status: "Planned",
    },
    {
      finding: "TOC-04",
      intervention: "Install 100-mesh inline Y-strainer on borehole wash line",
      routing: "Immediate Quick-Win",
      owner: "TE",
      status: "Approved",
    },
  ],
}
