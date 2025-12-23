import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AdCampaignData {
  id: string;
  name: string;
  encryptedSpend: string;
  publicImpressions: number;
  publicClicks: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<AdCampaignData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newCampaignData, setNewCampaignData] = useState({ name: "", spend: "", impressions: "", clicks: "", description: "" });
  const [selectedCampaign, setSelectedCampaign] = useState<AdCampaignData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [stats, setStats] = useState({ totalSpend: 0, totalClicks: 0, avgROI: 0, activeCampaigns: 0 });
  const [showGlossary, setShowGlossary] = useState(false);
  const [glossaryTerms] = useState([
    { term: "FHE", definition: "Fully Homomorphic Encryption allows computations on encrypted data" },
    { term: "Ad Spend", definition: "Encrypted advertising expenditure in crypto" },
    { term: "ROI", definition: "Return on Investment calculated privately" },
    { term: "Attribution", definition: "Effect measurement without revealing campaign details" }
  ]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setCampaigns([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const campaignsList: AdCampaignData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          campaignsList.push({
            id: businessId,
            name: businessData.name,
            encryptedSpend: businessId,
            publicImpressions: Number(businessData.publicValue1) || 0,
            publicClicks: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setCampaigns(campaignsList);
      calculateStats(campaignsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setCampaigns([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = (data: AdCampaignData[]) => {
    const totalSpend = data.reduce((sum, item) => sum + (item.isVerified ? item.decryptedValue : 0), 0);
    const totalClicks = data.reduce((sum, item) => sum + item.publicClicks, 0);
    const activeCampaigns = data.length;
    const avgROI = activeCampaigns > 0 ? (totalClicks / totalSpend) * 100 : 0;
    
    setStats({
      totalSpend,
      totalClicks,
      avgROI,
      activeCampaigns
    });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createCampaign = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingCampaign(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating campaign with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const spendValue = parseInt(newCampaignData.spend) || 0;
      const businessId = `campaign-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, spendValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newCampaignData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newCampaignData.impressions) || 0,
        parseInt(newCampaignData.clicks) || 0,
        newCampaignData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Campaign created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewCampaignData({ name: "", spend: "", impressions: "", clicks: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingCampaign(false); 
    }
  };

  const handleDecryptClick = async (campaignId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(campaignId);
  };

  const decryptData = async (campaignId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(campaignId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(campaignId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(campaignId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract call failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    }
  };

  const renderStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">🔐</div>
          <div className="stat-value">{stats.totalSpend}</div>
          <div className="stat-label">Encrypted Spend</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">👁️</div>
          <div className="stat-value">{stats.activeCampaigns}</div>
          <div className="stat-label">Active Campaigns</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📈</div>
          <div className="stat-value">{stats.avgROI.toFixed(1)}%</div>
          <div className="stat-label">Avg ROI</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🖱️</div>
          <div className="stat-value">{stats.totalClicks}</div>
          <div className="stat-label">Total Clicks</div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    return (
      <div className="chart-container">
        <div className="chart-header">
          <h3>Campaign Performance</h3>
          <div className="chart-legend">
            <div className="legend-item">
              <span className="legend-color impressions"></span>
              <span>Impressions</span>
            </div>
            <div className="legend-item">
              <span className="legend-color clicks"></span>
              <span>Clicks</span>
            </div>
          </div>
        </div>
        <div className="chart-bars">
          {campaigns.slice(0, 5).map((campaign, index) => (
            <div className="chart-bar-row" key={index}>
              <div className="bar-label">{campaign.name.substring(0, 10)}...</div>
              <div className="bars">
                <div 
                  className="bar impressions" 
                  style={{ width: `${Math.min(100, campaign.publicImpressions / 10)}%` }}
                >
                  <span className="bar-value">{campaign.publicImpressions}</span>
                </div>
                <div 
                  className="bar clicks" 
                  style={{ width: `${Math.min(100, campaign.publicClicks * 2)}%` }}
                >
                  <span className="bar-value">{campaign.publicClicks}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderRealTimeData = () => {
    return (
      <div className="realtime-container">
        <div className="realtime-header">
          <h3>Real-time Dashboard</h3>
          <div className="realtime-indicator">
            <div className="indicator-dot"></div>
            <span>Live</span>
          </div>
        </div>
        <div className="realtime-grid">
          <div className="realtime-item">
            <div className="realtime-label">Block Height</div>
            <div className="realtime-value">{Math.floor(Date.now() / 1000).toLocaleString()}</div>
          </div>
          <div className="realtime-item">
            <div className="realtime-label">FHE Operations</div>
            <div className="realtime-value">{campaigns.length * 2}</div>
          </div>
          <div className="realtime-item">
            <div className="realtime-label">Active Users</div>
            <div className="realtime-value">1</div>
          </div>
          <div className="realtime-item">
            <div className="realtime-label">Data Points</div>
            <div className="realtime-value">{campaigns.length * 3}</div>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Analytics...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>AdSpendFHE</h1>
          <div className="tagline">Private Web3 Ad Analytics</div>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleIsAvailable} 
            className="action-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={() => setShowGlossary(!showGlossary)} 
            className="action-btn"
          >
            Glossary
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Campaign
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE operations
            </div>
          </div>
        </div>
      )}
      
      {showGlossary && (
        <div className="glossary-modal">
          <div className="glossary-header">
            <h2>FHE Glossary</h2>
            <button onClick={() => setShowGlossary(false)} className="close-btn">&times;</button>
          </div>
          <div className="glossary-content">
            {glossaryTerms.map((term, index) => (
              <div className="glossary-term" key={index}>
                <div className="term-name">{term.term}</div>
                <div className="term-definition">{term.definition}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="dashboard-column">
          {renderStats()}
          {renderRealTimeData()}
        </div>
        
        <div className="dashboard-column">
          {renderChart()}
          
          <div className="campaigns-section">
            <div className="section-header">
              <h2>Ad Campaigns</h2>
              <div className="header-actions">
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="campaigns-list">
              {campaigns.length === 0 ? (
                <div className="no-campaigns">
                  <p>No campaigns found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect to Create" : "Create First Campaign"}
                  </button>
                </div>
              ) : campaigns.map((campaign, index) => (
                <div 
                  className={`campaign-item ${selectedCampaign?.id === campaign.id ? "selected" : ""} ${campaign.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedCampaign(campaign)}
                >
                  <div className="campaign-title">
                    {campaign.name}
                    {campaign.isVerified && <span className="verified-badge">✓</span>}
                  </div>
                  <div className="campaign-meta">
                    <span>Impressions: {campaign.publicImpressions}</span>
                    <span>Clicks: {campaign.publicClicks}</span>
                    <span>{new Date(campaign.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="campaign-status">
                    {campaign.isVerified ? 
                      `Spend: ${campaign.decryptedValue}` : 
                      "🔐 Encrypted"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateCampaign 
          onSubmit={createCampaign} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingCampaign} 
          campaignData={newCampaignData} 
          setCampaignData={setNewCampaignData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedCampaign && (
        <CampaignDetailModal 
          campaign={selectedCampaign} 
          onClose={() => { 
            setSelectedCampaign(null); 
            setDecryptedValue(null); 
          }} 
          decryptedValue={decryptedValue} 
          setDecryptedValue={setDecryptedValue} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedCampaign.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateCampaign: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  campaignData: any;
  setCampaignData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, campaignData, setCampaignData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'spend') {
      const intValue = value.replace(/[^\d]/g, '');
      setCampaignData({ ...campaignData, [name]: intValue });
    } else {
      setCampaignData({ ...campaignData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal">
        <div className="modal-header">
          <h2>New Ad Campaign</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Spend data encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Campaign Name *</label>
            <input 
              type="text" 
              name="name" 
              value={campaignData.name} 
              onChange={handleChange} 
              placeholder="Campaign name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Ad Spend (Integer) *</label>
            <input 
              type="number" 
              name="spend" 
              value={campaignData.spend} 
              onChange={handleChange} 
              placeholder="Spend amount..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Impressions *</label>
            <input 
              type="number" 
              min="0" 
              name="impressions" 
              value={campaignData.impressions} 
              onChange={handleChange} 
              placeholder="Impressions..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Clicks *</label>
            <input 
              type="number" 
              min="0" 
              name="clicks" 
              value={campaignData.clicks} 
              onChange={handleChange} 
              placeholder="Clicks..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={campaignData.description} 
              onChange={handleChange} 
              placeholder="Campaign description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !campaignData.name || !campaignData.spend || !campaignData.impressions || !campaignData.clicks} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Campaign"}
          </button>
        </div>
      </div>
    </div>
  );
};

const CampaignDetailModal: React.FC<{
  campaign: AdCampaignData;
  onClose: () => void;
  decryptedValue: number | null;
  setDecryptedValue: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ campaign, onClose, decryptedValue, setDecryptedValue, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedValue !== null) { 
      setDecryptedValue(null); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedValue(decrypted);
    }
  };

  const calculateROI = () => {
    const spend = campaign.isVerified ? campaign.decryptedValue : (decryptedValue || 0);
    if (!spend || spend === 0) return 0;
    return ((campaign.publicClicks * 0.1) / spend) * 100;
  };

  return (
    <div className="modal-overlay">
      <div className="detail-modal">
        <div className="modal-header">
          <h2>Campaign Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="campaign-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{campaign.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{campaign.creator.substring(0, 6)}...{campaign.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(campaign.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Impressions:</span>
              <strong>{campaign.publicImpressions}</strong>
            </div>
            <div className="info-item">
              <span>Clicks:</span>
              <strong>{campaign.publicClicks}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Spend Data</h3>
            
            <div className="data-row">
              <div className="data-label">Ad Spend:</div>
              <div className="data-value">
                {campaign.isVerified ? 
                  `${campaign.decryptedValue} (Verified)` : 
                  decryptedValue !== null ? 
                  `${decryptedValue} (Decrypted)` : 
                  "🔐 Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(campaign.isVerified || decryptedValue !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓"
                  ) : campaign.isVerified ? (
                    "✅"
                  ) : decryptedValue !== null ? (
                    "🔄"
                  ) : (
                    "🔓"
                  )}
                </button>
              )}
            </div>
            
            <div className="roi-display">
              <div className="roi-label">Estimated ROI:</div>
              <div className="roi-value">{calculateROI().toFixed(2)}%</div>
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Protected</strong>
                <p>Spend data encrypted on-chain with FHE</p>
              </div>
            </div>
          </div>
          
          {(campaign.isVerified || decryptedValue !== null) && (
            <div className="analysis-section">
              <h3>Performance Analysis</h3>
              <div className="metrics-grid">
                <div className="metric">
                  <div className="metric-label">CPC</div>
                  <div className="metric-value">
                    ${((campaign.isVerified ? campaign.decryptedValue : decryptedValue || 0) / campaign.publicClicks).toFixed(4)}
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-label">CTR</div>
                  <div className="metric-value">
                    {((campaign.publicClicks / campaign.publicImpressions) * 100).toFixed(2)}%
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-label">ROI</div>
                  <div className="metric-value">
                    {calculateROI().toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!campaign.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;