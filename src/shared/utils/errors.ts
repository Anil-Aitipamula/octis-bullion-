/**
 * Error Sanitization Utility for Bullion Server Actions
 *
 * Ensures that client-facing error responses:
 * - Return clear, actionable business domain errors.
 * - Strip internal Sequelize/database error codes, connection strings, and stack traces.
 * - Never leak database URLs, environment variables, or secrets.
 */

import { ZodError } from "zod";
import {
  InsufficientStockError,
  InactiveEntityError,
  UnauthorizedError,
} from "@/backend/services/stock-service";

export function sanitizeErrorMessage(err: unknown, fallbackMessage = "An unexpected error occurred"): string {
  if (!err) return fallbackMessage;

  // 1. Zod Validation Errors
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return firstIssue ? `${firstIssue.path.join(".")}: ${firstIssue.message}` : "Validation failed";
  }

  // 2. Specific Domain Errors
  if (err instanceof InsufficientStockError) {
    return `Insufficient stock: ${err.message}`;
  }
  if (err instanceof InactiveEntityError) {
    return err.message;
  }
  if (err instanceof UnauthorizedError) {
    return err.message;
  }

  // 3. Known Business Error Messages
  if (err instanceof Error) {
    const msg = err.message;

    const name = err.name || "";

    // Check for sensitive database strings, connection errors, or internal traces
    if (
      name.startsWith("SequelizeConnection") ||
      name === "SequelizeAccessDeniedError" ||
      name === "SequelizeHostNotFoundError" ||
      name === "SequelizeHostNotReachableError" ||
      msg.includes("DATABASE_URL") ||
      msg.includes("DIRECT_URL") ||
      msg.includes("BETTER_AUTH_SECRET") ||
      msg.includes("MYSQL_PASSWORD") ||
      msg.includes("postgresql://") ||
      msg.includes("postgres://") ||
      msg.includes("mysql://") ||
      msg.includes("password=") ||
      msg.includes("ECONNREFUSED") ||
      msg.includes("prisma.")
    ) {
      return "Database connection error. Please contact administrator.";
    }

    // Unique Constraint Errors (Sequelize / MySQL / Postgres / legacy)
    if (
      name === "SequelizeUniqueConstraintError" ||
      msg.includes("ER_DUP_ENTRY") ||
      msg.includes("duplicate key value violates unique constraint") ||
      msg.includes("Unique constraint failed") ||
      msg.includes("P2002")
    ) {
      return "A record with this identifier or invoice number already exists.";
    }

    // Foreign Key Constraint Errors
    if (
      name === "SequelizeForeignKeyConstraintError" ||
      msg.includes("a foreign key constraint fails") ||
      msg.includes("violates foreign key constraint")
    ) {
      return "Referenced record is invalid or cannot be removed while in use.";
    }

    // Record Not Found
    if (msg.includes("Record to update not found") || msg.includes("P2025") || msg.includes("findUniqueOrThrow")) {
      return "Requested record was not found.";
    }

    // Mask raw Sequelize SQL/database errors
    if (name === "SequelizeDatabaseError") {
      return fallbackMessage;
    }

    // Return the clean message if it doesn't look like an internal stack trace or raw SQL
    if (!msg.includes("at ") && !msg.includes("Error:") && msg.length < 250) {
      return msg;
    }

    return fallbackMessage;
  }

  return fallbackMessage;
}
