import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04B, P2.4 and P2.5: the filled rows of its tables. The app gives
// the IDs as it saves them, and works out every number.

const readings = [
  [
    "2026-12-10",
    31.5,
    "INS-05",
    "Peak Solar Irradiance (Noon Clear)",
    845,
    "W/m2",
  ],
  [
    "2026-12-10",
    30.2,
    "INS-05",
    "Solar Irradiance (Partly Cloudy)",
    510,
    "W/m2",
  ],
  ["2026-12-11", 32, "INS-01", "Solar Collector Outlet Air Temp", 68.4, "°C"],
  ["2026-12-11", 32, "INS-01", "Biomass Heat Exchanger Outlet Temp", 142, "°C"],
  ["2026-12-11", 31.8, "INS-02", "Flash Dryer Duct Air Velocity", 16.5, "m/s"],
  [
    "2026-12-12",
    28.5,
    "INS-03",
    "Cassava Cake Inlet Moisture (WB)",
    44.2,
    "% WB",
  ],
  [
    "2026-12-12",
    28.5,
    "INS-03",
    "Flash-Dried HQCF Outlet Moisture",
    11.4,
    "% WB",
  ],
  ["2026-12-13", 25, "INS-04", "Palm Kernel Shell Dry HHV", 19.8, "MJ/kg"],
] as const

const parameters = [
  ["Solar Irradiance (GHI Range)", "MEA-01, MEA-02", 450, 1000],
  ["Thermal Air Temp (Solar + Biomass)", "MEA-03, MEA-04", 60, 150],
  ["Flash Dryer Duct Air Velocity", "MEA-05", 12, 22],
  ["Cassava Cake vs. Dried Moisture", "MEA-06, MEA-07", 10, 48],
  ["Palm Kernel Shell Dry HHV", "MEA-08", 17.5, 22],
] as const

export const sampleReadings: JsonObject = {
  readings: readings.map(
    ([date, ambient, instrument, parameter, value, unit]) => ({
      date,
      ambient,
      instrument,
      parameter,
      value,
      unit,
      status: "Measured — Pass",
    })
  ),
}

export const sampleParameters: JsonObject = {
  parameters: parameters.map(([parameter, picked, min, max]) => ({
    parameter,
    readings: picked,
    min,
    max,
  })),
}
