const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Order = require("../Models/orderdetails");
const {
  uploadBiltyMemory,
  uploadBufferToCloudinary,
} = require("../Utils/uploadToCloudinary");


// Controllers import
const {
  getAllOrders,
  getOrderById,
  updateOrderStatus,
  deleteOrder,
  downloadOrderPDF,
} = require("../Controllers/OrderController");

// ======================================================
// CREATE ORDER
// ======================================================
router.post("/create", async (req, res) => {
  try {
    const { userId, customerName, items, totalAmount } = req.body;

    if (
      !userId ||
      !customerName ||
      !items ||
      items.length === 0 ||
      !totalAmount
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields",
      });
    }

    const order = await Order.create({
      userId,
      customerName,
      items,
      totalAmount,
      status: "Pending",
      deletedByUser: false,
      casesNumber: 0, // default
    });

    res.status(201).json({
      success: true,
      message: "Order Created Successfully",
      order,
    });
  } catch (error) {
    console.error("Create Order Error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ======================================================
// CONFIRM ORDER BY USER (Unlock Bill & Update Status)
// ======================================================
router.put("/confirm/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const updatedOrder = await Order.findByIdAndUpdate(
      id,
      {
        status: "Confirmed",
        deletedByUser: false,
        confirmedAt: new Date(),
      },
      { returnDocument: 'after'}
    );

    if (!updatedOrder) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    res.json({
      success: true,
      message: "Order confirmed successfully and bill unlocked",
      order: updatedOrder,
    });
  } catch (error) {
    console.error("Confirm Order Error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ======================================================
// UPDATE CASES / PARCELS NUMBER (Admin sets this)
// ======================================================
router.put("/cases/:id", async (req, res) => {
  try {
    const value = Number(req.body.casesNumber);

    if (!Number.isInteger(value) || value < 0 || value > 9999) {
      return res.status(400).json({
        success: false,
        message: "casesNumber must be an integer between 0 and 9999",
      });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { casesNumber: value },
      { returnDocument: 'after', runValidators: true }
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cases number updated",
      order,
    });
  } catch (error) {
    console.error("Update cases error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ======================================================
// UPLOAD / UPDATE BILTY DETAILS + CLOUDINARY IMAGE
// ======================================================
router.put(
  "/bilty/:orderId",
  uploadBiltyMemory.single("biltyImage"),
  async (req, res) => {
    try {
      const { orderId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(orderId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid order ID",
        });
      }

      const transportName = req.body.transportName?.trim();
      const biltyNumber = req.body.biltyNumber?.trim();
      const dateInput = req.body.date;

      if (!transportName || !biltyNumber) {
        return res.status(400).json({
          success: false,
          message: "Transport name and bilty number are required",
        });
      }

      const order = await Order.findById(orderId);
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
        });
      }

      let imageUrl = order.bilty?.image || "";

      if (req.file) {
        const uploaded = await uploadBufferToCloudinary(
          req.file.buffer,
          "order_bilties"
        );
        imageUrl = uploaded.secure_url;
      }

      const parsedDate = dateInput ? new Date(dateInput) : new Date();

      order.bilty = {
        transportName,
        biltyNumber,
        date: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
        image: imageUrl,
      };

      await order.save();

      return res.status(200).json({
        success: true,
        message: "Bilty details saved successfully",
        bilty: order.bilty,
        order,
      });
    } catch (error) {
      console.error("Update Bilty Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Server Error: Unable to save bilty details",
      });
    }
  }
);

// ======================================================
// GET ALL ORDERS FOR ADMIN
// ======================================================
router.get(
  "/",
  getAllOrders ||
    (async (req, res) => {
      try {
        const orders = await Order.find().sort({ createdAt: -1 });
        res.json({ success: true, orders });
      } catch (error) {
        res.status(500).json({ success: false, message: error.message });
      }
    })
);

router.get("/all", async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    res.json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET USER SPECIFIC ACTIVE ORDERS (soft-deleted hide)
router.get("/user/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const orders = await Order.find({
      userId,
      deletedByUser: { $ne: true },
    }).sort({ createdAt: -1 });

    res.json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET SINGLE ORDER PDF INVOICE
router.get("/:orderId/pdf", downloadOrderPDF);

// GET SINGLE ORDER BY ID
router.get("/:id", getOrderById);

// UPDATE STATUS (General/Admin status update)
router.put("/:id", updateOrderStatus);

// ======================================================
// DELETE LOGIC
// ======================================================

// 1. USER SOFT DELETE (hide from user dashboard)
router.put("/user-delete/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const updatedOrder = await Order.findByIdAndUpdate(
      id,
      { deletedByUser: true },
      { returnDocument: 'after' }
    );

    if (!updatedOrder) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    res.json({
      success: true,
      message: "Order hidden from user dashboard",
      order: updatedOrder,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ======================================================
// UPLOAD / UPDATE BILTY DETAILS + CLOUDINARY IMAGE
// ======================================================
router.put(
  "/bilty/:orderId",
  uploadBiltyMemory.single("biltyImage"),
  async (req, res) => {
    try {
      const { orderId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(orderId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid order ID",
        });
      }

      const transportName = req.body.transportName?.trim();
      const biltyNumber = req.body.biltyNumber?.trim();
      const dateInput = req.body.date;
      const removeImage =
        req.body.removeImage === "true" || req.body.removeImage === true;

      if (!transportName || !biltyNumber) {
        return res.status(400).json({
          success: false,
          message: "Transport name and bilty number are required",
        });
      }

      const order = await Order.findById(orderId);
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
        });
      }

      let imageUrl = removeImage ? "" : order.bilty?.image || "";

      if (req.file) {
        const uploaded = await uploadBufferToCloudinary(
          req.file.buffer,
          "order_bilties"
        );
        imageUrl = uploaded.secure_url;
      }

      const parsedDate = dateInput ? new Date(dateInput) : new Date();

      order.bilty = {
        transportName,
        biltyNumber,
        date: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
        image: imageUrl,
      };

      order.markModified("bilty");
      await order.save();

      return res.status(200).json({
        success: true,
        message: "Bilty details saved successfully",
        bilty: order.bilty,
        order,
      });
    } catch (error) {
      console.error("Update Bilty Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Server Error: Unable to save bilty details",
      });
    }
  }
);

// ======================================================
// DELETE BILTY DETAILS FROM ORDER
// ======================================================
router.delete("/bilty/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID",
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    order.bilty = {
      transportName: "",
      biltyNumber: "",
      date: undefined,
      image: "",
    };

    order.markModified("bilty");
    await order.save();

    return res.status(200).json({
      success: true,
      message: "Bilty details deleted successfully",
      bilty: order.bilty,
      order,
    });
  } catch (error) {
    console.error("Delete Bilty Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Server Error: Unable to delete bilty details",
    });
  }
});
// 2. ADMIN HARD DELETE
router.delete("/:id", deleteOrder);
router.delete("/delete/:id", deleteOrder);

module.exports = router;
