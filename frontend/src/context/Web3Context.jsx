import { createContext, useContext, useState, useCallback, useEffect, useMemo } from "react";
import { ethers } from "ethers";

const Web3Context = createContext(null);

const TX_STORAGE_KEY = "web3:txHistory:v1";

function loadAllTx() {
  try {
    const raw = localStorage.getItem(TX_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveAllTx(data) {
  try {
    localStorage.setItem(TX_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export function Web3Provider({ children }) {
  const [account, setAccount] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState(null);
  const [transactions, setTransactions] = useState([]);

  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      setError("MetaMask not found. Please install MetaMask to use blockchain features.");
      return false;
    }
    try {
      setConnecting(true);
      setError(null);
      const _provider = new ethers.BrowserProvider(window.ethereum);
      await _provider.send("eth_requestAccounts", []);
      const _signer = await _provider.getSigner();
      const _account = await _signer.getAddress();
      const network = await _provider.getNetwork();
      setProvider(_provider);
      setSigner(_signer);
      setAccount(_account);
      setChainId(Number(network.chainId));


      return true;
    } catch (err) {
      setError("Failed to connect wallet: " + err.message);
      return false;
    } finally {
      setConnecting(false);
    }
  }, []);

  // Handle account and chain changes
  useEffect(() => {
    if (!window.ethereum) return;
    
    const handleAccountsChanged = (accounts) => {
      setAccount(accounts[0] || null);
    };
    const handleChainChanged = () => window.location.reload();

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, []);

  // Load tx history for current account from localStorage
  useEffect(() => {
    if (!account) {
      setTransactions([]);
      return;
    }
    const all = loadAllTx();
    const key = account.toLowerCase();
    setTransactions(Array.isArray(all[key]) ? all[key] : []);
  }, [account]);

  const getContract = useCallback(
    async (abi, address) => {
      if (!signer) return null;
      return new ethers.Contract(address, abi, signer);
    },
    [signer]
  );

  const addTransaction = useCallback((tx) => {
    if (!account) return;
    const normalized = {
      hash: tx?.hash || tx?.txHash || null,
      status: tx?.status || "pending", // pending | success | failed | demo
      type: tx?.type || "purchase", // purchase | mint | upload | other
      modelId: tx?.modelId ?? null,
      modelName: tx?.modelName ?? null,
      valueEth: tx?.valueEth ?? null,
      chainId: tx?.chainId ?? null,
      from: tx?.from ?? account,
      to: tx?.to ?? null,
      timestamp: tx?.timestamp || new Date().toISOString(),
      explorerUrl: tx?.explorerUrl ?? null,
      meta: tx?.meta ?? {},
    };

    setTransactions((prev) => {
      const next = [normalized, ...prev].slice(0, 50);
      const all = loadAllTx();
      all[account.toLowerCase()] = next;
      saveAllTx(all);
      return next;
    });
  }, [account]);

  const clearTransactions = useCallback(() => {
    if (!account) return;
    setTransactions([]);
    const all = loadAllTx();
    all[account.toLowerCase()] = [];
    saveAllTx(all);
  }, [account]);

  const disconnect = () => {
    setAccount(null);
    setProvider(null);
    setSigner(null);
    setChainId(null);
    setTransactions([]);
  };

  const formatAddress = (addr) =>
    addr ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : "";

  const chainLabel = useMemo(() => {
    if (!chainId) return "Unknown";
    if (chainId === 1) return "Ethereum Mainnet";
    if (chainId === 11155111) return "Sepolia";
    if (chainId === 137) return "Polygon";
    if (chainId === 56) return "BSC";
    return `Chain ${chainId}`;
  }, [chainId]);

  return (
    <Web3Context.Provider
      value={{
        account,
        provider,
        signer,
        chainId,
        chainLabel,
        connecting,
        error,
        connectWallet,
        getContract,
        disconnect,
        formatAddress,
        transactions,
        addTransaction,
        clearTransactions,
      }}
    >
      {children}
    </Web3Context.Provider>
  );
}

export const useWeb3 = () => {
  const ctx = useContext(Web3Context);
  if (!ctx) throw new Error("useWeb3 must be used inside Web3Provider");
  return ctx;
};
