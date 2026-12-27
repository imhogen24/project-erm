import type { JsonObject } from "@/db/schema"

// The first 18 parts of the tab P6.1 Master BOM of workbook 02E, for the tests of
// the sample screen S2 and the sample report of the public website: the name, how
// many, made or bought, and the mass (kg) and cost (GHS) of one.
const masterBom: [string, number, "Make" | "Buy", number, number][] = [
  ["Base Frame Weldment (40x40x3 SHS)", 1, "Make", 13.8, 390],
  ["Hygienic Top Deck & Peeler Hopper", 1, "Make", 5.8, 360],
  ["Abrasive Peeling Drum (Ø280x400 mm)", 1, "Make", 4.6, 310],
  ["Peeler Drive Shaft (Ø25 g6, R1.5 Keyway)", 1, "Make", 2, 195],
  ["Pillow Block Bearing Unit (UCP205)", 4, "Buy", 0.85, 85],
  ["Perforated Grating Drum (Ø220 mm)", 1, "Make", 2.4, 280],
  ["Grater Shaft & Hub Flange (H7/k6)", 1, "Make", 1.7, 185],
  ["Pusher Chute & Spring Guide", 1, "Make", 2.6, 190],
  ["Electric Motor (1.0 kW, 1400 rpm, 1-ph)", 1, "Buy", 9.8, 760],
  ["Slotted Motor Mount Plate (5 mm + Ribs)", 1, "Make", 1.9, 95],
  ["V-Belt & Pulley Transmission Set", 1, "Buy", 1.6, 145],
  ["2.0 mm SS304 Belt & Drum Guard (OPT-03)", 1, "Make", 1.85, 165],
  ["Interlock Hopper Lid & Latch", 1, "Make", 1.2, 115],
  ["IP54 E-Stop & DOL Starter Enclosure", 1, "Buy", 1.1, 155],
  ["3G2.5 Power Cord & Gland Kit", 1, "Buy", 0.6, 70],
  ["Removable Pulp & Starch Catch Tray", 1, "Make", 1.75, 160],
  ["Anti-Vibration Leveling Feet (M10)", 4, "Buy", 0.15, 20],
  ["A2-70 Stainless Fastener Kit (M8/M10)", 1, "Buy", 0.9, 130],
]

export const sampleParts: JsonObject = {
  parts: masterBom.map(([name, quantity, makeBuy, unitMass, unitCost]) => ({
    name,
    quantity,
    makeBuy,
    unitMass,
    unitCost,
  })),
  evidence: [{ description: "Field visit photo" }],
}
