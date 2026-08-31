const express = require("express");
const { ethers } = require("ethers");
const authMiddleware = require("../middleware/authMiddleware");
const marketplaceArtifact = require("../contracts/ModelMarketplace.json");

const Model = require("../models/Model");
const Purchase = require("../models/Purchase");

const router = express.Router();

const getMarketplace = () => {
  const rpcUrl = process.env.BLOCKCHAIN_RPC_URL || process.env.RPC_URL || "http://127.0.0.1:8545";
  const address = process.env.CONTRACT_ADDRESS || marketplaceArtifact.address;
  if (!address) throw new Error("Marketplace contract address is not configured.");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  return { contract: new ethers.Contract(address, marketplaceArtifact.abi, provider), provider };
};

// GET /api/models — list all models with full server-side filtering
router.get("/", async (req, res) => {
  try {
    const { category, search, sort, minPrice, maxPrice, freeOnly, verifiedOnly } = req.query;
    let query = {};

    // Category filter
    if (category && category !== "All") {
      query.category = category;
    }

    // Search filter across model name, description, owner username, and tags
    if (search && search.trim() !== "") {
      const q = search.trim();
      query.$or = [
        { name: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
        { "owner.username": { $regex: q, $options: "i" } },
        { tags: { $regex: q, $options: "i" } },
      ];
    }

    // Free filter (price === 0)
    if (freeOnly === "true" || freeOnly === true) {
      query.price = 0;
    } else {
      // Price range filter
      if (minPrice !== undefined && minPrice !== "" && !isNaN(Number(minPrice))) {
        query.price = { ...query.price, $gte: Number(minPrice) };
      }
      if (maxPrice !== undefined && maxPrice !== "" && !isNaN(Number(maxPrice))) {
        query.price = { ...query.price, $lte: Number(maxPrice) };
      }
    }

    // Verified filter (verificationStatus === "verified")
    if (verifiedOnly === "true" || verifiedOnly === true) {
      query.verificationStatus = "verified";
    }

    let models = await Model.find(query);

    // Apply sorting
    if (sort === "price-asc") {
      models.sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (sort === "price-desc") {
      models.sort((a, b) => (b.price || 0) - (a.price || 0));
    } else if (sort === "popular") {
      models.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    } else if (sort === "rating" || sort === "trending") {
      models.sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0));
    } else {
      // Default: newest
      models.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    res.json({ models, total: models.length });
  } catch (err) {
    console.error("Error fetching models:", err.message);
    res.status(500).json({ error: "Failed to fetch models." });
  }
});

// GET /api/models/:id — single model
router.get("/:id", async (req, res) => {
  try {
    const model = await Model.findOne({ id: req.params.id });
    if (!model) return res.status(404).json({ error: "Model not found." });
    res.json(model);
  } catch (err) {
    console.error("Error fetching model:", err.message);
    res.status(500).json({ error: "Failed to fetch model." });
  }
});

// GET /api/models/:id/versions — return all versions in this model family
router.get("/:id/versions", async (req, res) => {
  try {
    const root = await Model.findOne({ id: req.params.id });
    if (!root) return res.status(404).json({ error: "Model not found." });

    const baseId = root.baseModelId || root.id;

    const versions = await Model.find({
      $or: [
        { id: baseId },
        { baseModelId: baseId },
        { parentModelId: baseId },
        { parentModelId: root.id },
        { id: root.id }
      ]
    }).sort({ createdAt: 1 });

    res.json({ versions });
  } catch (err) {
    console.error("Error fetching model versions:", err.message);
    res.status(500).json({ error: "Failed to fetch model versions." });
  }
});

// POST /api/models — create listing (protected)
// Includes blockchain listing verification before saving to MongoDB
router.post("/", authMiddleware, async (req, res) => {
  try {
    const {
      name,
      description,
      category,
      ipfsHash,
      price,
      txHash,
      contractModelId,
      tags,
      version,
      versionNotes,
      verificationStatus,
      verificationScore,
      modelHash,
      framework,
      modelFormat,
      verificationChecks,
      verificationWarnings,
    } = req.body;

    if (!name || !ipfsHash || !contractModelId || !txHash) {
      return res.status(400).json({
        error: "Name, IPFS hash, blockchain transaction, and contract model ID are required.",
      });
    }

    // ─── Blockchain Listing Verification ───────────────────────────────────────
    // Verify that the listing transaction actually occurred on the smart contract
    // before creating the MongoDB record.

    // 1. Validate txHash format
    if (!ethers.isHexString(txHash, 32)) {
      return res.status(400).json({ error: "Invalid blockchain transaction hash format." });
    }

    // 2. Get marketplace contract and provider
    const { contract: marketplace, provider } = getMarketplace();

    // 3. Fetch transaction receipt
    const receipt = await provider.getTransactionReceipt(txHash);
    if (!receipt) {
      return res.status(409).json({ error: "Blockchain transaction is not mined yet." });
    }

    // 4. Verify transaction was successful
    if (receipt.status !== 1) {
      return res.status(400).json({ error: "Blockchain transaction failed (status 0)." });
    }

    // 5. Verify transaction was sent to the expected ModelMarketplace contract
    if (receipt.to?.toLowerCase() !== marketplace.target.toLowerCase()) {
      return res.status(400).json({
        error: "Transaction was sent to an unrecognized marketplace contract.",
      });
    }

    // 6. Parse transaction logs to find ModelListed event
    const parsedEvents = receipt.logs
      .map((log) => {
        try {
          return marketplace.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const modelListedEvent = parsedEvents.find((parsed) => parsed.name === "ModelListed");
    if (!modelListedEvent) {
      return res.status(400).json({ error: "No ModelListed event found in transaction." });
    }

    // 7. Extract the actual on-chain model ID from the event
    const chainModelId = modelListedEvent.args.id.toString();

    // 8. Verify that submitted contractModelId matches the event model ID
    if (String(contractModelId) !== chainModelId) {
      return res.status(400).json({
        error: `Submitted contract model ID (${contractModelId}) does not match blockchain event ID (${chainModelId}).`,
      });
    }

    // 9. Verify the listing was performed by the expected creator (if wallet info available)
    const chainOwner = modelListedEvent.args.owner.toLowerCase();
    const transaction = await provider.getTransaction(txHash);
    const txSender = transaction.from.toLowerCase();

    // The event owner should be the transaction sender
    if (chainOwner !== txSender) {
      return res.status(400).json({
        error: "Transaction was not signed by the account that listed the model on-chain.",
      });
    }

    // If the user has a connected wallet, verify it matches the listing creator
    if (req.user.walletAddress) {
      const userWallet = req.user.walletAddress.toLowerCase();
      if (chainOwner !== userWallet) {
        return res.status(403).json({
          error: "Model was listed from a different wallet than your connected wallet.",
        });
      }
    }

    // ─── All blockchain verification passed. Save model to MongoDB. ────────────

    const newModel = new Model({
      id: Date.now().toString(),
      name,
      description: description || "",
      category: category || "General",
      owner: { id: req.user.id, username: req.user.username, email: req.user.email },
      ownerWallet: chainOwner || req.user.walletAddress || null, // Use verified chain owner
      ipfsHash,
      price: parseFloat(price) || 0,
      blockchainTxHash: txHash,
      contractModelId: chainModelId, // Use verified chain model ID
      purchases: [],
      createdAt: new Date(),
      downloads: 0,
      rating: (Math.random() * 1.5 + 3.5).toFixed(1),
      tags: tags || [],
      version: version || "1.0",
      versionNotes: versionNotes || "Initial release",
      baseModelId: null,
      parentModelId: null,
      verificationStatus: verificationStatus || "unverified",
      verificationScore: Number.isFinite(Number(verificationScore)) ? Number(verificationScore) : 0,
      modelHash: modelHash || null,
      framework: framework || "Unknown",
      modelFormat: modelFormat || "Unknown",
      verificationChecks: verificationChecks || null,
      verificationWarnings: verificationWarnings || [],
    });

    await newModel.save();
    res.status(201).json({ message: "Model listed successfully!", model: newModel });
  } catch (err) {
    console.error("Error creating model:", err.message);
    res.status(500).json({ error: "Failed to create model listing." });
  }
});

// POST /api/models/:id/versions — create a new immutable version (owner only)
router.post("/:id/versions", authMiddleware, async (req, res) => {
  try {
    const parent = await Model.findOne({ id: req.params.id });
    if (!parent) return res.status(404).json({ error: "Parent model not found." });
    if (parent.owner.id !== req.user.id)
      return res.status(403).json({ error: "Only the model owner can publish a new version." });

    const {
      ipfsHash,
      price,
      txHash,
      contractModelId,
      version,
      versionNotes,
      tags,
      verificationStatus,
      verificationScore,
      modelHash,
      framework,
      modelFormat,
      verificationChecks,
      verificationWarnings,
    } = req.body;

    if (!ipfsHash || !modelHash || !version)
      return res.status(400).json({ error: "Version, IPFS hash, and model hash are required." });

    const newVersion = new Model({
      ...parent.toObject(),
      _id: undefined, // Let MongoDB generate new _id
      id: Date.now().toString(),
      ipfsHash,
      price: parseFloat(price) || 0,
      blockchainTxHash: txHash || null,
      contractModelId: contractModelId || null,
      purchases: [],
      downloads: 0,
      rating: "0.0",
      createdAt: new Date(),
      tags: tags || parent.tags || [],
      version,
      parentModelId: parent.id,
      baseModelId: parent.baseModelId || parent.id,
      versionNotes: versionNotes || "",
      previousHash: parent.modelHash || null,
      verificationStatus: verificationStatus || "unverified",
      verificationScore: Number.isFinite(Number(verificationScore)) ? Number(verificationScore) : 0,
      modelHash,
      framework: framework || "Unknown",
      modelFormat: modelFormat || "Unknown",
      verificationChecks: verificationChecks || null,
      verificationWarnings: verificationWarnings || [],
    });

    await newVersion.save();
    res.status(201).json({ message: "Model version published successfully!", model: newVersion });
  } catch (err) {
    console.error("Error publishing version:", err.message);
    res.status(500).json({ error: "Failed to publish model version." });
  }
});

// POST /api/models/:id/purchase — verify an on-chain purchase before granting access
router.post("/:id/purchase", authMiddleware, async (req, res) => {
  try {
    const { txHash, walletAddress } = req.body;
    if (!txHash || !ethers.isHexString(txHash, 32)) {
      return res.status(400).json({ error: "A confirmed blockchain transaction hash is required." });
    }
    if (!walletAddress || !ethers.isAddress(walletAddress)) {
      return res.status(400).json({ error: "A valid connected wallet address is required." });
    }

    const model = await Model.findOne({ id: req.params.id });
    if (!model) return res.status(404).json({ error: "Model not found." });

    if (!model.contractModelId) {
      return res.status(409).json({
        error: "This listing has no blockchain model ID and cannot accept verified purchases.",
      });
    }

    // Check if purchase already verified
    const existingPurchase = await Purchase.findOne({ transactionHash: txHash });
    if (existingPurchase && existingPurchase.verificationStatus === "verified") {
      return res.json({ message: "Purchase already verified.", hasAccess: true });
    }

    const { contract: marketplace, provider } = getMarketplace();
    const receipt = await provider.getTransactionReceipt(txHash);
    if (!receipt) return res.status(409).json({ error: "Transaction is not mined yet." });
    if (receipt.status !== 1) return res.status(400).json({ error: "Blockchain transaction failed." });
    if (receipt.to?.toLowerCase() !== marketplace.target.toLowerCase()) {
      return res.status(400).json({
        error: "Transaction was sent to an unrecognized marketplace contract.",
      });
    }

    const parsedEvents = receipt.logs
      .map((log) => {
        try {
          return marketplace.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const event = parsedEvents.find((parsed) => parsed.name === "ModelPurchased" || parsed.name === "NeuralPurchase");
    if (!event) return res.status(400).json({ error: "No marketplace purchase event found in transaction." });

    const chainModelId = event.args.id.toString();
    const chainBuyer = event.args.buyer.toLowerCase();
    const transaction = await provider.getTransaction(txHash);

    if (
      chainModelId !== String(model.contractModelId) ||
      chainBuyer !== transaction.from.toLowerCase() ||
      chainBuyer !== walletAddress.toLowerCase()
    ) {
      return res.status(400).json({ error: "Transaction does not match this model or buyer." });
    }

    if (event.name === "ModelPurchased") {
      const expectedPrice = ethers.parseEther(String(Number(model.price) || 0));
      if (event.args.price < expectedPrice)
        return res.status(400).json({ error: "Verified payment is below the listed model price." });
    } else {
      const expectedTokens = BigInt(Math.round((Number(model.price) || 0) * 1000)) * 10n ** 18n;
      if (event.args.tokenAmount < expectedTokens)
        return res.status(400).json({ error: "Verified NEURAL payment is below the listed model price." });
    }

    const chainModel = await marketplace.getModel(chainModelId);
    if (chainModel[5] !== model.ipfsHash || chainModel[6] !== model.modelHash) {
      return res.status(400).json({ error: "Blockchain model metadata does not match this listing." });
    }

    // Record purchase in MongoDB
    const newPurchase = new Purchase({
      id: Date.now().toString(),
      modelId: model.id,
      contractModelId: model.contractModelId,
      buyerUserId: req.user.id,
      buyerWallet: chainBuyer,
      sellerWallet: model.owner?.id || model.ownerWallet,
      paymentMethod: event.name === "NeuralPurchase" ? "NEURAL" : "ETH",
      paymentAmount: (event.args.price || event.args.tokenAmount).toString(),
      transactionHash: txHash,
      verificationStatus: "verified",
      verificationTime: new Date(),
      ipfsCID: model.ipfsHash,
      modelHash: model.modelHash,
      createdAt: new Date(),
    });

    await newPurchase.save();

    // Update model purchases array and downloads
    if (!model.purchases.includes(req.user.id)) {
      model.purchases.push(req.user.id);
      model.downloads++;
      await model.save();
    }

    res.json({
      message: "Blockchain purchase verified and recorded.",
      hasAccess: true,
      txHash,
      buyer: chainBuyer,
    });
  } catch (err) {
    console.error("Purchase verification error:", err.message);
    res.status(500).json({ error: "Failed to record purchase." });
  }
});

// GET /api/models/:id/access — check access (protected)
router.get("/:id/access", authMiddleware, async (req, res) => {
  try {
    const model = await Model.findOne({ id: req.params.id });
    if (!model) return res.status(404).json({ error: "Model not found." });

    const isOwner = model.owner.id === req.user.id;
    const verifiedPurchase = await Purchase.findOne({
      modelId: model.id,
      buyerUserId: req.user.id,
      verificationStatus: "verified",
    });
    const hasPurchased = Boolean(verifiedPurchase) || model.purchases.includes(req.user.id);
    const isFree = model.price === 0;
    const hasAccess = isOwner || hasPurchased || isFree;

    res.json({
      hasAccess,
      isOwner,
      hasPurchased,
      isFree,
      ipfsHash: hasAccess ? model.ipfsHash : null,
    });
  } catch (err) {
    console.error("Error checking access:", err.message);
    res.status(500).json({ error: "Failed to check access." });
  }
});

module.exports = router;
