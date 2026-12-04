import type { RequestHandler } from "express";
import { AppError } from "../../utils/app.error.js";
import { createReturn as processReturn } from "./returns.service.js";
import {
  listReturns as getReturns,
  getReturnById as findReturn,
} from "./returns.service.js";
import {
  listReturnsQuerySchema,
  returnIdParamsSchema,
} from "./returns.schema.js";
import type { CreateReturnInput } from "./returns.schema.js";

export const listReturns: RequestHandler = async (req, res) => {
  const query = listReturnsQuerySchema.safeParse(req.query);
  if (!query.success) {
    throw new AppError(
      query.error.issues[0]?.message ?? "Invalid query",
      400,
      "VALIDATION_ERROR",
    );
  }
  const result = await getReturns(query.data);
  res.status(200).json({
    success: true,
    message: "Returns retrieved successfully",
    data: result.returns,
    pagination: result.pagination,
  });
};

export const getReturnById: RequestHandler = async (req, res) => {
  const params = returnIdParamsSchema.safeParse(req.params);
  if (!params.success)
    throw new AppError("Invalid return ID", 400, "VALIDATION_ERROR");
  const data = await findReturn(params.data.id);
  res
    .status(200)
    .json({ success: true, message: "Return retrieved successfully", data });
};

export const createReturn: RequestHandler = async (req, res) => {
  if (!req.user)
    throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
  const input: CreateReturnInput = req.body;
  const result = await processReturn(input, req.user);
  res.status(result.replayed ? 200 : 201).json({
    success: true,
    message: result.replayed
      ? "Return already completed"
      : "Return completed successfully",
    data: result.data,
  });
};
