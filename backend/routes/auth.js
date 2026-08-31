const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../models/User");

const router = express.Router();

// POST /api/auth/register
router.post("/register", async (req, res) => {
  try {
    const { username, email, password, walletAddress } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ error: "Username, email, and password are required." });
    }

    // Username must contain at least one letter
    if (!/[a-zA-Z]/.test(username)) {
      return res.status(400).json({ error: "Username must contain at least one letter (cannot be only numbers)." });
    }

    // Email must be a Gmail address with at least one letter in the local part
    if (!email.toLowerCase().endsWith("@gmail.com")) {
      return res.status(400).json({ error: "Email must be a valid Gmail address (e.g. yourname@gmail.com)." });
    }
    const localPart = email.split("@")[0];
    if (!/[a-zA-Z]/.test(localPart)) {
      return res.status(400).json({ error: "Email local part must contain letters, not only numbers." });
    }

    // Check if email already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ error: "Email already registered." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = new User({
      id: Date.now().toString(),
      username,
      email,
      passwordHash: hashedPassword,
      walletAddress: walletAddress || null,
      role: "buyer",
      isSellerVerified: false,
      createdAt: new Date(),
    });

    await newUser.save();

    const token = jwt.sign(
      { id: newUser.id, username, email },
      process.env.JWT_SECRET || "fallback_secret",
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Registration successful!",
      token,
      user: { id: newUser.id, username, email, walletAddress: newUser.walletAddress },
    });
  } catch (err) {
    console.error("Registration error:", err.message);
    res.status(500).json({ error: "Server error during registration." });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    // Email must be a Gmail address with at least one letter in the local part
    if (!email.toLowerCase().endsWith("@gmail.com")) {
      return res.status(400).json({ error: "Email must be a valid Gmail address (e.g. yourname@gmail.com)." });
    }
    const localPart = email.split("@")[0];
    if (!/[a-zA-Z]/.test(localPart)) {
      return res.status(400).json({ error: "Email local part must contain letters, not only numbers." });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: "Invalid credentials." });

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return res.status(401).json({ error: "Invalid credentials." });

    const token = jwt.sign(
      { id: user.id, username: user.username, email: user.email },
      process.env.JWT_SECRET || "fallback_secret",
      { expiresIn: "7d" }
    );

    res.json({
      message: "Login successful!",
      token,
      user: { id: user.id, username: user.username, email: user.email, walletAddress: user.walletAddress },
    });
  } catch (err) {
    console.error("Login error:", err.message);
    res.status(500).json({ error: "Server error during login." });
  }
});

module.exports = router;
