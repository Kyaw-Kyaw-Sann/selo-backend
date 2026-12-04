import type { RequestHandler } from "express";
import { AppError } from "../../utils/app.error.js";
import * as service from "./dashboard.service.js";

export const getOverview: RequestHandler = async (req, res) => {
  if (!req.user) throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
  const data = await service.getOverview(req.user);
  res.status(200).json({ success: true, message: "Dashboard overview retrieved successfully", data });
};
