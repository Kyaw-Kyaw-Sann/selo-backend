import type { RequestHandler } from "express";
import { AppError } from "../../utils/app.error.js";
import {
  customerIdParamsSchema,
  listCustomersQuerySchema,
  listLoyaltyTransactionsQuerySchema,
  type CreateCustomerInput,
  type UpdateCustomerInput,
} from "./customers.schema.js";
import * as customersService from "./customers.service.js";

export const listCustomers: RequestHandler = async (req, res) => {
  const result = listCustomersQuerySchema.safeParse(req.query);
  if (!result.success) {
    throw new AppError(
      result.error.issues[0]?.message ?? "Invalid query",
      400,
      "VALIDATION_ERROR",
    );
  }

  const data = await customersService.listCustomers(result.data);
  res.status(200).json({
    success: true,
    message: "Customers retrieved successfully",
    data: data.customers,
    pagination: data.pagination,
  });
};

export const getCustomerById: RequestHandler = async (req, res) => {
  const result = customerIdParamsSchema.safeParse(req.params);
  if (!result.success) {
    throw new AppError("Invalid customer ID", 400, "VALIDATION_ERROR");
  }

  const customer = await customersService.getCustomerById(result.data.id);
  res.status(200).json({
    success: true,
    message: "Customer retrieved successfully",
    data: customer,
  });
};

export const createCustomer: RequestHandler = async (req, res) => {
  const input: CreateCustomerInput = req.body;
  const customer = await customersService.createCustomer(input);
  res.status(201).json({
    success: true,
    message: "Customer created successfully",
    data: customer,
  });
};

export const updateCustomer: RequestHandler = async (req, res) => {
  const result = customerIdParamsSchema.safeParse(req.params);
  if (!result.success) {
    throw new AppError("Invalid customer ID", 400, "VALIDATION_ERROR");
  }
  const input: UpdateCustomerInput = req.body;
  const customer = await customersService.updateCustomer(result.data.id, input);
  res.status(200).json({
    success: true,
    message: "Customer updated successfully",
    data: customer,
  });
};

export const updateCustomerStatus: RequestHandler = async (req, res) => {
  const result = customerIdParamsSchema.safeParse(req.params);
  if (!result.success) {
    throw new AppError("Invalid customer ID", 400, "VALIDATION_ERROR");
  }
  const customer = await customersService.updateCustomerStatus(
    result.data.id,
    req.body.isActive,
  );
  res.status(200).json({
    success: true,
    message: "Customer status updated successfully",
    data: customer,
  });
};

export const getCustomerLoyalty: RequestHandler = async (req, res) => {
  const params = customerIdParamsSchema.safeParse(req.params);
  if (!params.success) {
    throw new AppError("Invalid customer ID", 400, "VALIDATION_ERROR");
  }
  const data = await customersService.getCustomerLoyalty(params.data.id);
  res
    .status(200)
    .json({
      success: true,
      message: "Customer loyalty retrieved successfully",
      data,
    });
};

export const listLoyaltyTransactions: RequestHandler = async (req, res) => {
  const params = customerIdParamsSchema.safeParse(req.params);
  if (!params.success) {
    throw new AppError("Invalid customer ID", 400, "VALIDATION_ERROR");
  }
  const query = listLoyaltyTransactionsQuerySchema.safeParse(req.query);
  if (!query.success) {
    throw new AppError(
      query.error.issues[0]?.message ?? "Invalid query",
      400,
      "VALIDATION_ERROR",
    );
  }
  const result = await customersService.listLoyaltyTransactions(
    params.data.id,
    query.data,
  );
  res.status(200).json({
    success: true,
    message: "Loyalty transactions retrieved successfully",
    data: result.transactions,
    pagination: result.pagination,
  });
};
