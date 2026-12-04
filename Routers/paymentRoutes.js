const express = require("express");
const router = express.Router();
const axios = require("axios");
const crypto = require("crypto");

const Order = require("../Models/orderdetails"); // apna path check kar lena
const PendingPayment = require("../Models/PendingPayment");
const PaymentBlock = require("../Models/PaymentBlock");

const MAX_FAILED_ATTEMPTS = 3;
const BLOCK_HOURS = 24;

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
// Check: user abhi blocked hai ya nahi
const getActiveBlock = async (userId) => {
  const rec = await PaymentBlock.findOne({ user: String(userId) });
  if (rec && rec.blockedUntil && rec.blockedUntil > new Date()) {
    return rec.blockedUntil;
  }
  return null;
};

// Failed payment record karo, 3 hone par 24hr block
const registerFailure = async (userId) => {
  let rec = await PaymentBlock.findOne({ user: String(userId) });
  if (!rec) rec = new PaymentBlock({ user: String(userId) });

  // Purana block khatam ho chuka hai to count fresh se shuru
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

// Success par count reset
const resetFailures = async (userId) => {
  await PaymentBlock.findOneAndUpdate(
    { user: String(userId) },
    { failedCount: 0, blockedUntil: null }
  );
};

// ======================================================
// CORE: Cashfree se status nikalo aur order finalize karo
// (verify route aur webhook dono yahi use karte hain)
// ======================================================
const finalizePayment = async (cashfreeOrderId) => {
  const { BASE_URL } = getEnvVars();

  const pending = await PendingPayment.findOne({ cashfreeOrderId });
  if (!pending) return { status: "NOT_FOUND" };

  // Already processed -> dobara kuch mat karo (duplicate order/failure se bachav)
  if (pending.status === "SUCCESS") {
    return { status: "SUCCESS", orderId: pending.finalOrderId };
  }
  if (pending.status === "FAILED") {
    return { status: "FAILED" };
  }

  // Cashfree se order + payments dono check karo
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
    // Atomic lock: sirf ek request PENDING -> SUCCESS kar paayegi
    const locked = await PendingPayment.findOneAndUpdate(
      { cashfreeOrderId, status: "PENDING" },
      { status: "SUCCESS" },
      { new: true }
    );

    if (!locked) {
      // Dusri request pehle hi kar chuki hai
      const latest = await PendingPayment.findOne({ cashfreeOrderId });
      return { status: "SUCCESS", orderId: latest?.finalOrderId };
    }

    // Ab database mein REAL order banao (yahi pehli baar banega)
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

    locked.finalOrderId = newOrder._id;
    await locked.save();

    await resetFailures(pending.user);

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

  // Dhyan: order abhi ACTIVE hai aur user ke paas retry ka mauka hai
  // to failed tabhi maanenge jab order dead ho ya sirf failed attempts hon
  if (orderDead || (hasFailed && orderStatus !== "PAID")) {
    const locked = await PendingPayment.findOneAndUpdate(
      { cashfreeOrderId, status: "PENDING" },
      { status: "FAILED" },
      { new: true }
    );
    if (locked) {
      await registerFailure(pending.user); // sirf ek baar count hoga
    }
    return { status: "FAILED" };
  }

  // Abhi bhi pending (user payment kar raha hai)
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
      orderPayload, // ← items, address, etc. (ab DB order nahi, sirf data)
    } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // User identify karo (best: auth middleware se req.user._id)
    const userId = String(req.user?._id || customerId || "");
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User not identified",
      });
    }

    // ===== 24hr BLOCK CHECK =====
    const blockedUntil = await getActiveBlock(userId);
    if (blockedUntil) {
      return res.status(429).json({
        success: false,
        blocked: true,
        blockedUntil,
        message:
          "Aapki payment 3 baar fail ho chuki hai. Security ke liye 24 ghante tak payment block hai. Baad mein try karein.",
      });
    }

    // Phone sanitize
    const rawPhone = String(customerPhone || "9999999999").replace(/\D/g, "");
    const formattedPhone =
      rawPhone.length >= 10 ? rawPhone.slice(-10) : "9999999999";

    // Ab DB orderId nahi hai, isliye unique Cashfree order_id khud banao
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
        customer_email: customerEmail || "customer@pedwal.in",
        customer_phone: formattedPhone,
      },
      order_meta: {
        return_url: `https://www.pedwal.in/order-status?order_id={order_id}`,
        // Webhook zaroor lagao (neeche route hai), taaki user tab band kar de
        // tab bhi order ban jaye:
        // notify_url: "https://backend-3-axez.onrender.com/api/payments/webhook",
      },
    };

    const response = await axios.post(`${BASE_URL}/orders`, orderData, {
      headers: cfHeaders(),
    });

    // Pending record save (Order collection mein NAHI)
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
// VERIFY PAYMENT STATUS  (order-status page yahi call karega)
// ======================================================
router.get("/verify/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params; // yahan Cashfree order_id aayega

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

    const blockedUntil =
      result.status === "FAILED"
        ? await (async () => {
            const p = await PendingPayment.findOne({ cashfreeOrderId: orderId });
            return p ? getActiveBlock(p.user) : null;
          })()
        : null;

    return res.status(200).json({
      success: true,
      paymentStatus: result.status, // SUCCESS | FAILED | PENDING
      orderId: result.orderId || null, // sirf SUCCESS par DB order id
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
// WEBHOOK  (user browser band kar de tab bhi order ban jaye)
// NOTE: is route par RAW body chahiye, isliye server.js mein
// express.json() se PEHLE mount karo (neeche dekho)
// ======================================================
router.post(
  "/webhook",
  express.raw({ type: "*/*" }),
  async (req, res) => {
    try {
      const { CASHFREE_SECRET_KEY } = getEnvVars();
      const signature = req.headers["x-webhook-signature"];
      const timestamp = req.headers["x-webhook-timestamp"];
      const rawBody = req.body.toString("utf8");

      const expected = crypto
        .createHmac("sha256", CASHFREE_SECRET_KEY)
        .update(timestamp + rawBody)
        .digest("base64");

      if (!signature || signature !== expected) {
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
  }
);

module.exports = router;
