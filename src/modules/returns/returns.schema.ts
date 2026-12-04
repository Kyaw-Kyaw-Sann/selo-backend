import { z } from "zod";
import { saleIdParamsSchema } from "../sales/sales.schema.js";

const id = saleIdParamsSchema.shape.id;
export const createReturnSchema = z
  .strictObject({
    idempotencyKey: z.string().trim().min(1).max(150),
    saleId: id,
    reason: z.string().trim().min(1, "Return reason is required").max(255),
    expectedRefundAmount: z
      .string()
      .regex(
        /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/,
        "Invalid expected refund amount",
      ),
    qrRefundConfirmed: z.boolean().default(false),
    refundReferenceNo: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .default(null),
    approveInsufficientPoints: z.boolean().default(false),
    items: z
      .array(
        z.strictObject({
          saleItemId: id,
          quantity: z.number().int().min(1).max(2147483647),
          restock: z.boolean(),
          reason: z.string().trim().min(1).max(255).nullable().default(null),
        }),
      )
      .min(1, "Select at least one item to return")
      .max(100),
  })
  .refine(
    (input) =>
      new Set(input.items.map((item) => item.saleItemId)).size ===
      input.items.length,
    {
      message: "Duplicate sale items are not allowed",
      path: ["items"],
    },
  );

export type CreateReturnInput = z.infer<typeof createReturnSchema>;

export const listReturnsQuerySchema = z
  .object({
    search: z.string().trim().max(50).default(""),
    refundMethod: z.enum(["ALL", "CASH", "QR", "NONE"]).default("ALL"),
    processedBy: z
      .string()
      .regex(/^[1-9]\d*$/, "Invalid staff ID")
      .max(19, "Invalid staff ID")
      .refine(
        (value) => value.length < 19 || value <= "9223372036854775807",
        "Invalid staff ID",
      )
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: "From date must not be after to date",
    path: ["to"],
  });

export type ListReturnsQuery = z.infer<typeof listReturnsQuerySchema>;

export const returnIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, "Invalid return ID")
    .max(19, "Invalid return ID")
    .refine(
      (value) => value.length < 19 || value <= "9223372036854775807",
      "Invalid return ID",
    ),
});
