import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import type { CreateReturnInput, ListReturnsQuery } from "./returns.schema.js";
import pool from "../../config/db.js";

interface ReturnListRow extends RowDataPacket {
  id: string;
  return_no: string;
  sale_id: string;
  sale_no: string;
  processed_by: string;
  processed_by_name: string;
  reason: string;
  total_return_value: string;
  refund_method: "CASH" | "QR" | "NONE";
  refund_amount: string;
  loyalty_restore_points: number;
  earned_points_reversed: number;
  unrecovered_points: number;
  completed_at: Date;
}

export async function listReturns(query: ListReturnsQuery) {
  const conditions: string[] = [];
  const values: string[] = [];
  if (query.search) {
    conditions.push("(r.return_no LIKE ? OR s.sale_no LIKE ?)");
    values.push("%" + query.search + "%", "%" + query.search + "%");
  }
  if (query.refundMethod !== "ALL") {
    conditions.push("r.refund_method = ?");
    values.push(query.refundMethod);
  }
  if (query.processedBy !== undefined) {
    conditions.push("r.processed_by = ?");
    values.push(query.processedBy);
  }
  if (query.from !== undefined) {
    conditions.push("r.completed_at >= ?");
    values.push(query.from + " 00:00:00.000");
  }
  if (query.to !== undefined) {
    conditions.push("r.completed_at <= ?");
    values.push(query.to + " 23:59:59.999");
  }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const [rows] = await pool.query<ReturnListRow[]>(
    `SELECT r.id, r.return_no, r.sale_id, s.sale_no, r.processed_by,
       staff.name AS processed_by_name, r.reason, r.total_return_value,
       r.refund_method, r.refund_amount, r.loyalty_restore_points,
       r.earned_points_reversed, r.unrecovered_points, r.completed_at
     FROM sale_returns r JOIN sales s ON s.id = r.sale_id
     JOIN users staff ON staff.id = r.processed_by
     ${where}
     ORDER BY r.completed_at DESC, r.id DESC LIMIT ? OFFSET ?`,
    [...values, query.limit, (query.page - 1) * query.limit],
  );
  const [counts] = await pool.execute<
    (RowDataPacket & { total: string | number })[]
  >(
    `SELECT COUNT(*) AS total FROM sale_returns r JOIN sales s ON s.id = r.sale_id ${where}`,
    values,
  );
  return { rows, total: Number(counts[0]!.total) };
}

interface ReturnRow extends RowDataPacket {
  id: string;
  return_no: string;
  sale_id: string;
  processed_by: string;
  approved_by: string | null;
  reason: string;
  total_return_value: string;
  refund_method: "CASH" | "QR" | "NONE";
  refund_amount: string;
  loyalty_restore_points: number;
  loyalty_restore_value: string;
  earned_points_reversed: number;
  unrecovered_points: number;
  refund_reference_no: string | null;
  completed_at: Date;
}

export async function getByKey(db: PoolConnection, key: string) {
  const [rows] = await db.execute<ReturnRow[]>(
    "SELECT * FROM sale_returns WHERE idempotency_key = ?",
    [key],
  );
  return rows[0] ?? null;
}

interface ReturnItemRow extends RowDataPacket {
  id: string;
  sale_item_id: string;
  quantity: number;
  base_quantity: number;
  unit_price_snapshot: string;
  return_value: string;
  restock: number;
  reason: string | null;
}

interface ReturnDetailRow extends ReturnRow {
  sale_no: string;
  processed_by_name: string;
  approved_by_name: string | null;
  created_at: Date;
}

export async function getReturnById(id: string) {
  const [rows] = await pool.execute<ReturnDetailRow[]>(
    `SELECT r.id, r.return_no, r.sale_id, s.sale_no, r.processed_by,
       staff.name AS processed_by_name, r.approved_by, approver.name AS approved_by_name,
       r.reason, r.total_return_value, r.refund_method, r.refund_amount,
       r.loyalty_restore_points, r.loyalty_restore_value, r.earned_points_reversed,
       r.unrecovered_points, r.refund_reference_no, r.completed_at, r.created_at
     FROM sale_returns r
     JOIN sales s ON s.id = r.sale_id
     JOIN users staff ON staff.id = r.processed_by
     LEFT JOIN users approver ON approver.id = r.approved_by
     WHERE r.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

interface ReturnDetailItemRow extends ReturnItemRow {
  product_id: string;
  product_unit_id: string;
  product_name_snapshot: string;
  unit_name_snapshot: string;
  conversion_factor: number;
}

export async function getReturnDetailItems(id: string) {
  // Historical names and conversions come from the original sale, not today's catalog.
  const [rows] = await pool.execute<ReturnDetailItemRow[]>(
    `SELECT ri.id, ri.sale_item_id, ri.quantity, ri.base_quantity,
       ri.unit_price_snapshot, ri.return_value, ri.restock, ri.reason,
       si.product_id, si.product_unit_id, si.product_name_snapshot,
       si.unit_name_snapshot, si.conversion_factor
     FROM sale_return_items ri JOIN sale_items si ON si.id = ri.sale_item_id
     WHERE ri.sale_return_id = ? ORDER BY ri.id`,
    [id],
  );
  return rows;
}

export async function getItems(db: PoolConnection, returnId: string) {
  const [rows] = await db.execute<ReturnItemRow[]>(
    "SELECT * FROM sale_return_items WHERE sale_return_id = ? ORDER BY id",
    [returnId],
  );
  return rows;
}

interface OriginalSaleRow extends RowDataPacket {
  id: string;
  customer_id: string | null;
  subtotal: string;
  total_payable: string;
  loyalty_redeemed_points: number;
  loyalty_redeemed_value: string;
  loyalty_earned_points: number;
}
export async function lockSale(db: PoolConnection, id: string) {
  const [rows] = await db.execute<OriginalSaleRow[]>(
    "SELECT id, customer_id, subtotal, total_payable, loyalty_redeemed_points, loyalty_redeemed_value, loyalty_earned_points FROM sales WHERE id = ? FOR UPDATE",
    [id],
  );
  return rows[0] ?? null;
}

interface OriginalItemRow extends RowDataPacket {
  id: string;
  product_id: string;
  quantity: number;
  conversion_factor: number;
  unit_price: string;
}
export async function getOriginalItems(db: PoolConnection, saleId: string) {
  const [rows] = await db.execute<OriginalItemRow[]>(
    "SELECT id, product_id, quantity, conversion_factor, unit_price FROM sale_items WHERE sale_id = ? ORDER BY id",
    [saleId],
  );
  return rows;
}

export async function getPayment(db: PoolConnection, saleId: string) {
  const [rows] = await db.execute<
    (RowDataPacket & { method: "CASH" | "QR"; amount: string })[]
  >("SELECT method, amount FROM sale_payments WHERE sale_id = ?", [saleId]);
  return rows[0] ?? null;
}

export async function getPreviousReturns(db: PoolConnection, saleId: string) {
  const [headers] = await db.execute<
    (RowDataPacket & {
      returned_value: string;
      restored_points: string;
      refunded_amount: string;
      reversed_points: string;
    })[]
  >(
    `SELECT COALESCE(SUM(total_return_value), 0) AS returned_value,
       COALESCE(SUM(loyalty_restore_points), 0) AS restored_points,
       COALESCE(SUM(refund_amount), 0) AS refunded_amount,
       COALESCE(SUM(earned_points_reversed + unrecovered_points), 0) AS reversed_points
     FROM sale_returns WHERE sale_id = ?`,
    [saleId],
  );
  const [items] = await db.execute<
    (RowDataPacket & { sale_item_id: string; quantity: string })[]
  >(
    `SELECT sri.sale_item_id, SUM(sri.quantity) AS quantity FROM sale_return_items sri
     JOIN sale_returns sr ON sr.id = sri.sale_return_id WHERE sr.sale_id = ? GROUP BY sri.sale_item_id`,
    [saleId],
  );
  return { totals: headers[0]!, items };
}

async function lastId(db: PoolConnection) {
  const [rows] = await db.execute<(RowDataPacket & { id: string })[]>(
    "SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id",
  );
  return rows[0]!.id;
}

export async function reserveReturn(
  db: PoolConnection,
  input: CreateReturnInput,
  actorId: string,
  returnNo: string,
) {
  await db.execute(
    `INSERT INTO sale_returns (return_no, sale_id, processed_by, reason, total_return_value,
       refund_method, refund_amount, refund_reference_no, idempotency_key, completed_at, created_at)
     VALUES (?, ?, ?, ?, 0, 'NONE', 0, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      returnNo,
      input.saleId,
      actorId,
      input.reason,
      input.refundReferenceNo,
      input.idempotencyKey,
    ],
  );
  return lastId(db);
}

export async function insertItem(
  db: PoolConnection,
  returnId: string,
  item: CreateReturnInput["items"][number],
  baseQuantity: number,
  unitPrice: string,
  value: string,
) {
  await db.execute(
    `INSERT INTO sale_return_items (sale_return_id, sale_item_id, quantity, base_quantity,
       unit_price_snapshot, return_value, restock, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      returnId,
      item.saleItemId,
      item.quantity,
      baseQuantity,
      unitPrice,
      value,
      item.restock,
      item.reason,
    ],
  );
  return lastId(db);
}

export async function restock(
  db: PoolConnection,
  input: {
    productId: string;
    returnItemId: string;
    before: number;
    after: number;
    actorId: string;
    reason: string;
  },
) {
  await db.execute(
    "UPDATE products SET stock_quantity = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [input.after, input.productId],
  );
  await db.execute(
    `INSERT INTO inventory_movements (product_id, movement_type, quantity_change, quantity_before,
       quantity_after, reference_type, reference_id, reason, performed_by, operation_key, created_at)
     VALUES (?, 'RETURN', ?, ?, ?, 'SALE_RETURN_ITEM', ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      input.productId,
      input.after - input.before,
      input.before,
      input.after,
      input.returnItemId,
      input.reason,
      input.actorId,
      "return:" + input.returnItemId,
    ],
  );
}

export async function recordPoints(
  db: PoolConnection,
  entry: {
    customerId: string;
    saleId: string;
    returnId: string;
    actorId: string;
    type: "RESTORE" | "REVERSE";
    change: number;
    balance: number;
  },
) {
  await db.execute(
    "UPDATE customers SET points_balance = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [entry.balance, entry.customerId],
  );
  const [original] = await db.execute<(RowDataPacket & { id: string })[]>(
    "SELECT id FROM loyalty_transactions WHERE sale_id = ? AND type = ? ORDER BY id LIMIT 1",
    [entry.saleId, entry.type === "RESTORE" ? "REDEEM" : "EARN"],
  );
  await db.execute(
    `INSERT INTO loyalty_transactions (customer_id, type, points_change, balance_after, sale_id,
       sale_return_id, reference_transaction_id, performed_by, operation_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      entry.customerId,
      entry.type,
      entry.change,
      entry.balance,
      entry.saleId,
      entry.returnId,
      original[0]?.id ?? null,
      entry.actorId,
      "return:" + entry.returnId + ":" + entry.type.toLowerCase(),
    ],
  );
}

export async function finalizeReturn(
  db: PoolConnection,
  id: string,
  totals: {
    value: string;
    method: "CASH" | "QR" | "NONE";
    refund: string;
    restoredPoints: number;
    restoredValue: string;
    reversedPoints: number;
    unrecoveredPoints: number;
    approvedBy: string | null;
  },
) {
  await db.execute(
    `UPDATE sale_returns SET total_return_value = ?, refund_method = ?, refund_amount = ?,
       loyalty_restore_points = ?, loyalty_restore_value = ?, earned_points_reversed = ?,
       unrecovered_points = ?, approved_by = ?, completed_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [
      totals.value,
      totals.method,
      totals.refund,
      totals.restoredPoints,
      totals.restoredValue,
      totals.reversedPoints,
      totals.unrecoveredPoints,
      totals.approvedBy,
      id,
    ],
  );
}
