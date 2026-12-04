import z from "zod";
import { customerIdParamsSchema } from "../customers/customers.schema.js";

export const listSalesQuerySchema = z
  .object({
    search: z.string().trim().max(50).default(""),
    paymentMethod: z.enum(["ALL", "CASH", "QR"]).default("ALL"),
    cashierId: z
      .string()
      .regex(/^[1-9]\d*$/, "Invalid cashier ID")
      .max(19)
      .refine(
        (value) => value.length < 19 || value <= "9223372036854775807",
        "Invalid cashier ID",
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

export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;

const saleProductUnitIdSchema = z
  .string()
  .regex(/^[1-9]\d*$/, "Invalid product unit ID")
  .max(19, "Invalid product unit ID")
  .refine(
    (value) => value.length < 19 || value <= "9223372036854775807",
    "Invalid product unit ID",
  );

export const createSaleSchema = z
  .strictObject({
    idempotencyKey: z
      .string()
      .trim()
      .min(1, "Idempotency key is required")
      .max(150),
    customerId: customerIdParamsSchema.shape.id.nullable().default(null),
    loyaltyRedeemedPoints: z.number().int().min(0).max(2147483647).default(0),
    items: z
      .array(
        z.strictObject({
          productUnitId: saleProductUnitIdSchema,
          quantity: z
            .number()
            .int()
            .min(1, "Quantity must be greater than zero")
            .max(2147483647),
        }),
      )
      .min(1, "At least one sale item is required")
      .max(100),
    payment: z
      .discriminatedUnion("method", [
        z.strictObject({
          method: z.literal("CASH"),
          tenderedAmount: z
            .string()
            .regex(
              /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/,
              "Tendered amount must be a decimal string with at most 2 decimal places",
            ),
        }),
        z.strictObject({
          method: z.literal("QR"),
          manuallyConfirmed: z.literal(
            true,
            "QR payment must be manually confirmed",
          ),
          referenceNo: z
            .string()
            .trim()
            .min(1)
            .max(100)
            .nullable()
            .default(null),
        }),
      ])
      .nullable()
      .default(null),
  })
  .superRefine((input, context) => {
    if (input.loyaltyRedeemedPoints > 0 && input.loyaltyRedeemedPoints < 100) {
      context.addIssue({
        code: "custom",
        path: ["loyaltyRedeemedPoints"],
        message: "Redeem at least 100 points",
      });
    }
    if (input.loyaltyRedeemedPoints > 0 && input.customerId === null) {
      context.addIssue({
        code: "custom",
        path: ["customerId"],
        message: "Select a customer to redeem points",
      });
    }
  });

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export const saleIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, "Invalid sale ID")
    .max(19, "Invalid sale ID")
    .refine(
      (value) => value.length < 19 || value <= "9223372036854775807",
      "Invalid sale ID",
    ),
});
