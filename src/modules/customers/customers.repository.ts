import type { RowDataPacket } from "mysql2";
import pool from "../../config/db.js";
import type {
  CreateCustomerInput,
  ListCustomersQuery,
  ListLoyaltyTransactionsQuery,
  UpdateCustomerInput,
} from "./customers.schema.js";

interface CustomerRow extends RowDataPacket {
  id: string;
  member_no: string;
  name: string;
  phone: string | null;
  points_balance: number;
  is_active: 0 | 1;
}

interface CustomerDetailRow extends CustomerRow {
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export async function listCustomers(query: ListCustomersQuery, offset: number) {
  const pattern = `%${query.search}%`;
  const where = "WHERE name LIKE ? OR member_no LIKE ? OR phone LIKE ?";
  const values = [pattern, pattern, pattern];

  const [rows] = await pool.query<CustomerRow[]>(
    `SELECT id, member_no, name, phone, points_balance, is_active
     FROM customers
     ${where}
     ORDER BY id DESC
     LIMIT ? OFFSET ?`,
    [...values, query.limit, offset],
  );

  const [counts] = await pool.execute<
    (RowDataPacket & { total: string | number })[]
  >(`SELECT COUNT(*) AS total FROM customers ${where}`, values);

  return { rows, total: Number(counts[0]!.total) };
}

export async function getCustomerById(
  id: string,
): Promise<CustomerDetailRow | null> {
  const [rows] = await pool.execute<CustomerDetailRow[]>(
    `SELECT id, member_no, name, phone, points_balance, is_active,
            notes, created_at, updated_at
     FROM customers WHERE id = ? LIMIT 1`,
    [id],
  );

  return rows[0] ?? null;
}

export async function createCustomer(
  memberNo: string,
  input: CreateCustomerInput,
) {
  const connection = await pool.getConnection();
  try {
    await connection.execute(
      "INSERT INTO customers (member_no, name, phone, notes, created_at, updated_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))",
      [memberNo, input.name, input.phone, input.notes],
    );
    const [rows] = await connection.execute<(RowDataPacket & { id: string })[]>(
      "SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id",
    );
    return rows[0]!.id;
  } finally {
    connection.release();
  }
}

export async function updateCustomer(id: string, input: UpdateCustomerInput) {
  const fields = ["name", "phone", "notes"] as const;
  const assignments: string[] = [];
  const values: (string | null)[] = [];

  for (const field of fields) {
    if (input[field] !== undefined) {
      assignments.push(field + " = ?");
      values.push(input[field]);
    }
  }

  await pool.execute(
    "UPDATE customers SET " +
      assignments.join(", ") +
      ", updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [...values, id],
  );
}

export async function updateCustomerStatus(id: string, isActive: boolean) {
  await pool.execute(
    "UPDATE customers SET is_active = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [isActive, id],
  );
}

interface LoyaltySummaryRow extends RowDataPacket {
  customer_id: string;
  points_balance: number;
  earned_points: string;
  redeemed_points: string;
  restored_points: string;
  reversed_points: string;
}

export async function getCustomerLoyalty(id: string) {
  // One statement keeps the current balance and ledger totals in the same snapshot.
  const [rows] = await pool.execute<LoyaltySummaryRow[]>(
    `SELECT c.id AS customer_id, c.points_balance,
       CAST(COALESCE(t.earned_points, 0) AS CHAR) AS earned_points,
       CAST(COALESCE(t.redeemed_points, 0) AS CHAR) AS redeemed_points,
       CAST(COALESCE(t.restored_points, 0) AS CHAR) AS restored_points,
       CAST(COALESCE(t.reversed_points, 0) AS CHAR) AS reversed_points
     FROM customers c
     LEFT JOIN (
       SELECT customer_id,
         SUM(CASE WHEN type = 'EARN' THEN points_change ELSE 0 END) AS earned_points,
         SUM(CASE WHEN type = 'REDEEM' THEN -points_change ELSE 0 END) AS redeemed_points,
         SUM(CASE WHEN type = 'RESTORE' THEN points_change ELSE 0 END) AS restored_points,
         SUM(CASE WHEN type = 'REVERSE' THEN -points_change ELSE 0 END) AS reversed_points
       FROM loyalty_transactions WHERE customer_id = ? GROUP BY customer_id
     ) t ON t.customer_id = c.id
     WHERE c.id = ?`,
    [id, id],
  );
  return rows[0] ?? null;
}

interface LoyaltyTransactionRow extends RowDataPacket {
  id: string;
  type: "EARN" | "REDEEM" | "RESTORE" | "REVERSE";
  points_change: number;
  balance_after: number;
  sale_id: string | null;
  sale_no: string | null;
  sale_return_id: string | null;
  return_no: string | null;
  reference_transaction_id: string | null;
  performed_by: string;
  performed_by_name: string;
  created_at: Date;
}

export async function listLoyaltyTransactions(
  id: string,
  query: ListLoyaltyTransactionsQuery,
) {
  const conditions = ["lt.customer_id = ?"];
  const values: string[] = [id];
  if (query.type !== "ALL") {
    conditions.push("lt.type = ?");
    values.push(query.type);
  }
  if (query.from) {
    conditions.push("lt.created_at >= ?");
    values.push(query.from + " 00:00:00.000");
  }
  if (query.to) {
    conditions.push("lt.created_at <= ?");
    values.push(query.to + " 23:59:59.999");
  }
  const where = "WHERE " + conditions.join(" AND ");
  const [rows] = await pool.query<LoyaltyTransactionRow[]>(
    `SELECT lt.id, lt.type, lt.points_change, lt.balance_after,
       lt.sale_id, s.sale_no, lt.sale_return_id, sr.return_no,
       lt.reference_transaction_id, lt.performed_by,
       u.name AS performed_by_name, lt.created_at
     FROM loyalty_transactions lt
     JOIN users u ON u.id = lt.performed_by
     LEFT JOIN sales s ON s.id = lt.sale_id
     LEFT JOIN sale_returns sr ON sr.id = lt.sale_return_id
     ${where}
     ORDER BY lt.created_at DESC, lt.id DESC LIMIT ? OFFSET ?`,
    [...values, query.limit, (query.page - 1) * query.limit],
  );
  const [counts] = await pool.execute<
    (RowDataPacket & { total: string | number })[]
  >(`SELECT COUNT(*) AS total FROM loyalty_transactions lt ${where}`, values);
  return { rows, total: Number(counts[0]!.total) };
}
