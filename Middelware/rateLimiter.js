const Redis = require("ioredis");
const rateLimit = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");

let redisClient = null;

if (process.env.REDIS_URL) {
  const isTls = process.env.REDIS_URL.startsWith("rediss://");

  redisClient = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  });

  redisClient.on("connect", () => {
    console.log("Redis Connected");
  });

  redisClient.on("error", (err) => {
    console.error("Redis Error:", err.message);
  });
} else {
  console.log("REDIS_URL not found — using in-memory rate limit store");
}

// Helper: Redis available ho toh RedisStore, warna default MemoryStore
const getStore = (prefix) => {
  if (!redisClient) return undefined;

  return new RedisStore({
    sendCommand: (...args) => redisClient.call(...args),
    prefix: `pedwal:rl:${prefix}:`,
  });
};

// 1. Login & Register Limiter
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: getStore("auth"),
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});

// 2. Forgot Password Limiter
const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  store: getStore("forgot"),
  message: {
    success: false,
    message: "Too many password reset requests. Try again in 1 hour.",
  },
});

// 3. General API Limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 250,
  standardHeaders: true,
  legacyHeaders: false,
  store: getStore("api"),
  message: {
    success: false,
    message: "Too many requests from this IP, please slow down.",
  },
});

module.exports = {
  redisClient,
  authLimiter,
  forgotPasswordLimiter,
  apiLimiter,
};
