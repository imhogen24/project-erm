import type { JsonObject } from "@/db/schema"

// The sheet's sample of the first two screens of 03B: a line of five stations. The app
// gives the stations and the limitations their IDs, WS-01 and LIM-01 on.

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
