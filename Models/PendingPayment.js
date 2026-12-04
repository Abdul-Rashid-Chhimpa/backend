const mongoose = require("mongoose");

const pendingPaymentSchema = new mongoose.Schema(
  {
    cashfreeOrderId: { type: String, required: true, unique: true },
    user: { type: String, required: true, index: true },
    amount: { type: Number, required: true },
    // Order banane ke liye jo bhi data chahiye (items, address, etc.)
    orderPayload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["PENDING", "SUCCESS", "FAILED"],
      default: "PENDING",
    },
    finalOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PendingPayment", pendingPaymentSchema);
