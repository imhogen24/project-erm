import type { JsonObject } from "@/db/schema"
import { CLOSED, PENDING, YES } from "@/workbooks/02D/lists"

// The two screens of 02D as the sheet fills them in, for the sample project of RDP-421
// and the tests. The app gives the materials, load cases and hotspots their IDs, VVM-01,
// SIM-01 and OPT-01 on. The applied loads are those of this machine, 31.83 N·m at
// 450 rpm, and not of the sheet's smaller one.

const material = (
  name: string,
  parts: string,
  elastic: number,
  poisson: number,
  strength: number
): JsonObject => ({
  name,
  parts,
  elastic,
  poisson,
  yield: strength,
  targetFactor: 2,
  locked: YES,
})

const loadCase = (
  part: string,
  materialId: string,
  methods: string,
  loads: string,
  applied: string,
  conditions: string,
  maxDeflection: number
): JsonObject => ({
  part,
  material: materialId,
  methods,
  loads,
  applied,
  conditions,
  maxDeflection,
  deFeatured: YES,
  bcsLocked: YES,
})

export const sampleCharter: JsonObject = {
  solver: "SolidWorks Sim / ANSYS Mechanical",
  materials: [
    material("AISI 316L SS, peeling drum shaft", "PRT-03", 193, 0.27, 290),
    material(
      "AISI 304 SS, grating and peeling drum",
      "PRT-02",
      193,
      0.29,
      215
    ),
    material(
      "AISI 304 SS, hopper, chute and guard",
      "PRT-07, PRT-08, PRT-09, PRT-11",
      193,
      0.29,
      215
    ),
    material(
      "S235JR mild steel, base frame and motor plate",
      "PRT-01",
      210,
      0.3,
      235
    ),
    material(
      "Hardened alloy steel, guide pins and keys",
      "",
      210,
      0.29,
      550
    ),
    material(
      "Neoprene / HDPE, anti-vibration feet and bushings",
      "",
      2.4,
      0.38,
      45
    ),
  ],
  cases: [
    loadCase(
      "Peeling Drum Shaft",
      "VVM-01",
      "Static, Fatigue",
      "LD-01, LD-02",
      "31.83 N·m torque + 220 N radial peeling @ 450 rpm",
      "UCP206 bearing seats remote disp (radial fixed)",
      0.5
    ),
    loadCase(
      "Rotary Peeling & Grating Drum",
      "VVM-02",
      "Static, Modal",
      "LD-03",
      "79.575 N·m tuber jam shock (2.5x) + 0–200 Hz modal",
      "Fixed H7 hub bore & flange clamp face",
      0.5
    ),
    loadCase(
      "Feed Hopper & Tuber Chute",
      "VVM-03",
      "Static",
      "LD-04",
      "150 N cassava batch + 35 N manual tamper load",
      "Bolted flange faces fixed to frame top rail",
      1
    ),
    loadCase(
      "Base Frame Weldment",
      "VVM-04",
      "Static, Tipping",
      "LD-06",
      "620 N gravity + 60 N lateral push @ hopper rim",
      "4x neoprene foot pads compression-only support",
      1
    ),
    loadCase(
      "Drum Guard & Discharge Hood",
      "VVM-03",
      "Harmonic, Static",
      "LD-05",
      "25 N bump + 7.5 Hz drum / 23.3 Hz motor harmonic",
      "2-point thumb-screw mount fixed constraints",
      1
    ),
    loadCase(
      "Motor Plate & Washdown ΔT",
      "VVM-04",
      "Thermal, Static",
      "LD-05",
      "31.83 N·m reaction torque + 65°C washdown ΔT",
      "4x M8 bolts bonded to frame cross-member",
      0.5
    ),
  ],
}

const result = (
  id: string,
  stress: number,
  deflection: number,
  mode: number
): JsonObject => ({ id, stress, deflection, mode })

export const sampleResults: JsonObject = {
  results: [
    result("SIM-01", 45.1, 0.09, 138),
    result("SIM-02", 53.9, 0.16, 92.4),
    result("SIM-03", 27.5, 0.144, 71),
    result("SIM-04", 20.1, 0.215, 52.8),
    result("SIM-05", 74.2, 0.42, 46.5),
    result("SIM-06", 38.4, 0.08, 86),
  ],
  hotspots: [
    {
      loadCase: "SIM-01",
      hotspot: "Drum shaft keyway",
      change:
        "Increased keyway shoulder fillet from R0.5 to R1.5 mm (Kt reduced)",
      factorBefore: 2.15,
      owner: "DE, AN",
      status: CLOSED,
    },
    {
      loadCase: "SIM-06",
      hotspot: "Motor mount plate",
      change: "Added 2x 5 mm triangular gusset ribs beneath motor flange",
      factorBefore: 3.1,
      owner: "DE, AN",
      status: CLOSED,
    },
    {
      loadCase: "SIM-05",
      hotspot: "Drum guard, 24.2 Hz",
      change:
        "Thickened SS304 hood 1.5 -> 2.0 mm & added 3rd mount tab (>45 Hz)",
      factorBefore: 1.65,
      owner: "DE, AN",
      status: PENDING,
    },
  ],
}
