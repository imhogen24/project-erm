import type { TestKind } from "@/db/project-lists"

// What the sample screen of 02F and its gate share. The gate is read where no screen is
// defined yet, so it never imports the screen itself.

export const PROTOTYPE_TESTS = "S6"

export const PASS = "Pass"

export const FAIL = "Fail"

export const PENDING = "Pending"

// From tab P6.2.
export const safetyChecks = [
  { fitId: "FIT-01", item: "Belt & Drum Guard Probe Check" },
  { fitId: "FIT-02", item: "E-Stop & Earth Continuity (LOTO)" },
  { fitId: "FIT-03", item: "Peeling & Grating Drum Concentricity" },
  { fitId: "FIT-04", item: "V-Belt Tension & Pulley Alignment" },
  { fitId: "FIT-05", item: "Benchtop Anti-Vibration Feet Seating" },
] as const

type TestRow = { testId: string; metric: string; kind: TestKind; limit: string }

// From tab P6.3.
export const tests: readonly TestRow[] = [
  {
    testId: "TST-01",
    metric: "Peeling Efficiency (Fresh Tubers)",
    kind: "Performance",
    limit: ">= 92.0%",
  },
  {
    testId: "TST-02",
    metric: "Continuous Grating Throughput",
    kind: "Performance",
    limit: ">= 150 kg/hr",
  },
  {
    testId: "TST-03",
    metric: "Residual Pulp / Flesh Loss",
    kind: "Performance",
    limit: "<= 5.0%",
  },
  {
    testId: "TST-04",
    metric: "E-Stop Coast-Down Stop Time",
    kind: "Safety",
    limit: "<= 3.0 s",
  },
  {
    testId: "TST-05",
    metric: "Guard Harmonic & Acoustic Noise",
    kind: "Performance",
    limit: "<= 78.0 dBA",
  },
  {
    testId: "TST-06",
    metric: "20-Hr Washdown & Hopper Seal",
    kind: "Performance",
    limit: "<= 0.20 mm / 0 leak",
  },
]
