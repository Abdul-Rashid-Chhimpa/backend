import rateLimit from "express-rate-limit";

// 1. Strict Limiter: Login, Register & Forgot Password ke liye
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 15 min mein max 5 failed/total attempts per IP
  standardHeaders: true, // RateLimit-* headers bhejta hai
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Sahi login hone par count nahi badhega
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});

// 2. Forgot Password / OTP Limiter (Spam rokne ke liye)
export const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 1 ghante mein max 3 reset emails
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password reset requests. Try again in 1 hour.",
  },
});

// 3. General API Limiter: Products, Orders, Cart, etc.
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // 15 min mein 200 requests per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests from this IP, please slow down.",
  },
});
