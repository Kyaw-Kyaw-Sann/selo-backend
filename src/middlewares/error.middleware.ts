import type { ErrorRequestHandler } from "express";
import { AppError } from "../utils/app.error.js";

export const errorMiddleware: ErrorRequestHandler = (
  error: unknown,
  req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
    });
    return;
  }

  if (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400
  ) {
    res.status(400).json({

      success: false,
      message: "Invalid JSON body",
      code: "INVALID_JSON",
    });
    return;
  }

  const err = error as {
    code?: string;
    sqlMessage?: string;
    message?: string;
    stack?: string;
  };
  console.error(
    `[${new Date().toISOString()}] Unexpected error on ${req.method} ${req.originalUrl}`,
    {
      code: err?.code,
      message: err?.sqlMessage ?? err?.message,
      stack: err?.stack,
    },
  );

  res.status(500).json({
    success: false,
    message: "Internal server error",
    code: "INTERNAL_SERVER_ERROR",
  });
};