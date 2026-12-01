import { z } from "zod";

export const rowFields = {
  upc: z.string().max(150).optional().describe("UPC/GTIN as text; preserve leading zeros."),
  mpn: z.string().max(150).optional(),
  sku: z.string().max(150).optional(),
  title: z.string().max(500).optional(),
  cost: z.union([z.string().max(60), z.number().finite()]).optional(),
  quantity: z.union([z.string().max(60), z.number().finite()]).optional(),
};
// Numeric values may be invalid inventory data (negative, fractional, etc.).
// Pass them through for the quality report, rather than silently repairing them.
export const rowSchema = z.object(rowFields).strict();
export type InventoryRow = z.infer<typeof rowSchema>;
export const feedFields = {
  rows: z.array(rowSchema).min(1).max(100).describe("1–100 submitted rows, not a filename, URL, or private catalog query."),
};
