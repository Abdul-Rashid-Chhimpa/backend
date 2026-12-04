const express = require("express");
const router = express.Router();
const axios = require("axios");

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
      orderId, // ← Database order _id jo frontend se aayega
    } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amount",
      });
    }

    // Phone sanitize
    const rawPhone = String(customerPhone || "9999999999").replace(/\D/g, "");
    const formattedPhone =
      rawPhone.length >= 10 ? rawPhone.slice(-10) : "9999999999";

    // Cashfree order_id
    // Agar frontend se database orderId aaya hai to usko use karo
    // warna naya generate karo
    const cashfreeOrderId = orderId
      ? `order_${orderId}`
      : `order_${Date.now()}`;

    const orderData = {
      order_id: cashfreeOrderId,
      order_amount: Number(amount),
      order_currency: "INR",
      customer_details: {
        customer_id: String(customerId || "cust_" + Date.now()),
        customer_name: customerName || "Customer",
        customer_email: customerEmail || "customer@pedwal.in",
        customer_phone: formattedPhone,
      },
      order_meta: {
        // Payment ke baad user yahan redirect hoga
        return_url: `https://www.pedwal.in/order-status?order_id={order_id}`,
        // Optional: notify_url (webhook) bhi add kar sakte ho
        // notify_url: "https://backend-3-axez.onrender.com/api/payments/webhook",
      },
    };

    const response = await axios.post(`${BASE_URL}/orders`, orderData, {
      headers: {
        "x-client-id": CASHFREE_APP_ID,
        "x-client-secret": CASHFREE_SECRET_KEY,
        "x-api-version": "2023-08-01",
        "Content-Type": "application/json",
      },
    });

    return res.status(200).json({
      success: true,
      payment_session_id: response.data.payment_session_id,
      order_id: response.data.order_id, // Cashfree order_id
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
// VERIFY PAYMENT STATUS
// ======================================================
router.get("/verify/:orderId", async (req, res) => {
  try {
    const { CASHFREE_APP_ID, CASHFREE_SECRET_KEY, BASE_URL } = getEnvVars();
    const { orderId } = req.params;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Order ID is required",
      });
    }

    const response = await axios.get(`${BASE_URL}/orders/${orderId}`, {
      headers: {
        "x-client-id": CASHFREE_APP_ID,
        "x-client-secret": CASHFREE_SECRET_KEY,
        "x-api-version": "2023-08-01",
      },
    });

    return res.status(200).json({
      success: true,
      data: response.data,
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

module.exports = router;
