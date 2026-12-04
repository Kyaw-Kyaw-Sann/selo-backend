import { randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import pool from "../../config/db.js";
import { AppError } from "../../utils/app.error.js";
import {
  lockSaleCustomer,
  lockSaleProduct,
} from "../sales/sales.repository.js";
import * as repository from "./returns.repository.js";
import type { CreateReturnInput, ListReturnsQuery } from "./returns.schema.js";

export async function listReturns(query: ListReturnsQuery) {
  const result = await repository.listReturns(query);
  return {
    returns: result.rows.map((row) => ({
      id: row.id,
      returnNo: row.return_no,
      saleId: row.sale_id,
      saleNo: row.sale_no,
      processedBy: row.processed_by,
      processedByName: row.processed_by_name,
      reason: row.reason,
      totalReturnValue: row.total_return_value,
      refundMethod: row.refund_method,
      refundAmount: row.refund_amount,
      loyaltyRestorePoints: row.loyalty_restore_points,
      earnedPointsReversed: row.earned_points_reversed,
      unrecoveredPoints: row.unrecovered_points,
      completedAt: row.completed_at,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}

export async function getReturnById(id: string) {
  const row = await repository.getReturnById(id);
  if (!row) throw new AppError("Return not found", 404, "RETURN_NOT_FOUND");
  const items = await repository.getReturnDetailItems(id);
  return {
    id: row.id,
    returnNo: row.return_no,
    saleId: row.sale_id,
    saleNo: row.sale_no,
    reason: row.reason,
    processedBy: row.processed_by,
    processedByName: row.processed_by_name,
    approvedBy: row.approved_by,
    approvedByName: row.approved_by_name,
    totalReturnValue: row.total_return_value,
    refundMethod: row.refund_method,
    refundAmount: row.refund_amount,
    refundReferenceNo: row.refund_reference_no,
    loyaltyRestorePoints: row.loyalty_restore_points,
    loyaltyRestoreValue: row.loyalty_restore_value,
    earnedPointsReversed: row.earned_points_reversed,
    unrecoveredPoints: row.unrecovered_points,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    items: items.map((item) => ({
      id: item.id,
      saleItemId: item.sale_item_id,
      productId: item.product_id,
      productUnitId: item.product_unit_id,
      productName: item.product_name_snapshot,
      unitName: item.unit_name_snapshot,
      conversionFactor: item.conversion_factor,
      quantity: item.quantity,
      baseQuantity: item.base_quantity,
      unitPrice: item.unit_price_snapshot,
      returnValue: item.return_value,
      restock: Boolean(item.restock),
      reason: item.reason,
    })),
  };
}

const MAX_INT = 2147483647;
function minor(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
function money(value: bigint) {
  return `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
}
const byId = (a: string, b: string) =>
  a.length - b.length || a.localeCompare(b);

async function response(
  db: PoolConnection,
  row: NonNullable<Awaited<ReturnType<typeof repository.getByKey>>>,
) {
  const items = await repository.getItems(db, row.id);
  return {
    id: row.id,
    returnNo: row.return_no,
    saleId: row.sale_id,
    reason: row.reason,
    processedBy: row.processed_by,
    approvedBy: row.approved_by,
    totalReturnValue: row.total_return_value,
    refundMethod: row.refund_method,
    refundAmount: row.refund_amount,
    refundReferenceNo: row.refund_reference_no,
    loyaltyRestorePoints: row.loyalty_restore_points,
    loyaltyRestoreValue: row.loyalty_restore_value,
    earnedPointsReversed: row.earned_points_reversed,
    unrecoveredPoints: row.unrecovered_points,
    completedAt: row.completed_at,
    items: items.map((item) => ({
      id: item.id,
      saleItemId: item.sale_item_id,
      quantity: item.quantity,
      baseQuantity: item.base_quantity,
      unitPrice: item.unit_price_snapshot,
      returnValue: item.return_value,
      restock: Boolean(item.restock),
      reason: item.reason,
    })),
  };
}

async function replay(
  db: PoolConnection,
  input: CreateReturnInput,
  actorId: string,
) {
  const row = await repository.getByKey(db, input.idempotencyKey);
  if (!row) return null;
  const items = await repository.getItems(db, row.id);
  const requested = [...input.items].sort((a, b) =>
    byId(a.saleItemId, b.saleItemId),
  );
  const stored = [...items].sort((a, b) =>
    byId(a.sale_item_id, b.sale_item_id),
  );
  if (
    row.sale_id !== input.saleId ||
    row.processed_by !== actorId ||
    row.reason !== input.reason ||
    minor(row.refund_amount) !== minor(input.expectedRefundAmount) ||
    row.refund_reference_no !== input.refundReferenceNo ||
    (row.approved_by !== null && !input.approveInsufficientPoints) ||
    (row.refund_method === "QR" && !input.qrRefundConfirmed) ||
    stored.length !== requested.length ||
    !stored.every((item, index) => {
      const original = requested[index]!;
      return (
        item.sale_item_id === original.saleItemId &&
        item.quantity === original.quantity &&
        Boolean(item.restock) === original.restock &&
        item.reason === original.reason
      );
    })
  ) {
    throw new AppError(
      "Idempotency key was used for a different request",
      409,
      "IDEMPOTENCY_CONFLICT",
    );
  }
  return { data: await response(db, row), replayed: true };
}

export async function createReturn(
  input: CreateReturnInput,
  actor: { id: string; role: "OWNER" | "CASHIER" },
) {
  if (input.approveInsufficientPoints && actor.role !== "OWNER") {
    throw new AppError(
      "Owner approval is required",
      403,
      "OWNER_APPROVAL_REQUIRED",
    );
  }
  const db = await pool.getConnection();
  try {
    const previousRequest = await replay(db, input, actor.id);
    if (previousRequest) return previousRequest;
    await db.beginTransaction();
    // Serialize all returns for this sale before checking cumulative quantities.
    const sale = await repository.lockSale(db, input.saleId);
    if (!sale) throw new AppError("Sale not found", 404, "SALE_NOT_FOUND");
    const completed = await replay(db, input, actor.id);
    if (completed) {
      await db.commit();
      return completed;
    }
    const returnId = await repository.reserveReturn(
      db,
      input,
      actor.id,
      "RET-" + randomUUID(),
    );
    // Match checkout's customer -> product lock order.
    const customer = sale.customer_id
      ? await lockSaleCustomer(db, sale.customer_id)
      : null;
    const previous = await repository.getPreviousReturns(db, sale.id);
    const originalItems = new Map(
      (await repository.getOriginalItems(db, sale.id)).map((item) => [
        item.id,
        item,
      ]),
    );
    const returned = new Map(
      previous.items.map((item) => [item.sale_item_id, Number(item.quantity)]),
    );
    let value = 0n;
    const lines = [...input.items]
      .sort((a, b) => byId(a.saleItemId, b.saleItemId))
      .map((item) => {
        const original = originalItems.get(item.saleItemId);
        if (!original)
          throw new AppError(
            "Sale item does not belong to this sale",
            400,
            "INVALID_SALE_ITEM",
          );
        if (
          item.quantity + (returned.get(item.saleItemId) ?? 0) >
          original.quantity
        ) {
          throw new AppError(
            "Return quantity exceeds the remaining sold quantity",
            409,
            "RETURN_QUANTITY_EXCEEDED",
          );
        }
        const base = BigInt(item.quantity) * BigInt(original.conversion_factor);
        if (base > BigInt(MAX_INT))
          throw new AppError(
            "Base quantity exceeds the supported limit",
            400,
            "QUANTITY_LIMIT_EXCEEDED",
          );
        const lineValue = minor(original.unit_price) * BigInt(item.quantity);
        value += lineValue;
        return { item, original, base: Number(base), value: lineValue };
      });

    const subtotal = minor(sale.subtotal);
    const cumulativeValue = minor(previous.totals.returned_value) + value;
    if (subtotal <= 0n || cumulativeValue > subtotal) {
      throw new AppError(
        "Return value exceeds the original sale",
        409,
        "RETURN_VALUE_EXCEEDED",
      );
    }
    // Allocate against the cumulative returned value; never round each return separately.
    const targetRestored =
      (BigInt(sale.loyalty_redeemed_points) * cumulativeValue) / subtotal;
    const restored = Number(
      targetRestored - BigInt(previous.totals.restored_points),
    );
    const targetRefund = cumulativeValue - targetRestored * 1000n;
    const refund = targetRefund - minor(previous.totals.refunded_amount);
    const paid = minor(sale.total_payable);
    // Whole-point rounding can make some tiny partial returns impossible without
    // over-refunding money or clawing back a previous refund. Group items or return fully.
    if (restored < 0 || refund < 0n || targetRefund > paid) {
      throw new AppError(
        "Point rounding prevents this partial refund; return more items together or make a full return",
        409,
        "REFUND_ALLOCATION_CONFLICT",
      );
    }
    if (refund !== minor(input.expectedRefundAmount)) {
      throw new AppError(
        "Refund amount changed; refresh quantities and review the return again",
        409,
        "RETURN_PREVIEW_CHANGED",
      );
    }
    const payment = await repository.getPayment(db, sale.id);
    if (refund > 0n && (!payment || minor(payment.amount) !== paid)) {
      throw new AppError(
        "Original payment is unavailable for refund",
        409,
        "REFUND_PAYMENT_UNAVAILABLE",
      );
    }
    if (
      payment?.method !== "QR" &&
      (input.qrRefundConfirmed || input.refundReferenceNo !== null)
    ) {
      throw new AppError(
        "QR refund details require an original QR payment",
        400,
        "INVALID_REFUND_DETAILS",
      );
    }
    if (refund > 0n && payment?.method === "QR" && !input.qrRefundConfirmed) {
      throw new AppError(
        "QR refund must be manually confirmed",
        400,
        "QR_REFUND_CONFIRMATION_REQUIRED",
      );
    }
    const remainingEarned = sale.customer_id
      ? (paid - targetRefund) / 100000n
      : 0n;
    const required = Number(
      BigInt(sale.loyalty_earned_points) -
        remainingEarned -
        BigInt(previous.totals.reversed_points),
    );
    if (required < 0)
      throw new AppError(
        "Previous loyalty allocation is inconsistent",
        409,
        "LOYALTY_ALLOCATION_CONFLICT",
      );
    if ((restored > 0 || required > 0) && (!customer || !customer.is_active)) {
      throw new AppError(
        "Customer must be active for loyalty changes",
        409,
        "CUSTOMER_INACTIVE",
      );
    }
    const restoredBalance = (customer?.points_balance ?? 0) + restored;
    if (restoredBalance > MAX_INT)
      throw new AppError(
        "Points balance exceeds the supported limit",
        409,
        "POINTS_LIMIT_EXCEEDED",
      );
    const reversed = Math.min(required, restoredBalance);
    const unrecovered = required - reversed;
    if (unrecovered > 0 && !input.approveInsufficientPoints) {
      throw new AppError(
        "Insufficient loyalty points; an Owner must approve this return",
        409,
        "OWNER_APPROVAL_REQUIRED",
      );
    }
    const productIds = [
      ...new Set(
        lines
          .filter((line) => line.item.restock)
          .map((line) => line.original.product_id),
      ),
    ].sort(byId);
    const products = new Map<
      string,
      NonNullable<Awaited<ReturnType<typeof lockSaleProduct>>>
    >();
    for (const id of productIds) {
      const product = await lockSaleProduct(db, id);
      if (!product)
        throw new AppError("Product not found", 404, "PRODUCT_NOT_FOUND");
      products.set(id, product);
    }
    for (const line of lines) {
      const itemId = await repository.insertItem(
        db,
        returnId,
        line.item,
        line.base,
        line.original.unit_price,
        money(line.value),
      );
      if (!line.item.restock) continue;
      const product = products.get(line.original.product_id)!;
      const before = product.stock_quantity;
      const after = before + line.base;
      if (after > MAX_INT)
        throw new AppError(
          "Stock exceeds the supported limit",
          409,
          "STOCK_LIMIT_EXCEEDED",
        );
      await repository.restock(db, {
        productId: product.id,
        returnItemId: itemId,
        before,
        after,
        actorId: actor.id,
        reason: line.item.reason ?? input.reason,
      });
      product.stock_quantity = after;
    }
    if (customer && restored > 0)
      await repository.recordPoints(db, {
        customerId: customer.id,
        saleId: sale.id,
        returnId,
        actorId: actor.id,
        type: "RESTORE",
        change: restored,
        balance: restoredBalance,
      });
    if (customer && reversed > 0)
      await repository.recordPoints(db, {
        customerId: customer.id,
        saleId: sale.id,
        returnId,
        actorId: actor.id,
        type: "REVERSE",
        change: -reversed,
        balance: restoredBalance - reversed,
      });
    await repository.finalizeReturn(db, returnId, {
      value: money(value),
      refund: money(refund),
      method: refund === 0n ? "NONE" : payment!.method,
      restoredPoints: restored,
      restoredValue: money(BigInt(restored) * 1000n),
      reversedPoints: reversed,
      unrecoveredPoints: unrecovered,
      approvedBy: unrecovered > 0 ? actor.id : null,
    });
    const row = await repository.getByKey(db, input.idempotencyKey);
    const data = await response(db, row!);
    await db.commit();
    return { data, replayed: false };
  } catch (error) {
    await db.rollback();
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      const completed = await replay(db, input, actor.id);
      if (completed) return completed;
    }
    throw error;
  } finally {
    db.release();
  }
}
