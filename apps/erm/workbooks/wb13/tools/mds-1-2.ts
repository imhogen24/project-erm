import { MDS_1_2 } from "@/lib/asset-marketing-brief"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const strategy = "1.0 Campaign strategy"

const cta = "3.0 Call to action (CTA) enforcement"

// MDS.1.2, Asset Marketing Brief (Workbook 13, both tiers): opens when
// MDS.1.1 locks. The Marketing Hub sets the campaign strategy, feature
// benefits, CTA, and instructions. Submit locks it.
export const assetMarketingBrief = defineTool({
  id: MDS_1_2,
  name: "Asset Marketing Brief",
  workbook: "wb13",
  tier: "both",
  locksOnSubmit: true,
  announcesOnLock: {
    notifies: ["PM"],
    message: "MDS.1.2 Asset Marketing Brief is locked.",
  },
  fields: [
    {
      key: "campaignTheme",
      label: "Campaign Theme",
      type: "text",
      required: true,
      section: strategy,
    },
    {
      key: "keyMessage",
      label: "Key Message",
      type: "longText",
      required: true,
      section: strategy,
    },
    {
      key: "features",
      label: "2.0 Technical content for copywriting",
      type: "table",
      required: true,
      fixedRows: [{}, {}, {}],
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "feature",
          label: "Technical Feature",
          type: "text",
          placeholders: ["Dual-Shaft Torque", "", ""],
        },
        {
          key: "benefit",
          label: 'Client-Facing Benefit (The "Why")',
          type: "text",
          placeholders: ["Shreds paper and plastics without jamming.", "", ""],
        },
        {
          key: "sourceRef",
          label: "Source Document Ref",
          type: "text",
          placeholders: ["D9.4", "", ""],
        },
      ],
    },
    {
      key: "mandatoryLink",
      label: "Mandatory Link",
      type: "text",
      required: true,
      section: cta,
    },
    {
      key: "buttonText",
      label: "Button Text",
      type: "text",
      required: true,
      section: cta,
    },
    {
      key: "instructions",
      label: "4.0 Hub instructions",
      type: "table",
      fixedRows: [{}, {}, {}],
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        {
          key: "instruction",
          label: "Instruction",
          type: "text",
          placeholders: [
            "Use 'Industrial' color palette.",
            "Tag TCC-CIMET and KNUST in the post.",
            "",
          ],
        },
      ],
    },
  ],
})
