import type { RequestHandler } from "express";
import { AppError } from "../../utils/app.error.js";
import { inventoryReportQuerySchema } from "./reports.schema.js";

export const getInventoryReport: RequestHandler = async (req, res) => {
  const query = inventoryReportQuerySchema.safeParse(req.query);
  if (!query.success) throw new AppError(query.error.issues[0]?.message ?? "Invalid query", 400, "VALIDATION_ERROR");
  const result = await reportsService.getInventoryReport(query.data);
  res.status(200).json({ success: true, message: "Inventory report retrieved successfully", data: result });
};
import { productReportQuerySchema, salesReportQuerySchema } from "./reports.schema.js";
import * as reportsService from "./reports.service.js";

export const getSalesReport: RequestHandler = async (req, res) => {
  const result = salesReportQuerySchema.safeParse(req.query);

  // if (!result.success) {
  //   throw new AppError(
  //     result.error.issues[0]?.message ?? "Invalid query",
  //     400,
  //     "VALIDATION_ERROR",
  //   );
  // }

  if(!result.success) {
    throw new AppError(
      result.error.issues[0]?.message ?? "Invalid query",
      400,
      "VALIDATION_ERROR"    );
  }

  const report = await reportsService.getSalesReport(result.data);

  res.status(200).json({
    success: true,
    message: "Sales report retrieved successfully",
    data: report,
  });
};

export const getCashierReport: RequestHandler = async (req, res) => {
  const query = salesReportQuerySchema.safeParse(req.query);
  if (!query.success) throw new AppError(query.error.issues[0]?.message ?? "Invalid query", 400, "VALIDATION_ERROR");
  const data = await reportsService.getCashierReport(query.data);
  res.status(200).json({ success: true, message: "Cashier report retrieved successfully", data });
};

export const getPaymentReport: RequestHandler = async (req, res) => {
  const result = salesReportQuerySchema.safeParse(req.query);
  if (!result.success) {
    throw new AppError(result.error.issues[0]?.message ?? "Invalid query", 400, "VALIDATION_ERROR");
  }
  const data = await reportsService.getPaymentReport(result.data);
  res.status(200).json({ success: true, message: "Payment report retrieved successfully", data });
};

export const getProductReport: RequestHandler = async (req, res) => {
  const result = productReportQuerySchema.safeParse(req.query);
  if (!result.success) {
    throw new AppError(result.error.issues[0]?.message ?? "Invalid query", 400, "VALIDATION_ERROR");
  }
  const report = await reportsService.getProductReport(result.data);
  res.status(200).json({
    success: true,
    message: "Product report retrieved successfully",
    data: report.products,
    pagination: report.pagination,
  });
};
