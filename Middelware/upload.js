// const multer = require("multer");
// const cloudinary = require("../Config/cloudinary");
// const { CloudinaryStorage } = require("multer-storage-cloudinary");

// const storage = new CloudinaryStorage({
//   cloudinary,
//   params: {
//     folder: "Pedwal",
//     allowed_formats: ["jpg", "jpeg", "png", "webp"],
//   },
// });

// const upload = multer({
//   storage,
// });

// module.exports = upload;
const multer = require("multer");
const cloudinary = require("../Config/cloudinary");

const memoryStorage = multer.memoryStorage();

const upload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per file
  },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, JPEG, PNG, and WEBP images are allowed"));
    }
  },
});

const uploadBufferToCloudinary = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder || "Pedwal",
        resource_type: "image",
        ...options,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

// Route controllers mein file aane par automatically Cloudinary par upload karne ke liye helper middleware
const pushFilesToCloudinary = (folder = "Pedwal") => async (req, res, next) => {
  try {
    if (req.file && req.file.buffer) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, { folder });
      req.file.path = uploaded.secure_url;
      req.file.url = uploaded.secure_url;
      req.file.public_id = uploaded.public_id;
    }

    if (Array.isArray(req.files) && req.files.length > 0) {
      for (const f of req.files) {
        if (f && f.buffer) {
          const uploaded = await uploadBufferToCloudinary(f.buffer, { folder });
          f.path = uploaded.secure_url;
          f.url = uploaded.secure_url;
          f.public_id = uploaded.public_id;
        }
      }
    } else if (req.files && typeof req.files === "object") {
      for (const fieldName of Object.keys(req.files)) {
        const list = req.files[fieldName] || [];
        for (const f of list) {
          if (f && f.buffer) {
            const uploaded = await uploadBufferToCloudinary(f.buffer, { folder });
            f.path = uploaded.secure_url;
            f.url = uploaded.secure_url;
            f.public_id = uploaded.public_id;
          }
        }
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = upload;
module.exports.uploadBufferToCloudinary = uploadBufferToCloudinary;
module.exports.pushFilesToCloudinary = pushFilesToCloudinary;
