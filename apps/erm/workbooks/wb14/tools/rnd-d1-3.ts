import {
  ASSET_MANIFEST,
  VERIFIED,
  assetTypes,
  bipStates,
  fileFormats,
  renderFiles,
} from "@/server/rendering/asset-manifest"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const prefix = "1.0 Global file reference prefix"

// RND.D1.3, Rendering Asset Manifest & Configurator, Workbook 14 Tier 1,
// its last tool. It opens once RND.D1.2 locks. The Assigned Engineer
// catalogues every final render: the table starts on one row per RND.D1.1
// component, with its name and RND.D1.1's resolution, and the short code
// starts as D6.5.1's Project Code (server/rendering/asset-manifest.ts).
// Those rows stay, with their names; the AE adds others, such as a second
// view of a component. Each row's Asset ID and Naming Validation Status
// are worked out. The AE submits once every render's BIP source file is
// verified, and the Lead Engineer, as RD&BI Lead, approves it, which locks
// it, or sends it back.
export const rndD13 = defineTool({
  id: ASSET_MANIFEST,
  name: "Rendering Asset Manifest & Configurator",
  workbook: "wb14",
  tier: 1,
  submitWhen: [
    {
      field: "assets",
      column: "bipIntegrity",
      is: VERIFIED,
      namesRows: true,
      message: "BIP Source Integrity must be Verified in every row",
    },
  ],
  announcesOnLock: {
    notifies: ["PM", "MKT"],
    message:
      "RND.D1.3 Rendering Asset Manifest is approved. The project's renders are catalogued.",
  },
  fields: [
    {
      key: "projectShortCode",
      label: "Project Short Code",
      type: "text",
      required: true,
      placeholder: "Such as MSL",
      section: prefix,
    },
    {
      key: "variantCode",
      label: "Variant Code",
      type: "text",
      required: true,
      placeholder: "Such as ST",
      section: prefix,
    },
    {
      key: "subsystemClass",
      label: "Subsystem Classification",
      type: "text",
      required: true,
      placeholder: "Such as 200",
      section: prefix,
    },
    {
      key: "assets",
      label: "Production asset suite catalog",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      keptRows: { locked: ["componentName"] },
      rowName: { column: "assetId", fallback: "Asset" },
      section: "2.0 Production asset suite catalog",
      columns: [
        {
          key: "assetId",
          label: "Asset ID",
          type: "text",
          systemFilled: true,
          computed: {
            joined: [
              { text: "RND-" },
              { field: "projectShortCode" },
              { text: "-" },
              { rowNumber: 2 },
            ],
          },
        },
        {
          key: "componentName",
          label: "Component / Assembly Name",
          type: "text",
          required: true,
        },
        {
          key: "assetType",
          label: "Asset Type",
          type: "select",
          required: true,
          options: assetTypes,
        },
        {
          key: "cameraProfile",
          label: "View/Camera Profile",
          type: "text",
          required: true,
          placeholders: ["Perspective 45° Front"],
        },
        {
          key: "resolution",
          label: "Resolution",
          type: "text",
          required: true,
          placeholders: ["3840x2160"],
        },
        {
          key: "fileFormat",
          label: "File Format",
          type: "select",
          required: true,
          options: fileFormats,
        },
        {
          key: "renderFile",
          label: "Cloud Storage Path Location",
          type: "fileLink",
          required: true,
          accept: renderFiles,
          large: true,
          pdfThumbnails: true,
        },
        {
          key: "bipIntegrity",
          label: "BIP Source Integrity",
          type: "select",
          required: true,
          options: bipStates,
          tones: { Verified: "good", "Not Verified": "bad" },
        },
        {
          key: "namingStatus",
          label: "Naming Validation Status",
          type: "text",
          systemFilled: true,
          computed: {
            filledOf: ["projectShortCode", "variantCode", "subsystemClass"],
            says: "Valid",
            otherwise: "Missing prefix",
          },
        },
      ],
    },
  ],
})
