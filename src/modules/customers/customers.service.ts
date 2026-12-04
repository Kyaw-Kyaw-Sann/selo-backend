import { AppError } from "../../utils/app.error.js";
import { randomUUID } from "node:crypto";
import * as customersRepository from "./customers.repository.js";
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  ListLoyaltyTransactionsQuery,
  UpdateCustomerInput,
} from "./customers.schema.js";

export async function listCustomers(query: ListCustomersQuery) {
  const offset = (query.page - 1) * query.limit;
  const result = await customersRepository.listCustomers(query, offset);

  return {
    customers: result.rows.map((customer) => ({
      id: customer.id,
      memberNo: customer.member_no,
      name: customer.name,
      phone: customer.phone,
      pointsBalance: customer.points_balance,
      isActive: Boolean(customer.is_active),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}

export async function getCustomerById(id: string) {
  const customer = await customersRepository.getCustomerById(id);
  if (!customer) {
    throw new AppError("Customer not found", 404, "CUSTOMER_NOT_FOUND");
  }

  return {
    id: customer.id,
    memberNo: customer.member_no,
    name: customer.name,
    phone: customer.phone,
    pointsBalance: customer.points_balance,
    isActive: Boolean(customer.is_active),
    notes: customer.notes,
    createdAt: customer.created_at,
    updatedAt: customer.updated_at,
  };
}

export async function createCustomer(input: CreateCustomerInput) {
  let id: string;
  try {
    id = await customersRepository.createCustomer("MEM-" + randomUUID(), input);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY" &&
      error.message.includes("uq_customers_phone")
    ) {
      throw new AppError("Phone already exists", 409, "CUSTOMER_PHONE_EXISTS");
    }
    throw error;
  }
  return getCustomerById(id);
}

export async function updateCustomer(id: string, input: UpdateCustomerInput) {
  await getCustomerById(id);
  try {
    await customersRepository.updateCustomer(id, input);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY" &&
      error.message.includes("uq_customers_phone")
    ) {
      throw new AppError("Phone already exists", 409, "CUSTOMER_PHONE_EXISTS");
    }
    throw error;
  }
  return getCustomerById(id);
}

export async function updateCustomerStatus(id: string, isActive: boolean) {
  await customersRepository.updateCustomerStatus(id, isActive);
  return getCustomerById(id);
}

export async function getCustomerLoyalty(id: string) {
  const summary = await customersRepository.getCustomerLoyalty(id);
  if (!summary) {
    throw new AppError("Customer not found", 404, "CUSTOMER_NOT_FOUND");
  }
  return {
    customerId: summary.customer_id,
    pointsBalance: summary.points_balance,
    // Lifetime totals can exceed INT and are returned as exact integer strings.
    totals: {
      earnedPoints: summary.earned_points,
      redeemedPoints: summary.redeemed_points,
      restoredPoints: summary.restored_points,
      reversedPoints: summary.reversed_points,
    },
  };
}

export async function listLoyaltyTransactions(
  id: string,
  query: ListLoyaltyTransactionsQuery,
) {
  await getCustomerById(id);
  const result = await customersRepository.listLoyaltyTransactions(id, query);
  return {
    transactions: result.rows.map((row) => ({
      id: row.id,
      type: row.type,
      pointsChange: row.points_change,
      balanceAfter: row.balance_after,
      saleId: row.sale_id,
      saleNo: row.sale_no,
      saleReturnId: row.sale_return_id,
      returnNo: row.return_no,
      referenceTransactionId: row.reference_transaction_id,
      performedBy: row.performed_by,
      performedByName: row.performed_by_name,
      createdAt: row.created_at,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}
