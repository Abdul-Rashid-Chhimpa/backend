const mongoose = require("mongoose");

const paymentBlockSchema = new mongoose.Schema(
  {
    user: { type: String, required: true, unique: true },
    failedCount: { type: Number, default: 0 },
    blockedUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PaymentBlock", paymentBlockSchema);
