import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getDashboardData } from "../services/api";
import { useWeb3 } from "../context/Web3Context.jsx";
import styles from "./Dashboard.module.css";

export default function Dashboard() {
  const { account } = useWeb3();
  const [activeTab, setActiveTab] = useState("overview");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showNFTModal, setShowNFTModal] = useState(false);
  const [selectedModel, setSelectedModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [dashboardData, setDashboardData] = useState({
    stats: {
      modelCount: 0,
      verifiedModelsCount: 0,
      blockchainListedCount: 0,
      legacyModelsCount: 0,
      verifiedSales: 0,
      ethSales: 0,
      neuralSales: 0,
      ethRevenue: 0,
      neuralRevenue: 0,
      creatorRoyaltyRevenue: 0,
      neuralCreatorRoyalty: 0,
      ethPlatformShare: 0,
      neuralPlatformShare: 0,
      uniqueBuyers: 0,
      reviewsCount: 0,
      averageRating: 0,
      totalDownloads: 0,
      legacyRecordedDownloads: 0,
      blockchainRecordedDownloads: 0,
      walletAddress: null,
      username: "",
    },
    models: [],
    purchasedModels: [],
  });

  useEffect(() => {
    let cancelled = false;
    const fetchDashboard = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getDashboardData();
        if (!cancelled && res.data) {
          const { stats, myModels, purchasedModels } = res.data;
          setDashboardData({
            stats: {
              modelCount: stats.modelCount || 0,
              verifiedModelsCount: stats.verifiedModelsCount || 0,
              blockchainListedCount: stats.blockchainListedCount || 0,
              legacyModelsCount: stats.legacyModelsCount || 0,
              verifiedSales: stats.verifiedSales || 0,
              ethSales: stats.ethSales || 0,
              neuralSales: stats.neuralSales || 0,
              ethRevenue: stats.ethRevenue || 0,
              neuralRevenue: stats.neuralRevenue || 0,
              creatorRoyaltyRevenue: stats.creatorRoyaltyRevenue || 0,
              neuralCreatorRoyalty: stats.neuralCreatorRoyalty || 0,
              ethPlatformShare: stats.ethPlatformShare || 0,
              neuralPlatformShare: stats.neuralPlatformShare || 0,
              uniqueBuyers: stats.uniqueBuyers || 0,
              reviewsCount: stats.reviewsCount || 0,
              averageRating: stats.averageRating || 0,
              totalDownloads: stats.totalDownloads || 0,
              legacyRecordedDownloads: stats.legacyRecordedDownloads || 0,
              blockchainRecordedDownloads: stats.blockchainRecordedDownloads || 0,
              walletAddress: stats.walletAddress || null,
              username: stats.username || "Developer",
            },
            models: Array.isArray(myModels) ? myModels : [],
            purchasedModels: Array.isArray(purchasedModels) ? purchasedModels : [],
          });
        }
      } catch (err) {
        console.error("Dashboard fetch error:", err);
        if (!cancelled) {
          setError(err.response?.data?.error || "Failed to load creator dashboard statistics.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchDashboard();
    return () => { cancelled = true; };
  }, []);

  const handleLicenseInfo = (model) => {
    setSelectedModel(model);
    setShowNFTModal(true);
  };

  const connectedWalletDisplay = account || "Wallet not connected";

  const formatDownloadBreakdown = () => {
    const parts = [];
    if (stats.blockchainRecordedDownloads > 0) {
      parts.push(`${stats.blockchainRecordedDownloads.toLocaleString()} on blockchain listings`);
    }
    if (stats.legacyRecordedDownloads > 0) {
      parts.push(`${stats.legacyRecordedDownloads.toLocaleString()} legacy database`);
    }
    return parts.length ? parts.join(" · ") : "0";
  };

  const formatModelPurchaseRevenue = (model) => {
    const parts = [];
    if (Number(model.verifiedEthRevenue || 0) > 0) {
      parts.push(`Ξ ${Number(model.verifiedEthRevenue).toFixed(4)}`);
    }
    if (Number(model.verifiedNeuralRevenue || 0) > 0) {
      parts.push(`${Number(model.verifiedNeuralRevenue).toLocaleString()} NEURAL`);
    }
    return parts.length ? parts.join(" · ") : "—";
  };

  const { stats, models, purchasedModels } = dashboardData;

  if (loading) {
    return (
      <div className="page-wrapper" style={{ paddingTop: 120, textAlign: "center" }}>
        <div className="spinner" style={{ margin: "0 auto 20px" }}></div>
        <p style={{ color: "var(--text2)" }}>Loading creator dashboard...</p>
      </div>
    );
  }

  return (
    <div className="page-wrapper" style={{ paddingTop: 90 }}>
      {/* Header */}
      <div className={styles.header}>
        <div>
          <h1 className="section-title">Creator <span className="gradient-text">Dashboard</span></h1>
          <p style={{ color: "var(--text2)", marginTop: "0.5rem" }}>
            Current overview for {stats.username} ({stats.modelCount} model{stats.modelCount !== 1 ? "s" : ""})
          </p>
        </div>
        <Link to="/upload" className="btn btn-primary btn-lg">
          📤 Upload New Model
        </Link>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: "2rem" }}>
          ⚠️ {error}
        </div>
      )}

      {/* Stats Grid */}
      <div className={styles.statsGrid}>
        {[
          { label: "ETH Sales (Verified)", value: `Ξ ${(stats.ethRevenue || 0).toFixed(4)}`, icon: "💰" },
          { label: "Verified Purchases", value: stats.verifiedSales.toLocaleString(), icon: "🛍️" },
          { label: "Total Models", value: stats.modelCount, icon: "🤖" },
          { label: "Recorded Downloads", value: stats.totalDownloads.toLocaleString(), icon: "📥", hint: formatDownloadBreakdown() },
        ].map((stat) => (
          <div key={stat.label} className={`glass-card ${styles.statCard}`}>
            <div className={styles.statIcon}>{stat.icon}</div>
            <div className={styles.statLabel}>{stat.label}</div>
            <div className={styles.statValue}>{stat.value}</div>
            {stat.hint && (
              <div style={{ fontSize: "0.75rem", color: "var(--text3)", marginTop: "0.35rem" }}>{stat.hint}</div>
            )}
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className={styles.tabs}>
        {["overview", "models", "purchased", "earnings", "settings"].map((tab) => (
          <button
            key={tab}
            className={`${styles.tab} ${activeTab === tab ? styles.tabActive : ""}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "overview" && "📊 Overview"}
            {tab === "models" && "🤖 My Models"}
            {tab === "purchased" && "🛒 Purchased"}
            {tab === "earnings" && "💹 Analytics"}
            {tab === "settings" && "⚙️ Settings"}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className={styles.tabContent}>
        {activeTab === "overview" && (
          <div className="grid grid-2" style={{ gap: "2rem" }}>
            {/* Real Sales & Listing Status Breakdown */}
            <div className="glass-card" style={{ padding: "2rem" }}>
              <h2 style={{ marginBottom: "1.5rem" }}>🤖 Model Status Distribution</h2>
              <div style={{ display: "grid", gap: "1rem" }}>
                {[
                  { label: "Blockchain Listed Models", count: stats.blockchainListedCount, color: "var(--cyan)" },
                  { label: "Models with Verified Scan", count: stats.verifiedModelsCount, color: "var(--green)" },
                  { label: "Legacy Database Models", count: stats.legacyModelsCount, color: "var(--purple-light)" },
                ].map((item) => (
                  <div key={item.label} style={{ background: "rgba(255,255,255,0.03)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                      <span style={{ fontSize: "0.9rem", color: "var(--text2)" }}>{item.label}</span>
                      <strong style={{ color: item.color }}>{item.count}</strong>
                    </div>
                    <div style={{ background: "rgba(0,0,0,0.3)", height: "6px", borderRadius: "3px", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          background: item.color,
                          width: `${stats.modelCount > 0 ? (item.count / stats.modelCount) * 100 : 0}%`,
                          transition: "width 0.3s"
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Verified Quick Metrics */}
            <div className="glass-card" style={{ padding: "2rem" }}>
              <h2 style={{ marginBottom: "1.5rem" }}>📊 Metrics from Verified Purchases</h2>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                {[
                  { label: "ETH Creator Royalty (10%)", value: `Ξ ${(stats.creatorRoyaltyRevenue || 0).toFixed(4)}` },
                  { label: "NEURAL Creator Royalty (10%)", value: `${(stats.neuralCreatorRoyalty || 0).toLocaleString()} NEURAL` },
                  { label: "NEURAL Sales (Verified)", value: `${(stats.neuralRevenue || 0).toLocaleString()} NEURAL` },
                  { label: "Unique Buyers", value: String(stats.uniqueBuyers) },
                  { label: "Avg Buyer Rating", value: stats.reviewsCount > 0 ? `${stats.averageRating} ⭐ (${stats.reviewsCount})` : "No ratings yet" },
                ].map((item) => (
                  <div key={item.label} style={{ background: "rgba(0,245,196,0.05)", padding: "1rem", borderRadius: "8px", border: "1px solid rgba(0,245,196,0.15)" }}>
                    <div style={{ fontSize: "0.85rem", color: "var(--text2)", marginBottom: "0.5rem" }}>{item.label}</div>
                    <div style={{ fontSize: "1.2rem", fontWeight: "700", color: "var(--cyan)" }}>{item.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* My Models Tab */}
        {activeTab === "models" && (
          <div className="glass-card" style={{ padding: "2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <h2>🤖 My Uploaded AI Models</h2>
              <span className="badge badge-purple">{models.length} model{models.length !== 1 ? "s" : ""}</span>
            </div>

            {models.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: "var(--text2)" }}>
                <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🤖</div>
                <h3>No models uploaded yet</h3>
                <p style={{ marginTop: "0.5rem", marginBottom: "1.5rem" }}>Upload your first AI model to start receiving blockchain-verified purchases.</p>
                <Link to="/upload" className="btn btn-primary">📤 Upload AI Model</Link>
              </div>
            ) : (
              <div className={styles.modelsTable}>
                <div className={styles.tableHeader}>
                  <div>Model Name</div>
                  <div>Listing Status</div>
                  <div>Price</div>
                  <div>Recorded Downloads</div>
                  <div>Revenue from Verified Purchases</div>
                  <div>Actions</div>
                </div>
                {models.map((model) => (
                  <div key={model.id} className={styles.tableRow}>
                    <div>
                      <strong style={{ display: "block" }}>{model.name}</strong>
                      <small style={{ color: "var(--text3)", fontSize: "0.8rem" }}>{model.category}</small>
                    </div>
                    <div>
                      {model.isBlockchainListed ? (
                        <span className="badge badge-cyan" title="Listed on Ethereum Smart Contract">✓ Blockchain Listed</span>
                      ) : (
                        <span className="badge badge-outline" style={{ opacity: 0.8 }} title="Legacy database entry">Legacy Listing</span>
                      )}
                    </div>
                    <div>{model.price === 0 ? "FREE" : `Ξ ${model.price}`}</div>
                    <div title={model.isLegacyListing ? "Legacy database count; not tied to verified purchases" : "Increments on verified purchase for blockchain listings"}>
                      {(model.downloads || 0).toLocaleString()}
                      {model.isLegacyListing && (
                        <small style={{ display: "block", color: "var(--text3)", fontSize: "0.7rem" }}>legacy</small>
                      )}
                    </div>
                    <div style={{ color: "var(--cyan)", fontWeight: "700", fontSize: "0.85rem" }}>
                      {formatModelPurchaseRevenue(model)}
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <Link to={`/model/${model.id}`} className="btn btn-sm btn-ghost">View</Link>
                      {model.isBlockchainListed && (
                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleLicenseInfo(model)}
                          title="View license NFT information"
                        >
                          📜 License Info
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Purchased Models Tab */}
        {activeTab === "purchased" && (
          <div className="glass-card" style={{ padding: "2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <h2>🛒 Purchased AI Models</h2>
              <span className="badge badge-cyan">{purchasedModels.length} model{purchasedModels.length !== 1 ? "s" : ""}</span>
            </div>

            {purchasedModels.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: "var(--text2)" }}>
                <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🛒</div>
                <h3>No purchased models yet.</h3>
                <p style={{ marginTop: "0.5rem", marginBottom: "1.5rem" }}>Explore verified AI models on the NeuralChain marketplace.</p>
                <Link to="/marketplace" className="btn btn-primary">Go to Marketplace</Link>
              </div>
            ) : (
              <div className={styles.modelsTable}>
                <div className={styles.tableHeader}>
                  <div>Model Name</div>
                  <div>Category</div>
                  <div>Price Paid</div>
                  <div>Listed Date</div>
                  <div>Actions</div>
                </div>
                {purchasedModels.map((item) => (
                  <div key={`${item.id}-${item.transactionHash || item.purchaseDate}`} className={styles.tableRow}>
                    <div style={{ fontWeight: "600" }}>{item.name}</div>
                    <div style={{ color: "var(--text2)" }}>{item.category}</div>
                    <div>
                      {item.paymentMethod === "NEURAL"
                        ? `${Number(item.paymentAmountDisplay || 0).toLocaleString()} NEURAL`
                        : Number(item.paymentAmountDisplay || 0) === 0
                          ? "FREE"
                          : `Ξ ${Number(item.paymentAmountDisplay || 0).toFixed(4)}`}
                    </div>
                    <div>{item.purchaseDate ? new Date(item.purchaseDate).toLocaleDateString() : "N/A"}</div>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <Link to={`/model/${item.id}`} className="btn btn-sm btn-primary">View Details</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Analytics Tab */}
        {activeTab === "earnings" && (
          <div className="grid grid-2" style={{ gap: "2rem" }}>
            <div className="glass-card" style={{ padding: "2rem" }}>
              <h2 style={{ marginBottom: "1.5rem" }}>💹 Per-Model Sales from Verified Purchases</h2>
              {models.length === 0 || stats.verifiedSales === 0 ? (
                <div style={{ color: "var(--text2)", fontStyle: "italic", padding: "1.5rem 0" }}>
                  No verified purchases recorded for your models yet.
                </div>
              ) : (
                <div style={{ display: "grid", gap: "1rem" }}>
                  {models.map((model) => (
                    <div key={model.id} style={{ background: "rgba(255,255,255,0.03)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border)" }}>
                      <div style={{ fontWeight: "600", marginBottom: "0.5rem" }}>
                        {model.name} ({model.verifiedSales || 0} purchase{(model.verifiedSales || 0) !== 1 ? "s" : ""})
                      </div>
                      <div style={{ fontSize: "0.9rem", color: "var(--text2)", display: "grid", gap: "0.35rem" }}>
                        {Number(model.verifiedEthRevenue || 0) > 0 && (
                          <div>
                            ETH sales: Ξ {Number(model.verifiedEthRevenue).toFixed(4)}
                            {" · "}Creator royalty: Ξ {Number(model.ethCreatorRoyalty || 0).toFixed(4)}
                          </div>
                        )}
                        {Number(model.verifiedNeuralRevenue || 0) > 0 && (
                          <div>
                            NEURAL sales: {Number(model.verifiedNeuralRevenue).toLocaleString()} NEURAL
                            {" · "}Creator royalty: {Number(model.neuralCreatorRoyalty || 0).toLocaleString()} NEURAL
                          </div>
                        )}
                        {Number(model.verifiedEthRevenue || 0) === 0 && Number(model.verifiedNeuralRevenue || 0) === 0 && (
                          <div>—</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-card" style={{ padding: "2rem" }}>
              <h2 style={{ marginBottom: "1.5rem" }}>🏆 Performance Summary</h2>
              <div style={{ display: "grid", gap: "1rem" }}>
                {[
                  { metric: "Average User Rating", value: stats.reviewsCount > 0 ? `${stats.averageRating} ⭐` : "N/A" },
                  { metric: "Buyer Reviews (Verified Purchase)", value: `${stats.reviewsCount} review${stats.reviewsCount !== 1 ? "s" : ""}` },
                  { metric: "Unique Buyer Wallets", value: `${stats.uniqueBuyers} buyer${stats.uniqueBuyers !== 1 ? "s" : ""}` },
                  { metric: "Recorded Downloads", value: stats.totalDownloads.toLocaleString(), detail: formatDownloadBreakdown() },
                ].map((item) => (
                  <div key={item.metric} style={{ background: "rgba(0,245,196,0.05)", padding: "1rem", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center", border: "1px solid rgba(0,245,196,0.15)" }}>
                    <div>
                      <div style={{ fontSize: "0.85rem", color: "var(--text2)" }}>{item.metric}</div>
                      <div style={{ fontSize: "1.2rem", fontWeight: "700", marginTop: "0.25rem" }}>{item.value}</div>
                      {item.detail && (
                        <div style={{ fontSize: "0.75rem", color: "var(--text3)", marginTop: "0.25rem" }}>{item.detail}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Account Settings Tab */}
        {activeTab === "settings" && (
          <div className="glass-card" style={{ padding: "2rem", maxWidth: "600px" }}>
            <h2 style={{ marginBottom: "2rem" }}>⚙️ Account Settings</h2>
            <div style={{ display: "grid", gap: "1.5rem" }}>
              <div>
                <label style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Developer Username</label>
                <input
                  type="text"
                  readOnly
                  value={stats.username}
                  className="glass-input"
                  style={{ width: "100%", opacity: 0.8 }}
                />
              </div>
              <div>
                <label style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Connected Wallet Address</label>
                <input
                  type="text"
                  readOnly
                  value={connectedWalletDisplay}
                  className="glass-input"
                  style={{ width: "100%", opacity: 0.8 }}
                />
                <small style={{ display: "block", marginTop: "0.35rem", color: "var(--text3)", fontSize: "0.8rem" }}>
                  {account
                    ? "Shows your currently connected MetaMask wallet."
                    : "Connect MetaMask using the navbar to display your wallet address."}
                </small>
              </div>
              <div>
                <label style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Platform Royalty Fee</label>
                <input
                  type="text"
                  readOnly
                  value="10.0% Creator Royalty Rate"
                  className="glass-input"
                  style={{ width: "100%", opacity: 0.8 }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* License NFT Info Modal */}
      {showNFTModal && (
        <div className={styles.modal} onClick={() => setShowNFTModal(false)}>
          <div className={`glass-card ${styles.modalContent}`} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: "1.5rem" }}>📜 License NFT Information</h2>
            <div style={{ display: "grid", gap: "1.5rem" }}>
              <p style={{ color: "var(--text2)" }}>
                License NFT details for <strong>{selectedModel?.name}</strong>.
              </p>
              <div className="glass-card" style={{ padding: "1rem", background: "rgba(0,245,196,0.05)", border: "1px solid rgba(0,245,196,0.2)" }}>
                <div style={{ fontSize: "0.9rem" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                    <div>
                      <span style={{ color: "var(--text2)" }}>Model</span>
                      <div style={{ fontWeight: "700", marginTop: "0.25rem" }}>{selectedModel?.name}</div>
                    </div>
                    <div>
                      <span style={{ color: "var(--text2)" }}>Price</span>
                      <div style={{ fontWeight: "700", marginTop: "0.25rem" }}>{selectedModel?.price === 0 ? "FREE" : `Ξ ${selectedModel?.price}`}</div>
                    </div>
                    <div>
                      <span style={{ color: "var(--text2)" }}>Contract Model ID (Token ID)</span>
                      <div style={{ fontWeight: "700", marginTop: "0.25rem", color: "var(--cyan)" }}>
                        {selectedModel?.contractModelId || "Not listed on-chain"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div style={{ padding: "1rem", borderRadius: "8px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <p style={{ color: "var(--text2)", fontSize: "0.9rem", margin: 0 }}>
                  License NFTs are minted automatically to buyers when they complete a verified marketplace purchase.
                  Manual NFT minting is unavailable from the creator dashboard to avoid duplicate licenses.
                </p>
              </div>
              <div style={{ display: "flex", gap: "1rem" }}>
                <button className="btn btn-ghost" onClick={() => setShowNFTModal(false)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
