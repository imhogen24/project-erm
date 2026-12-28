import { thesisSample } from "./rdp-399"
import { flourLine } from "./rdp-414"
import { sizedLine } from "./rdp-426"
import { layoutSample } from "./rdp-397"
import { fieldStudy } from "./rdp-419"
import type { Sample } from "./sample"

// Every file in this folder, one line each. How to add one is in
// docs/ACADEMY_STUDIOS/_.md, "Add a sample project".
export const samples: Sample[] = [
  thesisSample, // RDP-399
  flourLine, // RDP-414
  sizedLine, // RDP-426
  fieldStudy, // RDP-419
  layoutSample, // RDP-397
]
