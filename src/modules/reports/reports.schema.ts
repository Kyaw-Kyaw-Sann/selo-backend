
import z from "zod";

export const inventoryReportQuerySchema = z.object({
  search: z.string().trim().max(200).default(""),
  productStatus: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ACTIVE"),
  stockStatus: z.enum(["ALL", "IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});
export type InventoryReportQuery = z.infer<typeof inventoryReportQuerySchema>;

const reportDateSchema = z.iso.date().refine(
  (value) => value >= "1000-01-01",
  "Report date must be on or after 1000-01-01",
);

export const salesReportQuerySchema = z.object({
        from: reportDateSchema,
        to: reportDateSchema
    }).refine(
  (query) => query.from <= query.to,
  {
    message: "From date must not be after to date",
    path: ["to"],
  },
);

export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>

export const productReportQuerySchema = z.object({
  from: reportDateSchema,
  to: reportDateSchema,
  search: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
}).refine((query) => query.from <= query.to, {
  message: "From date must not be after to date",
  path: ["to"],
});

export type ProductReportQuery = z.infer<typeof productReportQuerySchema>;
