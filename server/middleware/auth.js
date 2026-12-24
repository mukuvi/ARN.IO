import jwt from "jsonwebtoken";
import pool from "../database.js";

const JWT_SECRET =
  process.env.JWT_SECRET || "arn-io-secret-2024-change-in-production";

if (!process.env.JWT_SECRET) {
  console.warn(
    "JWT_SECRET is not set. Using the development fallback. Set it in production.",
  );
}

export function generateToken(user) {
  return jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role || "user" }, JWT_SECRET, { expiresIn: "30d" });
}

export async function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return res
      .status(401)
      .json({ error: "Access token required", code: "TOKEN_MISSING" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err?.name === "TokenExpiredError") {
      return res
        .status(401)
        .json({ error: "Invalid or expired token", code: "TOKEN_EXPIRED" });
    }
    if (
      err?.name === "JsonWebTokenError" ||
      err?.name === "NotBeforeError"
    ) {
      return res
        .status(401)
        .json({ error: "Invalid or expired token", code: "TOKEN_INVALID" });
    }
    console.error("Auth middleware:", err);
    return res.status(500).json({ error: "Authentication check failed" });
  }

  try {
    const userCheck = await pool.query(
      "SELECT blacklisted FROM users WHERE id = $1",
      [decoded.id],
    );
    if (userCheck.rows.length === 0) {
      return res
        .status(401)
        .json({ error: "Account no longer exists", code: "ACCOUNT_MISSING" });
    }
    if (userCheck.rows[0].blacklisted) {
      return res.status(403).json({
        error: "Your account has been suspended. Contact an administrator.",
        code: "ACCOUNT_SUSPENDED",
      });
    }

    req.user = decoded;
    next();
  } catch (err) {
    console.error("Auth lookup:", err);
    return res.status(500).json({ error: "Authentication unavailable" });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}
