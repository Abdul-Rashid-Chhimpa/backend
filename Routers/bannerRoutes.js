const express = require("express");
const multer = require("multer");
const router = express.Router();

const bannerController = require("../Controllers/bannerController");
const {
  getBanners,
  createBanner,
  updateBanner,
  deleteBanner,
} = bannerController;

// NEW: multer-storage-cloudinary@2.2.1 default-exports a plain function,
// not a "CloudinaryStorage" class — so no destructuring and no "new".
const cloudinaryStorage = require("multer-storage-cloudinary");
const cloudinary = require("../Config/cloudinary");

// Authentication middleware
const authModule = require("../Middelware/authMiddleware");

const verifyToken =
  typeof authModule === "function"
    ? authModule
    : authModule.verifyToken ||
      authModule.protect ||
      authModule.authMiddleware;

// Admin authorization
const isAdmin = (req, res, next) => {
  if (req.user && (req.user.role === "admin" || req.user.isAdmin === true)) {
    return next();
  }

  return res.status(403).json({
    message: "Admin access only",
  });
};

// Cloudinary storage configuration
// NOTE: v2.2.1's options are flat (not nested under "params"), and the
// key is "allowedFormats" (camelCase), not "allowed_formats".
const storage = cloudinaryStorage({
  cloudinary,
  folder: "banners",
  allowedFormats: ["jpg", "jpeg", "png", "webp"],
  filename: (req, file, cb) => {
    const safeName = String(file.originalname || "banner")
      .replace(/\.[^/.]+$/, "") // strip original extension, Cloudinary adds its own
      .replace(/[^a-zA-Z0-9_-]/g, "_");
    cb(undefined, `${Date.now()}-${safeName}`);
  },
});

// Multer configuration
const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files allowed"));
    }
  },
});

// Validate handlers
const handlers = {
  verifyToken,
  isAdmin,
  getBanners,
  createBanner,
  updateBanner,
  deleteBanner,
};

Object.entries(handlers).forEach(([name, fn]) => {
  if (typeof fn !== "function") {
    throw new Error(
      `bannerRoutes: "${name}" is ${typeof fn}, function hona chahiye.`
    );
  }
});

// Routes
router.get("/", getBanners);

router.post(
  "/",
  verifyToken,
  isAdmin,
  upload.single("image"),
  createBanner
);

router.put(
  "/:id",
  verifyToken,
  isAdmin,
  upload.single("image"),
  updateBanner
);

router.delete(
  "/:id",
  verifyToken,
  isAdmin,
  deleteBanner
);

module.exports = router;
