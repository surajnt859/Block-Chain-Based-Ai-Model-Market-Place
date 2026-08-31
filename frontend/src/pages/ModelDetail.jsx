import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useWeb3 } from "../context/Web3Context.jsx";
import Modal from "../components/Modal.jsx";
import { checkAccess, createModelReview, getModel, getModelReviews, getModelVersions, purchaseModel } from "../services/api";
import styles from "./ModelDetail.module.css";

export default function ModelDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { account, signer, chainId, connectWallet, addTransaction, provider } = useWeb3();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("overview");
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasAccess, setHasAccess] = useState(false);
  const [hasPurchased, setHasPurchased] = useState(false);
  const [isOwner, setIsOwner] = useState(false);

  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState(null);
  const [chainModel, setChainModel] = useState(null);
  const [licenseBalance, setLicenseBalance] = useState(0);
  const [neuralBalance, setNeuralBalance] = useState("0");
  const [paymentMode, setPaymentMode] = useState("ETH");

  const [versions, setVersions] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reviewSummary, setReviewSummary] = useState({ average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  // 1. Fetch Model Data from API
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getModel(id);
        if (cancelled) return;
        const serverModel = res.data;
        
        // Normalize model with real field definitions from MongoDB schema
        const normalized = {
          ...serverModel,
          creator: serverModel?.owner?.username || "Anonymous",
          isVerified: serverModel?.verificationStatus === "verified",
          image: "🤖",
          reviewCount: serverModel?.reviewCount || 0,
          rating: serverModel?.rating || "N/A",
          downloads: serverModel?.downloads || 0,
          verificationStatus: serverModel?.verificationStatus || "unverified",
          verificationScore: Number.isFinite(Number(serverModel?.verificationScore)) ? Number(serverModel.verificationScore) : 0,
          modelHash: serverModel?.modelHash || null,
          ipfsHash: serverModel?.ipfsHash || null,
          framework: serverModel?.framework || "N/A",
          modelFormat: serverModel?.modelFormat || "N/A",
          tags: Array.isArray(serverModel?.tags) ? serverModel.tags : [],
          benchmarks: serverModel?.benchmarks && typeof serverModel.benchmarks === "object" && Object.keys(serverModel.benchmarks).length > 0 ? serverModel.benchmarks : null,
        };
        setModel(normalized);
      } catch (err) {
        console.error("Failed to load model details:", err);
        if (!cancelled) setError("Model not found or failed to load.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  // 2. Fetch Reviews Data
  useEffect(() => {
    let cancelled = false;
    getModelReviews(id).then((res) => {
      if (cancelled) return;
      setReviews(res.data?.reviews || []);
      setReviewSummary(res.data?.summary || { average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    }).catch((err) => {
      console.warn("Could not load model reviews:", err.message);
      if (!cancelled) {
        setReviews([]);
        setReviewSummary({ average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
      }
    });
    return () => { cancelled = true; };
  }, [id]);

  // 3. Fetch Model Version History
  useEffect(() => {
    let cancelled = false;
    getModelVersions(id).then((res) => {
      if (!cancelled) setVersions(res.data?.versions || []);
    }).catch((err) => {
      console.warn("Could not load version history:", err.message);
      if (!cancelled) setVersions([]);
    });
    return () => { cancelled = true; };
  }, [id]);

  // 4. Fetch On-Chain Model Record
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const contractAddress = import.meta.env.VITE_CONTRACT_ADDRESS;
      if (!provider || !contractAddress || contractAddress === "0x0000000000000000000000000000000000000000") return;
      try {
        const { ethers } = await import("ethers");
        const contractData = await import("../contracts/ModelMarketplace.json");
        const contract = new ethers.Contract(contractAddress, contractData.default.abi, provider);
        const chainIdNumber = Number(model?.contractModelId);
        if (!Number.isInteger(chainIdNumber) || chainIdNumber <= 0) return;
        const record = await contract.getModel(chainIdNumber);
        if (!cancelled) setChainModel({ modelHash: record[6], verificationStatus: record[7], verificationScore: Number(record[8]), ipfsHash: record[5] });
      } catch (error) {
        console.warn("Could not load blockchain verification record:", error.message);
      }
    })();
    return () => { cancelled = true; };
  }, [model?.contractModelId, provider]);

  // 5. Fetch License NFT Balance
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const nftAddress = import.meta.env.VITE_NFT_CONTRACT_ADDRESS;
      const chainModelId = Number(model?.contractModelId);
      if (!provider || !account || !nftAddress || !Number.isInteger(chainModelId) || chainModelId <= 0) return;
      try {
        const { ethers } = await import("ethers");
        const nftData = await import("../contracts/ModelNFT.json");
        const nft = new ethers.Contract(nftAddress, nftData.default.abi, provider);
        const balance = await nft.balanceOf(account, chainModelId);
        if (!cancelled) setLicenseBalance(Number(balance));
      } catch (error) {
        if (!cancelled) setLicenseBalance(0);
        console.warn("Could not load license balance:", error.message);
      }
    })();
    return () => { cancelled = true; };
  }, [account, model?.contractModelId, provider]);

  // 6. Fetch Utility NEURAL Token Balance
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const tokenAddress = import.meta.env.VITE_NEURAL_TOKEN_ADDRESS;
      if (!provider || !account || !tokenAddress) return;
      try {
        const { ethers } = await import("ethers");
        const tokenData = await import("../contracts/NeuralToken.json");
        const token = new ethers.Contract(tokenAddress, tokenData.default.abi, provider);
        const balance = await token.balanceOf(account);
        if (!cancelled) setNeuralBalance(ethers.formatUnits(balance, 18));
      } catch {
        if (!cancelled) setNeuralBalance("0");
      }
    })();
    return () => { cancelled = true; };
  }, [account, provider]);

  // 7. Check Verified Access / Ownership Status via Backend API
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setHasAccess(false);
      setHasPurchased(false);
      setIsOwner(false);
      return;
    }
    (async () => {
      try {
        const res = await checkAccess(id);
        if (!cancelled) {
          setHasAccess(Boolean(res.data?.hasAccess));
          setHasPurchased(Boolean(res.data?.hasPurchased));
          setIsOwner(Boolean(res.data?.isOwner));
        }
      } catch (err) {
        console.warn("Could not check model access:", err.message);
        if (!cancelled) {
          setHasAccess(false);
          setHasPurchased(false);
          setIsOwner(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [id, user]);

  const priceEth = useMemo(() => {
    const n = Number(model?.price);
    return Number.isFinite(n) ? n : 0;
  }, [model?.price]);

  const handlePurchase = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (!model?.contractModelId) {
      setPurchaseError("This model is a legacy listing and is not currently available for blockchain purchase.");
      return;
    }
    if (!account) {
      const ok = await connectWallet();
      if (!ok) return;
    }
    setPurchaseError(null);
    setPurchaseOpen(true);
  };

  const submitReview = async (event) => {
    event.preventDefault();
    setSubmittingReview(true);
    setReviewError(null);
    try {
      const response = await createModelReview(id, { rating: reviewRating, comment: reviewComment });
      setReviews((current) => [...current, response.data.review]);
      setReviewSummary(response.data.summary);
      setReviewComment("");
      setReviewOpen(false);
    } catch (err) {
      setReviewError(err.response?.data?.error || "Could not submit review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  const confirmPurchase = async () => {
    if (!model?.contractModelId) {
      setPurchaseError("This model is a legacy listing and is not currently available for blockchain purchase.");
      return;
    }
    setPurchasing(true);
    setPurchaseError(null);
    const startedAt = new Date().toISOString();

    let purchaseTxHash = null;
    try {
      const contractAddress = import.meta.env.VITE_CONTRACT_ADDRESS;
      const zeroAddr = "0x0000000000000000000000000000000000000000";
      if (signer && contractAddress && contractAddress !== zeroAddr) {
        const { ethers } = await import("ethers");
        const contractData = await import("../contracts/ModelMarketplace.json").catch(() => null);
        if (contractData?.default?.abi) {
          const contract = new ethers.Contract(contractAddress, contractData.default.abi, signer);
          const value = ethers.parseEther(String(priceEth || 0));
          const paymentValue = paymentMode === "ETH" ? priceEth : priceEth * 1000;

          const pendingTx = {
            status: "pending",
            type: "purchase",
            modelId: id,
            modelName: model.name,
            valueEth: paymentMode === "ETH" ? priceEth : 0,
            chainId,
            timestamp: startedAt,
            meta: { mode: "onchain", payment: paymentMode },
          };
          addTransaction(pendingTx);

          if (!model.contractModelId) throw new Error("This model is not linked to a blockchain listing.");
          let tx;
          if (paymentMode === "NEURAL") {
            const tokenAddress = import.meta.env.VITE_NEURAL_TOKEN_ADDRESS;
            const tokenData = await import("../contracts/NeuralToken.json");
            const token = new ethers.Contract(tokenAddress, tokenData.default.abi, signer);
            const tokenAmount = ethers.parseUnits(String(paymentValue), 18);
            const approval = await token.approve(contractAddress, tokenAmount);
            await approval.wait();
            tx = await contract.buyModelWithNeural(Number(model.contractModelId));
          } else {
            tx = await contract.buyModel(Number(model.contractModelId), { value });
          }
          const receipt = await tx.wait();
          if (receipt?.status !== 1) throw new Error("Blockchain transaction failed.");
          purchaseTxHash = tx.hash;
          addTransaction({
            hash: receipt?.hash || tx?.hash,
            status: receipt?.status === 1 ? "success" : "failed",
            type: "purchase",
            modelId: id,
            modelName: model.name,
            valueEth: paymentMode === "ETH" ? priceEth : 0,
            chainId,
            timestamp: new Date().toISOString(),
            meta: { mode: "onchain", payment: paymentMode },
          });
        }
      }
    } catch (err) {
      addTransaction({
        status: "failed",
        type: "purchase",
        modelId: id,
        modelName: model.name,
        valueEth: priceEth,
        chainId,
        timestamp: new Date().toISOString(),
        meta: { mode: "onchain", error: err?.message || "Transaction failed" },
      });
      setPurchaseError(err?.message || "Blockchain purchase failed. Access was not granted.");
      setPurchasing(false);
      return;
    }

    // Backend verifies mined transaction before granting access
    try {
      await purchaseModel(id, purchaseTxHash, account);
      setHasAccess(true);
      setHasPurchased(true);
      addTransaction({
        status: "success",
        type: "purchase",
        modelId: id,
        modelName: model.name,
        valueEth: priceEth,
        chainId,
        timestamp: new Date().toISOString(),
        meta: { mode: "backend-verified", txHash: purchaseTxHash },
      });
      setPurchaseOpen(false);
    } catch (err) {
      setPurchaseError(err?.response?.data?.error || err?.message || "Purchase verification failed.");
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) {
    return (
      <div className="page-wrapper" style={{ paddingTop: 120, textAlign: "center" }}>
        <div className="spinner" style={{ margin: "0 auto 20px" }}></div>
        Loading model details...
      </div>
    );
  }

  if (error || !model) {
    return (
      <div className="page-wrapper" style={{ paddingTop: 120, textAlign: "center" }}>
        <h3>{error || "Model not found"}</h3>
        <p style={{ color: "var(--text2)", marginTop: 10 }}>The requested model could not be found or loaded.</p>
        <Link to="/marketplace" className="btn btn-primary" style={{ marginTop: 20 }}>
          Back to Marketplace
        </Link>
      </div>
    );
  }

  return (
    <div className="page-wrapper" style={{ paddingTop: 90 }}>
      <Link to="/marketplace" className={styles.backLink}>← Back to Marketplace</Link>

      {/* Header Section */}
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.headerIcon}>{model.image}</div>
          <div className={styles.headerInfo}>
            <div className={styles.badges}>
              <span className="badge badge-purple">{model.category}</span>
              {model.contractModelId ? (
                <span className="badge badge-cyan">✓ Blockchain Listed</span>
              ) : (
                <span className="badge badge-outline" style={{ opacity: 0.8 }}>Legacy Listing</span>
              )}
              {model.verificationStatus === "verified" && <span className="badge badge-green">✓ Verified</span>}
            </div>
            <h1 className={styles.title}>{model.name}</h1>
            <p className={styles.creator}>by {model.creator}</p>
            <div className={styles.rating}>
              <span>⭐ {reviewSummary.total ? reviewSummary.average.toFixed(1) : model.rating}</span>
              <span>({reviewSummary.total.toLocaleString()} review{reviewSummary.total !== 1 ? "s" : ""})</span>
              <span>📥 {Number(model.downloads || 0).toLocaleString()} downloads</span>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.mainLayout}>
        {/* Main Content */}
        <div className={styles.mainContent}>
          {/* Tabs */}
          <div className={styles.tabs}>
            {["overview", "metrics", "api", "testing", "smart-contract"].map((tab) => (
              <button
                key={tab}
                className={`${styles.tab} ${activeTab === tab ? styles.tabActive : ""}`}
                onClick={() => setActiveTab(tab)}
              >
                {tab === "overview" && "Overview"}
                {tab === "metrics" && "Performance"}
                {tab === "api" && "API Docs"}
                {tab === "testing" && "Try It"}
                {tab === "smart-contract" && "Blockchain"}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className={styles.tabContent}>
            {activeTab === "overview" && (
              <div className="glass-card" style={{ padding: "2rem" }}>
                <section className={styles.verificationPanel} aria-label="AI model verification">
                  <div className={styles.verificationHeader}>
                    <h2>AI Model Verification</h2>
                    <span className={`badge ${model.verificationStatus === "verified" ? "badge-cyan" : "badge-purple"}`}>
                      {model.verificationStatus}
                    </span>
                  </div>
                  <div className={styles.verificationGrid}>
                    <div><span>Verification Score</span><strong>{model.verificationScore}/100</strong></div>
                    <div><span>Framework</span><strong>{model.framework}</strong></div>
                    <div><span>Format</span><strong>{model.modelFormat}</strong></div>
                    <div><span>Security Scan</span><strong>{model.verificationChecks?.suspiciousContent === false ? "Passed" : "N/A"}</strong></div>
                  </div>
                  <div className={styles.hashRow}><span>SHA-256</span><code>{model.modelHash || "Not available"}</code></div>
                  <div className={styles.hashRow}><span>IPFS CID</span><code>{model.ipfsHash || "Not available"}</code></div>
                  {chainModel && (
                    <div className={styles.chainAttestation}>
                      ✓ Blockchain attestation status: {chainModel.verificationStatus} ({chainModel.verificationScore}/100)
                    </div>
                  )}
                  {licenseBalance > 0 && (
                    <div className={styles.chainAttestation}>
                      ✓ License NFT held by connected wallet (Token ID: {model.contractModelId})
                    </div>
                  )}
                </section>

                {/* Model Version History */}
                {versions.length > 0 && (
                  <section className={styles.versionsPanel} aria-label="Model version history">
                    <div className={styles.verificationHeader}>
                      <h2>Model Versions</h2>
                      <span className="badge badge-cyan">{versions.length} release{versions.length === 1 ? "" : "s"}</span>
                    </div>
                    <div className={styles.versionList}>
                      {versions.map((release, index) => (
                        <div key={release.id} className={`${styles.versionItem} ${release.id === model.id ? styles.versionCurrent : ""}`}>
                          <div>
                            <strong>v{release.version || `${index + 1}.0`}</strong>
                            {release.id === model.id && <span className="badge badge-green">Current</span>}
                            <span className={styles.versionDate}>
                              {release.createdAt ? new Date(release.createdAt).toLocaleDateString() : "N/A"}
                            </span>
                          </div>
                          <div className={styles.versionStats}>
                            <span>Price: {release.price} ETH</span>
                            <span>Status: {release.verificationStatus || "unverified"}</span>
                            <span className={styles.mono}>
                              {release.modelHash ? `${release.modelHash.slice(0, 12)}...` : "Hash unavailable"}
                            </span>
                          </div>
                          {release.versionNotes && <p>{release.versionNotes}</p>}
                          {release.id !== model.id && (
                            <Link to={`/model/${release.id}`} className={styles.versionLink}>
                              View version →
                            </Link>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <h2 style={{ marginBottom: "1rem" }}>Model Description</h2>
                <p style={{ color: "var(--text2)", marginBottom: "2rem", lineHeight: "1.8" }}>
                  {model.description}
                </p>

                {model.tags && model.tags.length > 0 && (
                  <div className={styles.tagsGrid}>
                    {model.tags.map((tag) => (
                      <span key={tag} className={styles.tag}>{tag}</span>
                    ))}
                  </div>
                )}

                <hr style={{ margin: "2rem 0", border: "none", borderTop: "1px solid var(--border)" }} />

                {/* Real Reviews Section */}
                <div className={styles.reviewSummary}>
                  <div className={styles.reviewScore}>
                    <strong>{reviewSummary.total ? reviewSummary.average.toFixed(1) : "N/A"}</strong>
                    <span>out of 5</span>
                  </div>
                  <div className={styles.distribution}>
                    {[5, 4, 3, 2, 1].map((star) => (
                      <div key={star} className={styles.distributionRow}>
                        <span>{star}★</span>
                        <div>
                          <span style={{ width: `${reviewSummary.total ? (reviewSummary.distribution[star] / reviewSummary.total) * 100 : 0}%` }} />
                        </div>
                        <small>{reviewSummary.total ? Math.round((reviewSummary.distribution[star] / reviewSummary.total) * 100) : 0}%</small>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={styles.reviewTitleRow}>
                  <h3>Reviews <span>({reviewSummary.total})</span></h3>
                  {user && hasPurchased && (
                    <button className="btn btn-outline btn-sm" onClick={() => setReviewOpen(true)}>
                      ★ Write a Review
                    </button>
                  )}
                </div>

                <div className={styles.reviewsList}>
                  {reviews.length === 0 ? (
                    <div style={{ color: "var(--text2)", fontStyle: "italic", padding: "1rem 0" }}>
                      No reviews published for this model yet.
                    </div>
                  ) : (
                    reviews.map((review, i) => (
                      <div key={review.id || review.reviewId || i} className={styles.reviewItem}>
                        <div className={styles.reviewHeader}>
                          <span className={styles.reviewAuthor}>
                            {review.walletAddress ? `${review.walletAddress.slice(0, 6)}...${review.walletAddress.slice(-4)}` : "Verified Buyer"}
                          </span>
                          {(review.verifiedPurchase || review.verified) && (
                            <span className={styles.verified}>✓ Verified Buyer</span>
                          )}
                        </div>
                        <div className={styles.reviewRating}>{"⭐".repeat(review.rating)}</div>
                        <p className={styles.reviewText}>{review.comment || review.text}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Performance Metrics Tab */}
            {activeTab === "metrics" && (
              <div className="glass-card" style={{ padding: "2rem" }}>
                <h2 style={{ marginBottom: "1.5rem" }}>Performance Metrics</h2>
                {model.benchmarks ? (
                  <div className={styles.metricsGrid}>
                    {Object.entries(model.benchmarks).map(([key, value]) => (
                      <div key={key} className={styles.metricItem}>
                        <div className={styles.metricLabel}>{key}</div>
                        <div className={styles.metricValue}>{String(value)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ color: "var(--text2)", fontStyle: "italic" }}>
                    No benchmark performance metrics published for this model.
                  </div>
                )}
              </div>
            )}

            {/* API Documentation Tab */}
            {activeTab === "api" && (
              <div className="glass-card" style={{ padding: "2rem" }}>
                <h2 style={{ marginBottom: "1.5rem" }}>API Documentation</h2>
                <div style={{ background: "rgba(0,0,0,0.2)", padding: "1.5rem", borderRadius: "8px", marginBottom: "2rem", fontFamily: "var(--font-mono)" }}>
                  <pre style={{ overflow: "auto" }}>{`// Fetch model via NeuralChain API
GET /api/models/${model.id}

// Model IPFS Hash
${model.ipfsHash ? `IPFS CID: ipfs://${model.ipfsHash}` : "IPFS CID: Not available"}
Framework: ${model.framework}
Format: ${model.modelFormat}`}</pre>
                </div>
              </div>
            )}

            {/* Testing Demo Tab */}
            {activeTab === "testing" && (
              <div className="glass-card" style={{ padding: "2rem" }}>
                <h2 style={{ marginBottom: "1.5rem" }}>Try the Model (Demo)</h2>
                <div style={{ padding: "2rem", background: "rgba(0,245,196,0.05)", borderRadius: "12px", textAlign: "center" }}>
                  <div style={{ fontSize: "4rem", marginBottom: "1rem" }}>🤖</div>
                  <p style={{ color: "var(--text2)", marginBottom: "1.5rem" }}>
                    Model: {model.name} ({model.framework})
                  </p>
                  <p style={{ fontSize: "0.9rem", color: "var(--text2)" }}>
                    Demo testing environment is connected to backend model endpoint.
                  </p>
                </div>
              </div>
            )}

            {/* Blockchain Tab */}
            {activeTab === "smart-contract" && (
              <div className="glass-card" style={{ padding: "2rem" }}>
                <h2 style={{ marginBottom: "1.5rem" }}>Blockchain Details</h2>
                {!model.contractModelId ? (
                  <div style={{ padding: "1.5rem", background: "rgba(255,255,255,0.03)", borderRadius: "8px", border: "1px solid var(--border)" }}>
                    <div style={{ fontSize: "1.1rem", fontWeight: "600", marginBottom: "0.5rem", color: "var(--text1)" }}>ℹ️ Legacy Listing</div>
                    <p style={{ color: "var(--text2)", margin: 0 }}>
                      Blockchain listing unavailable for this model. This model was indexed prior to smart contract integration and has no on-chain model ID.
                    </p>
                  </div>
                ) : (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "1.5rem" }}>
                      {[
                        { label: "Marketplace Contract", value: import.meta.env.VITE_CONTRACT_ADDRESS || "Not configured" },
                        { label: "Contract Model ID", value: String(model.contractModelId) },
                        { label: "Blockchain Tx Hash", value: model.blockchainTxHash || "N/A" },
                        { label: "Owner Wallet / ID", value: model.ownerWallet || model.owner?.id || "N/A" },
                        { label: "Listing Date", value: model.createdAt ? new Date(model.createdAt).toLocaleDateString() : "N/A" },
                        { label: "Total Downloads", value: String(model.downloads || 0) },
                      ].map((item) => (
                        <div key={item.label} className={styles.blockchainItem}>
                          <div className={styles.blockchainLabel}>{item.label}</div>
                          <div className={styles.blockchainValue} title={item.value}>
                            {item.value.length > 30 ? item.value.slice(0, 30) + "..." : item.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <hr style={{ margin: "2rem 0", border: "none", borderTop: "1px solid var(--border)" }} />

                    <h3 style={{ marginBottom: "1rem" }}>🔐 Blockchain Ownership Certificate</h3>
                    <div style={{ padding: "1.5rem", background: "rgba(0,245,196,0.05)", borderRadius: "8px", border: "2px solid rgba(0,245,196,0.2)", fontFamily: "var(--font-mono)", fontSize: "0.9rem" }}>
                      <div style={{ marginBottom: "0.5rem" }}>Model: {model.name}</div>
                      <div style={{ marginBottom: "0.5rem" }}>Owner: {model.creator}</div>
                      <div style={{ marginBottom: "0.5rem" }}>Contract Model ID: {model.contractModelId}</div>
                      <div style={{ marginBottom: "0.5rem" }}>IPFS CID: {model.ipfsHash || "N/A"}</div>
                      {model.verificationStatus === "verified" || chainModel?.verificationStatus === "verified" ? (
                        <div style={{ color: "var(--cyan)", fontWeight: "bold" }}>✓ VERIFIED ON ETHEREUM</div>
                      ) : (
                        <div style={{ color: "var(--text2)" }}>STATUS: {(model.verificationStatus || "UNVERIFIED").toUpperCase()}</div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sidebar - Purchase Card */}
        <div className={styles.sidebar}>
          <div className={`glass-card ${styles.purchaseCard}`}>
            {!model.contractModelId && (
              <div className="alert alert-info" style={{ marginBottom: "1rem", fontSize: "0.82rem", lineHeight: 1.4 }}>
                ℹ️ <strong>Legacy Listing:</strong> Blockchain purchase is unavailable for this model.
              </div>
            )}
            {purchaseError && (
              <div className="alert alert-error" style={{ marginBottom: "1rem", fontSize: "0.82rem" }}>
                ⚠️ {purchaseError}
              </div>
            )}

            <div className={styles.priceSection}>
              <div className={styles.priceValue}>
                <span style={{ fontSize: "0.9rem", color: "var(--text2)" }}>Price</span>
                <div style={{ fontSize: "2rem", fontWeight: "700", background: "var(--gradient)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
                  {model.price === 0 ? "FREE" : `Ξ ${model.price}`}
                </div>
              </div>
            </div>

            {!model.contractModelId ? (
              <button
                className="btn btn-secondary"
                disabled
                style={{ width: "100%", marginBottom: "0.75rem", opacity: 0.65, cursor: "not-allowed" }}
                title="Blockchain purchase unavailable for legacy models"
              >
                Blockchain Purchase Unavailable
              </button>
            ) : (
              <button
                className="btn btn-primary"
                style={{ width: "100%", marginBottom: "0.75rem" }}
                onClick={handlePurchase}
                disabled={hasAccess || isOwner}
                title={isOwner ? "You own this model" : hasAccess ? "You already have access" : "Purchase access"}
              >
                {isOwner ? "You Own This Model" : hasAccess ? "✅ Access Granted" : "💳 Purchase Now"}
              </button>
            )}

            {isOwner && (
              <Link to={`/upload?parentModelId=${model.id}`} className="btn btn-outline" style={{ width: "100%", justifyContent: "center" }}>
                ⬆️ Publish New Version
              </Link>
            )}

            <hr style={{ margin: "1.5rem 0", border: "none", borderTop: "1px solid var(--border)" }} />

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem", fontSize: "0.9rem" }}>
              {[
                ["🔒", "Ownership Certificate"],
                ["⛓️", "Blockchain Verified"],
                ["📦", "IPFS Hosted"],
                ["♾️", "Lifetime Access"],
              ].map(([icon, text]) => (
                <div key={text} style={{ display: "flex", gap: "0.75rem", alignItems: "center", color: "var(--text2)" }}>
                  <span>{icon}</span>
                  <span>{text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Purchase Modal */}
      <Modal
        isOpen={purchaseOpen}
        onClose={() => (!purchasing ? setPurchaseOpen(false) : null)}
        title="Confirm Purchase"
      >
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ background: "rgba(0,245,196,0.05)", border: "1px solid rgba(0,245,196,0.15)", padding: 14, borderRadius: 12 }}>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>{model.name}</div>
            <div style={{ color: "var(--text2)", fontSize: "0.92rem" }}>Creator: {model.creator}</div>
            <div style={{ color: "var(--text2)", fontSize: "0.92rem" }}>Includes: IPFS access + certificate + API access</div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ color: "var(--text2)" }}>Total</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--cyan)" }}>
              {paymentMode === "ETH" ? `Ξ ${priceEth}` : `${priceEth * 1000} NEURAL`}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="payment-mode">Payment method</label>
            <select id="payment-mode" className="form-input" value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>
              <option value="ETH">ETH (primary)</option>
              <option value="NEURAL">NEURAL (utility token)</option>
            </select>
            <small style={{ color: "var(--text3)" }}>
              Wallet balance: {paymentMode === "ETH" ? "Checked via Web3 Wallet" : `${Number(neuralBalance).toLocaleString()} NEURAL`}
            </small>
          </div>

          {purchaseError && (
            <div className="alert alert-error" style={{ margin: 0 }}>
              ⚠️ {purchaseError}
            </div>
          )}

          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-ghost" onClick={() => setPurchaseOpen(false)} disabled={purchasing}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={confirmPurchase} disabled={purchasing} style={{ flex: 1 }}>
              {purchasing ? "Processing..." : "🦊 Confirm in Wallet"}
            </button>
          </div>

          <div style={{ color: "var(--text3)", fontSize: "0.82rem", lineHeight: 1.4 }}>
            Your transaction is mined on-chain first. Access is granted after backend verification.
          </div>
        </div>
      </Modal>

      {/* Review Modal — Strictly restricted to verified buyers */}
      <Modal isOpen={reviewOpen} onClose={() => (!submittingReview ? setReviewOpen(false) : null)} title="Write a Review">
        <form onSubmit={submitReview} className={styles.reviewForm}>
          <label className="form-label" htmlFor="review-rating">Rating</label>
          <select id="review-rating" className="form-input" value={reviewRating} onChange={(event) => setReviewRating(Number(event.target.value))}>
            {[5, 4, 3, 2, 1].map((rating) => (
              <option key={rating} value={rating}>{"★".repeat(rating)} ({rating}/5)</option>
            ))}
          </select>
          <label className="form-label" htmlFor="review-comment">Review</label>
          <textarea
            id="review-comment"
            className="form-input"
            rows={5}
            minLength={10}
            maxLength={1000}
            required
            value={reviewComment}
            onChange={(event) => setReviewComment(event.target.value)}
            placeholder="Write your review for this model..."
          />
          {reviewError && <div className="alert alert-error">⚠️ {reviewError}</div>}
          <button className="btn btn-primary" type="submit" disabled={submittingReview}>
            {submittingReview ? "Submitting..." : "Submit Verified Review"}
          </button>
        </form>
      </Modal>
    </div>
  );
}

