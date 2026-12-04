import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { requireOwner } from "../../middlewares/role.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { createCustomerSchema, updateCustomerSchema, updateCustomerStatusSchema } from "./customers.schema.js";
import * as customersController from "./customers.controller.js";

const router = Router();

router.use(requireAuth);
router.get("/", customersController.listCustomers);
router.get("/:id/loyalty", customersController.getCustomerLoyalty);
router.get("/:id/loyalty/transactions", customersController.listLoyaltyTransactions);
router.get("/:id", customersController.getCustomerById);
router.post("/", validateBody(createCustomerSchema), customersController.createCustomer);
router.patch("/:id", validateBody(updateCustomerSchema), customersController.updateCustomer);
router.patch("/:id/status", requireOwner, validateBody(updateCustomerStatusSchema), customersController.updateCustomerStatus);

export default router;
