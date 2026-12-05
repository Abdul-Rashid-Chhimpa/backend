const express = require("express");
const router = express.Router();
const axios = require("axios");
const crypto = require("crypto");

const Order = require("../Models/orderdetails");
const PendingPayment = require("../Models/PendingPayment");
const PaymentBlock = require("../Models/PaymentBlock");

// NEW: product stock updates on payment success
// Change this path to match your actual Product model file name/location.
const Product = require("../Models/productdb");

// NEW: order confirmation + bill emails (customer + admin)
// File location: backend/utils/orderEmail.js  (change the path if yours is different)
const { sendOrderEmails } = require("../Utils/orderEmail");

const MAX_FAILED_ATTEMPTS = 3;
const BLOCK_HOURS = 24;

// Simple email format check
const isValidEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());

// ======================================================
// ENV HELPER
// ======================================================
const getEnvVars = () => {
  const CASHFREE_APP_ID = (process.env.CASHFREE_APP_ID || "").trim();
  const CASHFREE_SECRET_KEY = (process.env.CASHFREE_SECRET_KEY || "").trim();
  const CASHFREE_ENV = (process.env.CASHFREE_ENV || "PROD").trim();

  const BASE_URL =
    CASHFREE_ENV === "PROD"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";

  return { CASHFREE_APP_ID, CASHFREE_SECRET_KEY, BASE_URL };
};

const cfHeaders = () => {
  const { CASHFREE_APP_ID, CASHFREE_SECRET_KEY } = getEnvVars();
  return {
    "x-client-id": CASHFREE_APP_ID,
    "x-client-secret": CASHFREE_SECRET_KEY,
    "x-api-version": "2023-08-01",
    "Content-Type": "application/json",
  };
};

// ======================================================
// BLOCK HELPERS
// ======================================================

// Returns the block expiry date if the user is currently blocked, else null
const getActiveBlock = async (userId) => {
  const rec = await PaymentBlock.findOne({ user: String(userId) });
  if (rec && rec.blockedUntil && rec.blockedUntil > new Date()) {
    return rec.blockedUntil;
  }
  return null;
};

// Record one failed payment; on the 3rd failure block the user for 24 hours
const registerFailure = async (userId) => {
  let rec = await PaymentBlock.findOne({ user: String(userId) });
  if (!rec) rec = new PaymentBlock({ user: String(userId) });

  // An old block has expired: start counting from zero again
  if (rec.blockedUntil && rec.blockedUntil <= new Date()) {
    rec.blockedUntil = null;
    rec.failedCount = 0;
  }

  rec.failedCount += 1;

  if (rec.failedCount >= MAX_FAILED_ATTEMPTS) {
    rec.blockedUntil = new Date(Date.now() + BLOCK_HOURS * 60 * 60 * 1000);
    rec.failedCount = 0;
  }
  await rec.save();
};

// Reset the failure counter after a successful payment (or by an admin)
const resetFailures = async (userId) => {
  await PaymentBlock.findOneAndUpdate(
    { user: String(userId) },
    { failedCount: 0, blockedUntil: null }
  );
};

// ======================================================
// STOCK HELPER (NEW)
// Decrements Product.stock for every item in the order, in one bulk write.
// The $gte guard stops stock from ever going negative under a race
// condition; if an item can't be matched (stock ran out meanwhile, or the
// id didn't match) it's simply skipped and logged — it never blocks or
// reverses an already-paid order.
// ======================================================
const applyStockDecrement = async (orderId, items) => {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return;

  const bulkOps = list
    .filter((it) => it && it.id)
    .map((it) => ({
      updateOne: {
        filter: { _id: it.id, stock: { $gte: Number(it.quantity || 1) } },
        update: { $inc: { stock: -Number(it.quantity || 1) } },
      },
    }));

  if (bulkOps.length === 0) return;

  try {
    const bulkResult = await Product.bulkWrite(bulkOps);
    console.log(
      `Stock updated for order ${orderId}: matched=${bulkResult.matchedCount}, modified=${bulkResult.modifiedCount}`
    );
    if (bulkResult.matchedCount < bulkOps.length) {
      console.warn(
        `Stock mismatch on order ${orderId}: expected ${bulkOps.length} updates, matched ${bulkResult.matchedCount}`
      );
    }
  } catch (stockErr) {
    console.error("Stock update error:", stockErr.message);
  }
};

// ======================================================
// EMAIL HELPER (NEW)
// Builds the order object used for the email + bill.
// The saved Order may not have every extra field (GSTIN, state code, HSN,
// transport per item ...) if your schema does not define them, so the
// original checkout payload is used as the source for those fields.
// ======================================================
const buildEmailOrder = (savedOrder, payload) => {
  const saved =
    typeof savedOrder.toObject === "function"
      ? savedOrder.toObject()
      : { ...savedOrder };

  const p = payload || {};

  return {
    ...saved,

    // customer details
    customerName: p.customerName || saved.customerName,
    customerEmail: p.customerEmail || saved.customerEmail,
    customerPhone: p.customerPhone || saved.customerPhone,
    customerGstin: p.customerGstin || saved.customerGstin || "",
    customerUniqueId: p.customerUniqueId || saved.customerUniqueId || "",
    customerAddress: p.customerAddress || saved.customerAddress || "",
    customerState: p.customerState || saved.customerState || "",
    customerStateCode: p.customerStateCode || saved.customerStateCode || "",
    shippingAddress: p.shippingAddress || saved.shippingAddress,

    // items with gstRate / hsnCode / transportCharge / unit from checkout
    items:
      Array.isArray(p.items) && p.items.length > 0 ? p.items : saved.items || [],

    // paid amount always comes from the verified payment
    totalAmount: saved.totalAmount,
  };
};

// Sends the emails in the background so the payment page never waits for them.
// Never throws – a mail problem must not break the payment flow.
const triggerOrderEmails = (savedOrder, payload) => {
  try {
    const emailOrder = buildEmailOrder(savedOrder, payload);

    sendOrderEmails(emailOrder, Order)
      .then((r) =>
        console.log(
          `Order emails for ${savedOrder._id}: customer=${r.customer}, admin=${r.admin}`
        )
      )
      .catch((err) => console.error("Order email error:", err.message));
  } catch (err) {
    console.error("Order email setup error:", err.message);
  }
};

// ======================================================
// CORE: check Cashfree status and finalize the order
// (used by the verify route, the webhook and the admin re-check)
// ======================================================
const finalizePayment = async (cashfreeOrderId) => {
  const { BASE_URL } = getEnvVars();

  const pending = await PendingPayment.findOne({ cashfreeOrderId });
  if (!pending) return { status: "NOT_FOUND" };

  // Already processed: do nothing again (prevents duplicate orders / failures)
  if (pending.status === "SUCCESS") {
    return { status: "SUCCESS", orderId: pending.finalOrderId };
  }
  if (pending.status === "FAILED") {
    return { status: "FAILED" };
  }

  // Ask Cashfree for both the order and its payment attempts
  const [orderRes, paymentsRes] = await Promise.all([
    axios.get(`${BASE_URL}/orders/${cashfreeOrderId}`, { headers: cfHeaders() }),
    axios.get(`${BASE_URL}/orders/${cashfreeOrderId}/payments`, {
      headers: cfHeaders(),
    }),
  ]);

  const orderStatus = orderRes.data.order_status; // ACTIVE | PAID | EXPIRED | TERMINATED...
  const payments = Array.isArray(paymentsRes.data) ? paymentsRes.data : [];

  const successPayment = payments.find((p) => p.payment_status === "SUCCESS");
  const isPaid = orderStatus === "PAID" || !!successPayment;

  // ---------- SUCCESS ----------
  if (isPaid) {
    // Atomic lock: only one request can move PENDING -> SUCCESS
    const locked = await PendingPayment.findOneAndUpdate(
      { cashfreeOrderId, status: "PENDING" },
      { status: "SUCCESS" },
      { returnDocument: 'after' }
    );

    if (!locked) {
      // Another request already handled it
      const latest = await PendingPayment.findOne({ cashfreeOrderId });
      return { status: "SUCCESS", orderId: latest?.finalOrderId };
    }

    // Create the REAL order now (this is the first time it exists in the DB)
    // NOTE: make sure these field names match Models/orderdetails.js
    const newOrder = await Order.create({
      ...pending.orderPayload,
      user: pending.user,
      totalAmount: pending.amount,
      paymentStatus: "Paid",
      paymentMethod: "Cashfree",
      cashfreeOrderId,
      paymentId: successPayment?.cf_payment_id
        ? String(successPayment.cf_payment_id)
        : undefined,
    });

    // NEW: decrement stock for every ordered item.
    // Runs only once per payment because it's inside the atomic lock above,
    // so the verify route and the webhook can never double-decrement.
    await applyStockDecrement(newOrder._id, pending.orderPayload?.items);

    locked.finalOrderId = newOrder._id;
    await locked.save();

    await resetFailures(pending.user);

    // NEW: send order details + bill to the customer and the bill to admin.
    // This block runs only once per payment because of the atomic lock above,
    // so the verify route and the webhook can never send duplicate emails.
    triggerOrderEmails(newOrder, pending.orderPayload);

    return { status: "SUCCESS", orderId: newOrder._id };
  }

  // ---------- FAILED ----------
  const hasFailed = payments.some(
    (p) =>
      p.payment_status === "FAILED" || p.payment_status === "USER_DROPPED"
  );
  const orderDead = ["EXPIRED", "TERMINATED", "TERMINATION_REQUESTED"].includes(
    orderStatus
  );

  if (orderDead || (hasFailed && orderStatus !== "PAID")) {
    const locked = await PendingPayment.findOneAndUpdate(
      { cashfreeOrderId, status: "PENDING" },
      { status: "FAILED" },
      { returnDocument: 'after' }
    );
    if (locked) {
      await registerFailure(pending.user); // counted only once per session
    }
    return { status: "FAILED" };
  }

  // Still pending (the customer may still be paying)
  return { status: "PENDING" };
};

// ======================================================
// CREATE PAYMENT SESSION
// ======================================================
router.post("/create-session", async (req, res) => {
  try {
    const { CASHFREE_APP_ID, CASHFREE_SECRET_KEY, BASE_URL } = getEnvVars();

    if (!CASHFREE_APP_ID || !CASHFREE_SECRET_KEY) {
      console.error("ERROR: Cashfree Credentials missing");
      return res.status(500).json({
        success: false,
        message: "Server Configuration Error: Cashfree keys are missing.",
      });
    }

    const {
      amount,
      customerId,
      customerPhone,
      customerName,
      customerEmail,
      orderPayload, // items, address, etc. (stored as pending data, not as an order)
    } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // NEW: a real customer email is required – the order details and the
    // bill are emailed to this address after the payment succeeds
    if (!isValidEmail(customerEmail)) {
      return res.status(400).json({
        success: false,
        message:
          "A valid email is required. Please add your email in your profile – your order details and bill will be sent there.",
      });
    }

    // Identify the user (best: from an auth middleware via req.user._id)
    const userId = String(req.user?._id || customerId || "");
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User not identified",
      });
    }

    // ===== 24 HOUR BLOCK CHECK =====
    const blockedUntil = await getActiveBlock(userId);
    if (blockedUntil) {
      return res.status(429).json({
        success: false,
        blocked: true,
        blockedUntil,
        message:
          "Your payment failed 3 times. For security, payments are blocked for 24 hours. Please try again later.",
      });
    }

    // Sanitize phone
    const rawPhone = String(customerPhone || "9999999999").replace(/\D/g, "");
    const formattedPhone =
      rawPhone.length >= 10 ? rawPhone.slice(-10) : "9999999999";

    // Unique Cashfree order_id (no database order exists yet)
    const cashfreeOrderId = `order_${Date.now()}_${crypto
      .randomBytes(4)
      .toString("hex")}`;

    const orderData = {
      order_id: cashfreeOrderId,
      order_amount: Number(amount),
      order_currency: "INR",
      customer_details: {
        customer_id: userId,
        customer_name: customerName || "Customer",
        customer_email: String(customerEmail).trim(),
        customer_phone: formattedPhone,
      },
      order_meta: {
        return_url: `https://www.pedwal.in/order-status?order_id={order_id}`,
        notify_url: "https://backend-3-axez.onrender.com/api/payments/webhook",
      },
    };

    const response = await axios.post(`${BASE_URL}/orders`, orderData, {
      headers: cfHeaders(),
    });

    // Save the pending record (NOT in the Order collection)
    await PendingPayment.create({
      cashfreeOrderId: response.data.order_id,
      user: userId,
      amount: Number(amount),
      orderPayload: orderPayload || {},
    });

    return res.status(200).json({
      success: true,
      payment_session_id: response.data.payment_session_id,
      order_id: response.data.order_id,
      cf_order_id: response.data.cf_order_id,
    });
  } catch (error) {
    console.error(
      "Cashfree Session Error:",
      error.response?.data || error.message
    );
    return res.status(500).json({
      success: false,
      message: "Failed to create payment session",
      error: error.response?.data || error.message,
    });
  }
});

// ======================================================
// VERIFY PAYMENT STATUS (the /order-status page calls this)
// ======================================================
router.get("/verify/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params; // Cashfree order_id

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Order ID is required",
      });
    }

    const result = await finalizePayment(orderId);

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Payment record not found",
      });
    }

    let blockedUntil = null;
    if (result.status === "FAILED") {
      const p = await PendingPayment.findOne({ cashfreeOrderId: orderId });
      if (p) blockedUntil = await getActiveBlock(p.user);
    }

    return res.status(200).json({
      success: true,
      paymentStatus: result.status, // SUCCESS | FAILED | PENDING
      orderId: result.orderId || null, // database order id, only on SUCCESS
      blocked: !!blockedUntil,
      blockedUntil,
    });
  } catch (error) {
    console.error(
      "Payment verification error:",
      error.response?.data || error.message
    );
    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
      error: error.response?.data || error.message,
    });
  }
});

// ======================================================
// WEBHOOK (creates the order even if the customer closes the browser)
// server.js stores the raw body in req.rawBody via express.json({ verify })
// ======================================================
router.post("/webhook", async (req, res) => {
  try {
    const { CASHFREE_SECRET_KEY } = getEnvVars();
    const signature = req.headers["x-webhook-signature"];
    const timestamp = req.headers["x-webhook-timestamp"];
    const rawBody = req.rawBody;

    if (!rawBody || !signature || !timestamp) {
      return res.status(400).send("Bad request");
    }

    const expected = crypto
      .createHmac("sha256", CASHFREE_SECRET_KEY)
      .update(timestamp + rawBody)
      .digest("base64");

    if (signature !== expected) {
      return res.status(401).send("Invalid signature");
    }

    const payload = JSON.parse(rawBody);
    const cashfreeOrderId = payload?.data?.order?.order_id;

    if (cashfreeOrderId) {
      await finalizePayment(cashfreeOrderId);
    }
    return res.status(200).send("OK");
  } catch (error) {
    console.error("Webhook error:", error.response?.data || error.message);
    return res.status(500).send("Error");
  }
});

// ======================================================
// ADMIN AUTH
// ======================================================

// Finds your existing user model without needing its file path
const getUserModel = () => {
  const mongoose = require("mongoose");
  const name = mongoose.modelNames().find((n) => /^users?$/i.test(n));
  return name ? mongoose.model(name) : null;
};

// Verifies the JWT sent by the frontend and loads the user.
// The "reason" field is shown on the admin page so you can see what went wrong.
const protect = async (req, res, next) => {
  try {
    const jwt = require("jsonwebtoken");

    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Not authorized",
        reason: "No token received from the browser",
      });
    }

    const secret =
      process.env.jwt_secret ||
      process.env.JWT_SECRET_KEY ||
      process.env.SECRET_KEY ||
      process.env.TOKEN_SECRET;

    if (!secret) {
      return res.status(500).json({
        success: false,
        message: "Server configuration error",
        reason: "JWT secret environment variable not found on server",
      });
    }

    const decoded = jwt.verify(token, secret);

    const userId =
      decoded.id ||
      decoded._id ||
      decoded.userId ||
      decoded.user?.id ||
      decoded.user?._id;

    const UserModel = getUserModel();

    if (!UserModel) {
      return res.status(500).json({
        success: false,
        message: "Server configuration error",
        reason: "User model not found",
      });
    }

    const user = userId
      ? await UserModel.findById(userId).select("-password")
      : null;

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Not authorized",
        reason: "No user found for this token",
      });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Payments auth error:", error.message);
    return res.status(401).json({
      success: false,
      message: "Not authorized",
      reason: error.message, // e.g. "jwt expired", "invalid signature"
    });
  }
};

const adminOnly = (req, res, next) => {
  const u = req.user || {};

  const isAdmin =
    String(u.role || u.userType || "").toLowerCase() === "admin" ||
    u.isAdmin === true ||
    u.admin === true;

  if (isAdmin) return next();

  return res.status(403).json({
    success: false,
    message: "Admin access only",
    reason: `This account's role is "${u.role || "not set"}"`,
  });
};

// ======================================================
// ADMIN: LIST PAYMENTS (paid / pending / failed)
// GET /api/payments/admin/list?status=ALL|SUCCESS|PENDING|FAILED&search=&page=1&limit=20
// ======================================================
router.get("/admin/list", protect, adminOnly, async (req, res) => {
  try {
    const { status = "ALL", search = "", page = 1, limit = 20 } = req.query;

    const filter = {};
    if (["PENDING", "SUCCESS", "FAILED"].includes(status)) {
      filter.status = status;
    }

    if (String(search).trim()) {
      const rx = new RegExp(
        String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [
        { cashfreeOrderId: rx },
        { user: rx },
        { "orderPayload.customerName": rx },
        { "orderPayload.customerPhone": rx },
        { "orderPayload.customerEmail": rx },
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));

    const [rows, total, summaryAgg] = await Promise.all([
      PendingPayment.find(filter)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      PendingPayment.countDocuments(filter),
      PendingPayment.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amount: { $sum: "$amount" },
          },
        },
      ]),
    ]);

    const summary = {
      SUCCESS: { count: 0, amount: 0 },
      PENDING: { count: 0, amount: 0 },
      FAILED: { count: 0, amount: 0 },
    };
    summaryAgg.forEach((s) => {
      if (summary[s._id]) {
        summary[s._id] = { count: s.count, amount: s.amount };
      }
    });

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.max(1, Math.ceil(total / limitNum)),
      summary,
      payments: rows.map((p) => ({
        id: p._id,
        cashfreeOrderId: p.cashfreeOrderId,
        user: p.user,
        customerName: p.orderPayload?.customerName || "",
        customerEmail: p.orderPayload?.customerEmail || "",
        customerPhone: p.orderPayload?.customerPhone || "",
        itemsCount: Array.isArray(p.orderPayload?.items)
          ? p.orderPayload.items.length
          : 0,
        amount: p.amount,
        status: p.status,
        finalOrderId: p.finalOrderId || null,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
    });
  } catch (error) {
    console.error("Admin payments list error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load payments",
      error: error.message,
    });
  }
});

// ======================================================
// ADMIN: BLOCKED USERS (3 failed payments -> 24h block)
// GET /api/payments/admin/blocks
// ======================================================
router.get("/admin/blocks", protect, adminOnly, async (req, res) => {
  try {
    const now = new Date();

    const blocks = await PaymentBlock.find({
      $or: [{ blockedUntil: { $gt: now } }, { failedCount: { $gt: 0 } }],
    })
      .sort({ updatedAt: -1 })
      .lean();

    const result = await Promise.all(
      blocks.map(async (b) => {
        const last = await PendingPayment.findOne({ user: b.user })
          .sort({ createdAt: -1 })
          .lean();

        return {
          user: b.user,
          customerName: last?.orderPayload?.customerName || "",
          customerPhone: last?.orderPayload?.customerPhone || "",
          customerEmail: last?.orderPayload?.customerEmail || "",
          failedCount: b.failedCount,
          blockedUntil: b.blockedUntil,
          isBlocked: Boolean(b.blockedUntil && b.blockedUntil > now),
        };
      })
    );

    return res.status(200).json({ success: true, blocks: result });
  } catch (error) {
    console.error("Admin blocks error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load blocked users",
      error: error.message,
    });
  }
});

// ======================================================
// ADMIN: UNBLOCK A USER
// POST /api/payments/admin/unblock/:userId
// ======================================================
router.post("/admin/unblock/:userId", protect, adminOnly, async (req, res) => {
  try {
    await resetFailures(req.params.userId);
    return res.status(200).json({ success: true, message: "User unblocked" });
  } catch (error) {
    console.error("Admin unblock error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to unblock user",
      error: error.message,
    });
  }
});

// ======================================================
// ADMIN: RE-CHECK A PENDING PAYMENT WITH CASHFREE
// POST /api/payments/admin/recheck/:cashfreeOrderId
// ======================================================
router.post(
  "/admin/recheck/:cashfreeOrderId",
  protect,
  adminOnly,
  async (req, res) => {
    try {
      const result = await finalizePayment(req.params.cashfreeOrderId);

      return res.status(200).json({
        success: true,
        paymentStatus: result.status,
        orderId: result.orderId || null,
      });
    } catch (error) {
      console.error(
        "Admin recheck error:",
        error.response?.data || error.message
      );
      return res.status(500).json({
        success: false,
        message: "Failed to re-check payment",
        error: error.response?.data?.message || error.message,
      });
    }
  }
);

// ======================================================
// ADMIN: RESEND ORDER EMAIL (NEW)
// POST /api/payments/admin/resend-email/:cashfreeOrderId
// Use this if an email did not reach the customer / admin.
// Works only for payments that already created an order.
// ======================================================
router.post(
  "/admin/resend-email/:cashfreeOrderId",
  protect,
  adminOnly,
  async (req, res) => {
    try {
      const pending = await PendingPayment.findOne({
        cashfreeOrderId: req.params.cashfreeOrderId,
      });

      if (!pending || pending.status !== "SUCCESS" || !pending.finalOrderId) {
        return res.status(404).json({
          success: false,
          message: "No successful payment / order found for this id",
        });
      }

      const order = await Order.findById(pending.finalOrderId);

      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
        });
      }

      const emailOrder = buildEmailOrder(order, pending.orderPayload);

      const result = await sendOrderEmails(emailOrder, Order);

      return res.status(200).json({
        success: true,
        message: "Email send attempted",
        customerEmailSent: result.customer,
        adminEmailSent: result.admin,
      });
    } catch (error) {
      console.error("Admin resend email error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to resend email",
        error: error.message,
      });
    }
  }
);

module.exports = router;
