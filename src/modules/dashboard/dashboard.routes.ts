import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { getOverview } from "./dashboard.controller.js";

const router = Router();
router.use(requireAuth);
router.get("/overview", getOverview);
export default router;
