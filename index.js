const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const rateLimit = require("express-rate-limit");
const Redis = require("ioredis");
const { RedisStore } = require("rate-limit-redis");
const Order = require("./Models/orderdetails");

const app = express();
app.set("trust proxy", 1); // Render proxy ke peeche

function normalizeRedisUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  let cleaned = rawUrl.trim().replace(/^["']|["']$/g, "");

  // Agar galti se "redis-cli ... -u redis://..." paste ho gaya ho toh URL nikal lein
  const match = cleaned.match(/(rediss?:\/\/[^\s"']+)/i);
  if (match) {
    cleaned = match[1];
  }

  // Upstash TLS ke liye rediss:// ensure karein
  if (cleaned.startsWith("redis://") && cleaned.includes("upstash.io")) {
    cleaned = "rediss://" + cleaned.slice("redis://".length);
  }

  try {
    new URL(cleaned);
    return cleaned;
  } catch {
    console.error("Invalid REDIS_URL format. Falling back to memory store.");
    return "";
  }
}

// Redis Setup (with automatic memory fallback if REDIS_URL is missing/invalid)
let redisClient = null;
const redisUrl = normalizeRedisUrl(process.env.REDIS_URL);

if (redisUrl) {
  const isTls = redisUrl.startsWith("rediss://");

  redisClient = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    connectTimeout: 10000,
    keepAlive: 10000,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  });

  redisClient.on("connect", () => {
    console.log("Redis Connected");
  });

  redisClient.on("ready", () => {
    console.log("Redis Ready");
  });

  redisClient.on("error", (err) => {
    console.error("Redis Connection Error:", err.message);
  });
}

const getStore = (prefix) => {
  if (!redisClient) return undefined;

  return new RedisStore({
    sendCommand: (...args) => redisClient.call(...args),
    prefix: `pedwal:rl:${prefix}:`,
  });
};

// Redis Cache Helpers
const PRODUCTS_CACHE_PREFIX = "pedwal:cache:products:";
const PRODUCTS_CACHE_TTL_SEC = 300; // 5 minutes

async function getCache(key) {
  if (!redisClient) return null;
  try {
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error("Redis GET error:", err.message);
    return null;
  }
}

async function setCache(key, value, ttlSeconds = PRODUCTS_CACHE_TTL_SEC) {
  if (!redisClient) return;
  try {
    await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (err) {
    console.error("Redis SET error:", err.message);
  }
}

async function clearProductCache() {
  if (!redisClient) return;
  try {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await redisClient.scan(
        cursor,
        "MATCH",
        `${PRODUCTS_CACHE_PREFIX}*`,
        "COUNT",
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redisClient.del(...keys);
      }
    } while (cursor !== "0");
  } catch (err) {
    console.error("Redis cache clear error:", err.message);
  }
}

// GET /api/products ke liye Cache Middleware + Write Invalidation
const productsCacheAndSyncMiddleware = async (req, res, next) => {
  if (!redisClient) return next();

  // Jab product create / update / delete ho toh cached listings clear karein
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        clearProductCache();
      }
    });
    return next();
  }

  if (req.method !== "GET") return next();

  const cacheKey = `${PRODUCTS_CACHE_PREFIX}${req.originalUrl}`;
  const cachedData = await getCache(cacheKey);

  if (cachedData) {
    res.setHeader("X-Cache", "HIT");
    return res.status(200).json(cachedData);
  }

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300 && body) {
      setCache(cacheKey, body, PRODUCTS_CACHE_TTL_SEC);
    }
    res.setHeader("X-Cache", "MISS");
    return originalJson(body);
  };

  next();
};

// Rate Limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 15 min mein max 5 attempts per IP
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: getStore("auth"),
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 1 ghante mein max 3 requests
  standardHeaders: true,
  legacyHeaders: false,
  store: getStore("forgot"),
  message: {
    success: false,
    message: "Too many password reset requests. Try again in 1 hour.",
  },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 250, // 15 min mein max 250 API requests per IP
  standardHeaders: true,
  legacyHeaders: false,
  store: getStore("api"),
  message: {
    success: false,
    message: "Too many requests from this IP, please slow down.",
  },
});

// Import Routes
const userRoutes = require("./Routers/userRoutes");
const settingsRoutes = require("./Routers/settingsRoutes");
const categoryRoutes = require("./Routers/categoryRoutes");
const analyticsRoutes = require("./Routers/analyticsRoutes");
const paymentRoutes = require("./Routers/paymentRoutes");
const bannerRoutes = require("./Routers/bannerRoutes");
const authRoutes = require("./Routers/authRoutes");
const productRoutes = require("./Routers/Router");
const orderRoutes = require("./Routers/orderRoutes");
const ProductRoutes = require("./Routers/productRoutes");

// Upload Folder Creation
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// CORS
const allowedOrigins = [
  "https://www.pedwal.in",
  "https://pedwal.in",
  "http://localhost:5173",
  "http://localhost:3000",
  "https://pedwal-life-creation.vercel.app"
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-user-id"],
  })
);

// JSON parser + raw body save (Cashfree webhook signature verify ke liye)
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  })
);
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(uploadsDir));

// Health / Test Routes (rate limit se bahar taaki uptime check smoothly chale)
app.get("/", (req, res) => {
  res.json({ success: true, message: "API Running" });
});
app.get("/health", (req, res) => {
  res.status(200).send("Server is active");
});

// Specific Auth Rate Limits (generic /api limiter se pehle)
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/forgot-password", forgotPasswordLimiter);

// General API Rate Limiter
app.use("/api", apiLimiter);

// Mount Routes (specific routes pehle, generic "/api" wale baad me)
app.use("/api/banners", bannerRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/products", productsCacheAndSyncMiddleware, productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/users", userRoutes);
app.use("/api", userRoutes);
app.use("/api", settingsRoutes);
app.use("/api", categoryRoutes);
app.use("/api/products", productsCacheAndSyncMiddleware, ProductRoutes);

// Error handler (multer / cors / rate-limit errors yahan aayenge)
app.use((err, req, res, next) => {
  console.error(err.message);
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ message: "Image 5MB se chhoti honi chahiye" });
  }
  res.status(err.status || 400).json({ message: err.message || "Something went wrong" });
});

// MongoDB Connection, phir server start
const PORT = process.env.PORT || 8080;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB Connected");
    app.listen(PORT, () => console.log(`Server Running On Port ${PORT}`));
  })
  .catch((err) => {
    console.log("MongoDB Connection Error:", err);
    process.exit(1);
  });
