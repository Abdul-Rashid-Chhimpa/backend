const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();

// 1. Correct middleware destructuring import
// Check karein ki folder ka naam "Middelware" h ya "middleware"
const { protect } = require("../Middelware/authMiddleware");

// 2. Controllers Import
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  updateProfile,
} = require("../Controllers/authController");

// 3. Rate Limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 15 min mein max 5 attempts per IP
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 1 ghante mein max 3 reset requests
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password reset requests. Try again in 1 hour.",
  },
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 15 min mein max 5 reset attempts
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password reset attempts. Please try again later.",
  },
});

// Routes Definition
router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password/:token", resetPasswordLimiter, resetPassword);

// Profile Update Route (Protected with 'protect' function)
router.put("/profile", protect, updateProfile);

module.exports = router;
