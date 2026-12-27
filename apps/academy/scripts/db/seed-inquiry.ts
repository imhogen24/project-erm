import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04A, P1.3 and P1.4: the filled rows of its tables, and an aim,
// which the sheet has no cell for. The app gives the IDs as it saves them.

const objectives = [
  [
    "PRB-01",
    "Characterize thin-layer & pneumatic drying kinetics of TME-419 cassava mash (110–150°C).",
    "Fit Page/Midilli kinetic model with R² >= 0.97.",
    "Lab Drying Curve Regression",
    "R² >= 0.97",
  ],
  [
    "PRB-02",
    "Quantify thermal energy fraction achievable from solar air pre-heating (30 -> 65°C) + PKS.",
    "Demonstrate >= 30% fossil/biomass fuel reduction.",
    "Psychrometric & Energy Balance",
    ">= 30% savings",
  ],
  [
    "PRB-03",
    "Determine safe inlet air temperature & residence time avoiding starch gelatinization.",
    "Maintain < 5% gelatinized starch & whiteness >= 90.",
    "Lab Colorimeter & Viscosity",
    "< 5% gelat.",
  ],
  [
    "PRB-04",
    "Establish empirical correlation between exhaust air T/RH and final flour moisture (%).",
    "Predict cake moisture within ±0.8% WB error.",
    "Multiple Linear Regression",
    "±0.8% WB",
  ],
] as const

const questions = [
  [
    "OBJ-01",
    "How does air velocity (12–22 m/s) affect effective moisture diffusivity & drying time?",
    "Increasing velocity from 12 to 18 m/s cuts drying time by >=25%.",
    "Air vel",
    "MC(t)",
    "P6",
  ],
  [
    "OBJ-02",
    "What share of sensible pre-heating load can a 12 m² solar collector supply under Kumasi irradiance?",
    "Solar pre-heating supplies 30–40% of daytime sensible load.",
    "Irradiance",
    "ΔT_air",
    "P2",
  ],
  [
    "OBJ-03",
    "At what inlet air temperature does 45% WB cassava mash exceed 5% starch gelatinization?",
    "Inlet T <= 140°C at < 10 s residence keeps gelat. < 5%.",
    "T_in, t_res",
    "Gel%",
    "P3, P6",
  ],
  [
    "OBJ-04",
    "Can cyclone exhaust RH and temperature predict exit flour moisture within ±0.8% WB?",
    "Exhaust T/RH regression predicts exit MC with RMSE <= 0.8%.",
    "T_out, RH_out",
    "MC",
    "P6",
  ],
  [
    "OBJ-02",
    "Is the hybrid solar-PKS system economically viable vs. standalone diesel at 1,000 kg/hr?",
    "Hybrid payback < 18 months with >= 35% operating cost cut.",
    "Fuel mix",
    "NPV/Payback",
    "P5",
  ],
] as const

const clarifications = [
  [
    "2026-12-12",
    "STK-02",
    "Confirm wet cassava cake feed moisture range during peak rainy harvest.",
    "Locked 42–48% WB range in BND-01 and PRB-01.",
    "P1.1, P1.2",
    "PL",
  ],
  [
    "2026-12-13",
    "STK-01",
    "Require explicit starch gelatinization threshold in Objectives before P6 lab runs.",
    "Added OBJ-03 (<5% gelat., whiteness >=90) & RQ-03.",
    "P1.3",
    "DE",
  ],
  [
    "2026-12-14",
    "STK-03",
    "Confirm 110–150°C convective drying oven & moisture analyzer availability.",
    "Scheduled Cycle 4–5 lab slots & logged in GAP-01.",
    "P1.1, Calendar",
    "AN",
  ],
] as const

export const sampleInquiry: JsonObject = {
  aim: "Find out whether a dryer heated by sun and palm kernel shells can bring cassava mash to 10% moisture safely, and at a lower cost than diesel.",
  objectives: objectives.map(
    ([problems, statement, criterion, method, metric]) => ({
      problems,
      statement,
      criterion,
      method,
      metric,
      status: "Locked",
    })
  ),
  questions: questions.map(
    ([linked, question, hypothesis, independent, dependent, downstream]) => ({
      objectives: linked,
      question,
      hypothesis,
      independent,
      dependent,
      downstream,
      answerable: "Yes",
      status: "Verified",
    })
  ),
}

export const sampleClarifications: JsonObject = {
  clarifications: clarifications.map(
    ([date, stakeholders, raised, resolution, updatedIn, owner]) => ({
      date,
      stakeholders,
      raised,
      resolution,
      updatedIn,
      owner,
      status: "Closed",
    })
  ),
}
