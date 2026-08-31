const express = require("express");
const multer = require("multer");
const axios = require("axios");
const FormData = require("form-data");
const authMiddleware = require("../middleware/authMiddleware");
const { verifyModelFile } = require("../services/modelVerification");

const router = express.Router();
// 100MB file size limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Middleware to capture multer errors (e.g. file size exceeded)
const handleUpload = (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ success: false, error: "File size exceeds the 100MB limit." });
      }
      return res.status(400).json({ success: false, error: `Upload error: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
    next();
  });
};

// POST /api/ipfs/upload — upload file to IPFS via Pinata
router.post("/upload", authMiddleware, handleUpload, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: "No file uploaded." });
    }

    // Step 5: Security & Model File Validation
    const verification = verifyModelFile(req.file);
    if (verification.verificationStatus === "rejected") {
      return res.status(422).json({
        success: false,
        error: `Model verification failed: ${verification.warnings.join(" ") || "Rejected format or security risk."}`,
        verification,
      });
    }

    const PINATA_JWT = process.env.PINATA_JWT ? process.env.PINATA_JWT.trim() : "";
    const isMissingConfig =
      !PINATA_JWT ||
      PINATA_JWT === "your_pinata_jwt_token_here" ||
      PINATA_JWT === "<pinata-jwt-for-real-ipfs>";

    // Step 3: Check Pinata configuration — DO NOT generate a fake CID
    if (isMissingConfig) {
      console.warn("⚠️ IPFS upload rejected: PINATA_JWT is not configured.");
      return res.status(503).json({
        success: false,
        error: "IPFS is not configured. Add PINATA_JWT to enable real IPFS uploads.",
        code: "IPFS_NOT_CONFIGURED",
      });
    }

    // Step 2: Real Pinata API Upload
    const formData = new FormData();
    formData.append("file", req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
    });
    formData.append("pinataMetadata", JSON.stringify({ name: req.file.originalname }));
    formData.append("pinataOptions", JSON.stringify({ cidVersion: 0 }));

    const response = await axios.post(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      formData,
      {
        maxBodyLength: Infinity,
        headers: { ...formData.getHeaders(), Authorization: `Bearer ${PINATA_JWT}` },
      }
    );

    if (!response.data || !response.data.IpfsHash) {
      return res.status(502).json({
        success: false,
        error: "IPFS upload failed. Invalid response from Pinata service.",
      });
    }

    const ipfsHash = response.data.IpfsHash;
    res.json({
      success: true,
      ipfsHash,
      ipfsUrl: `https://gateway.pinata.cloud/ipfs/${ipfsHash}`,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      verification,
    });
  } catch (err) {
    // Step 4: Handle Pinata upload failure without leaking secrets
    console.error("IPFS Pinata Upload Failure:", err.response?.data?.error || err.message);
    const status = err.response?.status || 502;
    res.status(status).json({
      success: false,
      error: "IPFS upload failed. The model was not published.",
      details: err.response?.data?.error?.details || err.message,
    });
  }
});

module.exports = router;

