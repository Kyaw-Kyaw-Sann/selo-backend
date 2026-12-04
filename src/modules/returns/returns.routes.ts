import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { createReturnSchema } from "./returns.schema.js";
import {
  createReturn,
  getReturnById,
  listReturns,
} from "./returns.controller.js";

const router = Router();
router.use(requireAuth);
router.get("/", listReturns);
router.get("/:id", getReturnById);
router.post("/", validateBody(createReturnSchema), createReturn);

export default router;
