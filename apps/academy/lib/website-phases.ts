import { DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"

// What the landing page says of each phase of the sample's route, by its number: what a
// student has in hand once it is approved, as the app's own screens of that phase hold it,
// and what its picture shows. It speaks of any student and never of the sample's team,
// whose third phase has not opened.
const said: ReadonlyMap<number, { has: string; shows: string }> = new Map([
  [
    1,
    {
      has: "You have a design brief, and a specification with a number for every requirement.",
      shows:
        "The space the machine may take, drawn in light, with the brief lying in it.",
    },
  ],
  [
    2,
    {
      has: "You have three concepts scored side by side, and one winner.",
      shows: "The chosen machine as a model of plain clay.",
    },
  ],
  [
    3,
    {
      has: "You have every load worked out, and a layout in which nothing clashes.",
      shows:
        "The same machine as glass, with its shafts and drums inside, 1200 mm long and 800 mm wide.",
    },
  ],
  [
    4,
    {
      has: "You know where it bends, and how far it is from breaking.",
      shows:
        "The same machine with its loads as heat, brightest at the bearings.",
    },
  ],
  [
    5,
    {
      has: "You have a full parts list, and drawings that were checked.",
      shows: "The same machine taken apart, every part floating at its place.",
    },
  ],
  [
    6,
    {
      has: "You have a machine that works, tested against your own specification.",
      shows:
        "The finished machine in steel, with cassava in its hopper and mash in the tray.",
    },
  ],
  [
    7,
    {
      has: "You have a thesis, a portfolio and the final approval.",
      shows: "The bound thesis, with the machine on its cover.",
    },
  ],
])

export const sayPhases = () =>
  routes[DEMO_TRACK].phases.map(({ number, name }) => {
    const words = said.get(number)

    if (!words) {
      throw new Error(`The landing page says nothing of P${number}`)
    }

    return { number, name, ...words }
  })
