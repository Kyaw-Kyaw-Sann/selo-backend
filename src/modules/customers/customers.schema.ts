import { z } from "zod";

export const listCustomersQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export const customerIdParamsSchema = z.object({
  id: z.string()
    .regex(/^[1-9]\d*$/, "Invalid customer ID")
    .max(19, "Invalid customer ID")
    .refine(
      (value) => value.length < 19 || value <= "9223372036854775807",
      "Invalid customer ID",
    ),
});

export const createCustomerSchema = z.strictObject({
  name: z.string().trim().min(1, "Customer name is required").max(150),
  phone: z.string().trim().min(1).max(40).nullable().default(null),
  notes: z.string().trim().min(1).max(5000).nullable().default(null),
});

export const updateCustomerSchema = z.strictObject({
  name: createCustomerSchema.shape.name.optional(),
  phone: z.string().trim().min(1).max(40).nullable().optional(),
  notes: z.string().trim().min(1).max(5000).nullable().optional(),
}).refine(
  (input) => Object.keys(input).length > 0,
  "Provide at least one field to update",
);

export const updateCustomerStatusSchema = z.strictObject({
  isActive: z.boolean(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const listLoyaltyTransactionsQuerySchema = z.object({
  type: z.enum(["ALL", "EARN", "REDEEM", "RESTORE", "REVERSE"]).default("ALL"),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
}).refine(
  (query) => !query.from || !query.to || query.from <= query.to,
  { message: "From date must not be after to date", path: ["to"] },
);

export type ListLoyaltyTransactionsQuery = z.infer<typeof listLoyaltyTransactionsQuerySchema>;
