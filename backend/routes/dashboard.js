const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const { toDisplayPaymentAmount } = require("../utils/paymentAmount");

const Model = require("../models/Model");
const User = require("../models/User");
const Purchase = require("../models/Purchase");
const Review = require("../models/Review");

const router = express.Router();

function accumulatePurchaseAmounts(purchase, totals, modelSalesMap) {
  const amount = toDisplayPaymentAmount(purchase.paymentAmount, purchase.paymentMethod);
  if (purchase.buyerWallet) totals.uniqueBuyers.add(purchase.buyerWallet.toLowerCase());

  if (!modelSalesMap[purchase.modelId]) {
    modelSalesMap[purchase.modelId] = { salesCount: 0, ethRevenue: 0, neuralRevenue: 0 };
  }
  modelSalesMap[purchase.modelId].salesCount += 1;

  if (purchase.paymentMethod === "ETH") {
    totals.ethRevenue += amount;
    modelSalesMap[purchase.modelId].ethRevenue += amount;
  } else if (purchase.paymentMethod === "NEURAL") {
    totals.neuralRevenue += amount;
    modelSalesMap[purchase.modelId].neuralRevenue += amount;
  }
}

function applyRoyaltySplit(grossAmount) {
  const creatorShare = grossAmount * CREATOR_ROYALTY_RATE;
  const platformShare = grossAmount * (1 - CREATOR_ROYALTY_RATE);
  return { creatorShare, platformShare };
}

// Creator royalty: 10% to creator, 90% to platform
const CREATOR_ROYALTY_RATE = 0.1;

// GET /api/dashboard/platform-stats — platform-wide statistics
router.get("/platform-stats", async (req, res) => {
  try {
    const totalModels = await Model.countDocuments();
    const purchases = await Purchase.find({ verificationStatus: "verified" });
    const usersCount = await User.countDocuments();

    let totalRevenue = 0;
    let ethRevenue = 0;
    let neuralRevenue = 0;

    purchases.forEach((purchase) => {
      const amount = Number(purchase.paymentAmount) || 0;
      totalRevenue += amount;
      if (purchase.paymentMethod === "ETH") {
        ethRevenue += amount;
      } else if (purchase.paymentMethod === "NEURAL") {
        neuralRevenue += amount;
      }
    });

    res.json({
      totalModels,
      modelsSold: purchases.length,
      verifiedTransactions: purchases.length,
      transactions: purchases.length,
      activeUsers: usersCount,
      totalRevenue,
      ethRevenue,
      neuralRevenue,
      creatorRoyalties: totalRevenue * CREATOR_ROYALTY_RATE,
      platformRevenue: totalRevenue * (1 - CREATOR_ROYALTY_RATE),
      totalValueLocked: null, // TVL is not applicable for non-liquidity marketplace architecture
    });
  } catch (err) {
    console.error("Error fetching platform stats:", err.message);
    res.status(500).json({ error: "Failed to fetch platform statistics." });
  }
});

// GET /api/dashboard — creator dashboard
router.get("/", authMiddleware, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id }).select("-passwordHash");
    const myModels = await Model.find({ "owner.id": req.user.id });

    // Verified purchases made by the authenticated user (Purchased tab)
    const userPurchases = await Purchase.find({
      buyerUserId: req.user.id,
      verificationStatus: "verified",
    }).sort({ createdAt: -1 });

    const purchasedModelIds = [...new Set(userPurchases.map((p) => p.modelId))];
    const purchasedModelDocs = purchasedModelIds.length
      ? await Model.find({ id: { $in: purchasedModelIds } })
      : [];
    const purchasedModelById = Object.fromEntries(purchasedModelDocs.map((m) => [m.id, m]));

    const purchasedModels = userPurchases
      .map((purchase) => {
        const model = purchasedModelById[purchase.modelId];
        if (!model) return null;

        const paymentAmountDisplay = toDisplayPaymentAmount(
          purchase.paymentAmount,
          purchase.paymentMethod
        );

        return {
          id: model.id,
          name: model.name,
          category: model.category,
          creator: model.owner?.username || "Unknown",
          paymentMethod: purchase.paymentMethod,
          paymentAmountDisplay,
          purchaseDate: purchase.createdAt,
          transactionHash: purchase.transactionHash || null,
          verificationStatus: purchase.verificationStatus,
        };
      })
      .filter(Boolean);

    // Get verified purchases for creator's models
    const myModelIds = myModels.map((m) => m.id);
    const myPurchases = await Purchase.find({
      modelId: { $in: myModelIds },
      verificationStatus: "verified",
    });

    // Get reviews for creator's models
    const myReviews = await Review.find({
      modelId: { $in: myModelIds },
      verifiedPurchase: true,
    });

    const totals = { ethRevenue: 0, neuralRevenue: 0, uniqueBuyers: new Set() };
    const modelSalesMap = {};

    myPurchases.forEach((purchase) => {
      accumulatePurchaseAmounts(purchase, totals, modelSalesMap);
    });

    const { ethRevenue, neuralRevenue, uniqueBuyers } = totals;

    const ethRoyalty = applyRoyaltySplit(ethRevenue);
    const neuralRoyalty = applyRoyaltySplit(neuralRevenue);

    const creatorRoyaltyRevenue = ethRoyalty.creatorShare;
    const neuralCreatorRoyalty = neuralRoyalty.creatorShare;
    const totalReviews = myReviews.length;
    const averageRating =
      totalReviews > 0
        ? Number((myReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / totalReviews).toFixed(1))
        : 0;

    const verifiedModelsCount = myModels.filter((m) => m.verificationStatus === "verified").length;
    const blockchainListedCount = myModels.filter((m) => Boolean(m.contractModelId)).length;
    const legacyModelsCount = myModels.filter((m) => !m.contractModelId).length;

    let legacyRecordedDownloads = 0;
    let blockchainRecordedDownloads = 0;
    myModels.forEach((m) => {
      const count = Number(m.downloads) || 0;
      if (m.contractModelId) {
        blockchainRecordedDownloads += count;
      } else {
        legacyRecordedDownloads += count;
      }
    });
    const totalDownloads = legacyRecordedDownloads + blockchainRecordedDownloads;

    const stats = {
      modelCount: myModels.length,
      verifiedModelsCount,
      blockchainListedCount,
      legacyModelsCount,
      verifiedSales: myPurchases.length,
      ethSales: myPurchases.filter((p) => p.paymentMethod === "ETH").length,
      neuralSales: myPurchases.filter((p) => p.paymentMethod === "NEURAL").length,
      ethRevenue,
      neuralRevenue,
      creatorRoyaltyRevenue,
      neuralCreatorRoyalty,
      ethPlatformShare: ethRoyalty.platformShare,
      neuralPlatformShare: neuralRoyalty.platformShare,
      uniqueBuyers: uniqueBuyers.size,
      reviewsCount: totalReviews,
      averageRating,
      totalDownloads,
      legacyRecordedDownloads,
      blockchainRecordedDownloads,
      walletAddress: user?.walletAddress || null,
      username: user?.username || req.user.username,
    };

    // Attach verified metrics to myModels array
    const modelsWithMetrics = myModels.map((m) => {
      const salesInfo = modelSalesMap[m.id] || { salesCount: 0, ethRevenue: 0, neuralRevenue: 0 };
      const modelEthRoyalty = applyRoyaltySplit(salesInfo.ethRevenue);
      const modelNeuralRoyalty = applyRoyaltySplit(salesInfo.neuralRevenue);
      return {
        ...m.toObject(),
        verifiedSales: salesInfo.salesCount,
        verifiedEthRevenue: salesInfo.ethRevenue,
        verifiedNeuralRevenue: salesInfo.neuralRevenue,
        ethCreatorRoyalty: modelEthRoyalty.creatorShare,
        neuralCreatorRoyalty: modelNeuralRoyalty.creatorShare,
        ethRevenue: salesInfo.ethRevenue,
        neuralRevenue: salesInfo.neuralRevenue,
        isBlockchainListed: Boolean(m.contractModelId),
        isLegacyListing: !m.contractModelId,
        downloadSource: m.contractModelId ? "blockchain_listing" : "legacy_database",
      };
    });

    res.json({
      stats,
      myModels: modelsWithMetrics,
      purchasedModels,
    });
  } catch (err) {
    console.error("Error fetching dashboard:", err.message);
    res.status(500).json({ error: "Failed to fetch dashboard data." });
  }
});

module.exports = router;
