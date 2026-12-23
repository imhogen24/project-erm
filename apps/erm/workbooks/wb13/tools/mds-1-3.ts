import {
  MDS_1_3,
  NO,
  YES,
  assetTypes,
  yesNo,
} from "@/lib/visual-content-manifest"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const images = "1.0 Curated image assets"

const videos = "2.0 Video & motion assets"

const compliance = "3.0 Brand compliance check"

const approval = "4.0 Authorization"

// MDS.1.3, Visual Content Manifest (Workbook 13, both tiers): opens when
// MDS.1.2 locks. The Marketing Hub uploads the chosen images and videos,
// confirms watermark/safety, and submits. The Lead Engineer signs as R&D
// Lead to clear assets for public use, which locks the manifest.
export const visualContentManifest = defineTool({
  id: MDS_1_3,
  name: "Visual Content Manifest",
  workbook: "wb13",
  tier: "both",
  signInTurn: {
    order: ["rdLeadSignature"],
    approves: "rdLeadSignature",
  },
  submitWhen: [
    {
      field: "watermarkApplied",
      is: YES,
      message: "IMHOGEN watermark must be applied before submitting",
    },
    {
      field: "safetyViolations",
      is: NO,
      message: "Visible safety violations must be marked No before submitting",
    },
    {
      field: "assetsCleared",
      is: YES,
      message:
        "Assets must be cleared for public distribution before submitting",
    },
  ],
  announcesOnSubmit: {
    notifies: ["LE"],
    message:
      "MDS.1.3 Visual Content Manifest is ready for your R&D Lead approval.",
  },
  announcesOnLock: {
    notifies: ["MKT", "PM"],
    message:
      "MDS.1.3 Visual Content Manifest is locked. Assets are cleared for public use.",
  },
  fields: [
    {
      key: "imageAssets",
      label: "1.0 Curated image assets",
      type: "table",
      required: true,
      fixedRows: [{}, {}, {}],
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "1" },
        {
          key: "assetName",
          label: "Asset Name",
          type: "text",
          placeholders: ["Shredder_Hero_Render", "", ""],
        },
        {
          key: "assetType",
          label: "Type",
          type: "select",
          options: [...assetTypes],
        },
        {
          key: "fileLink",
          label: "File Link / Path",
          type: "fileLink",
          picture: true,
          accept: "image/png,image/jpeg,image/webp",
        },
        {
          key: "description",
          label: "Description / View Description",
          type: "text",
          placeholders: [
            "Isometric view showing industrial hopper setup.",
            "",
            "",
          ],
        },
      ],
      section: images,
    },
    {
      key: "videoAssets",
      label: "2.0 Video & motion assets",
      type: "table",
      fixedRows: [{}, {}],
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "assetName",
          label: "Asset Name",
          type: "text",
          placeholders: ["Throughput_Test_Video", ""],
        },
        {
          key: "duration",
          label: "Duration (seconds)",
          type: "number",
          positive: true,
          placeholders: ["15", ""],
        },
        {
          key: "fileLink",
          label: "File Link / Path",
          type: "fileLink",
          accept: "video/mp4,video/quicktime",
        },
        {
          key: "purpose",
          label: "Marketing Purpose",
          type: "text",
          placeholders: ["Demonstrating industrial safety compliance.", ""],
        },
      ],
      section: videos,
    },
    {
      key: "watermarkApplied",
      label: "Has the IMHOGEN Watermark been applied?",
      type: "select",
      required: true,
      options: [...yesNo],
      section: compliance,
    },
    {
      key: "safetyViolations",
      label: "Are there any visible safety violations in the photos?",
      type: "select",
      required: true,
      options: [...yesNo],
      section: compliance,
    },
    {
      key: "assetsCleared",
      label: "Assets cleared for public distribution.",
      type: "select",
      required: true,
      options: [...yesNo],
      section: approval,
    },
    {
      key: "rdLeadSignature",
      label: "R&D Lead Signature",
      type: "signature",
      signedBy: ["LE"],
      section: approval,
    },
    {
      key: "rdLeadSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the R&D Lead signs",
      section: approval,
    },
  ],
})
