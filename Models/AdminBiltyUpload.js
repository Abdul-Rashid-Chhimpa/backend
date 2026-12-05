const mongoose = require("mongoose");

const biltySchema = new mongoose.Schema(
  {
    transportName: { type: String, trim: true, default: "" },
    biltyNumber: { type: String, trim: true, default: "" },
    date: { type: Date },
    image: { type: String, default: "" }, // URL ya /uploads/... path
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    customerName: { type: String, trim: true },
    invoiceNo: { type: String, trim: true },
    bilty: { type: biltySchema, default: () => ({}) },
    // ... aapke baaki existing order fields yahan rahenge
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
