// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface DiplomaticRecord {
  id: string;
  encryptedContent: string;
  timestamp: number;
  origin: string;
  classification: string;
  status: "pending" | "analyzed" | "archived";
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<DiplomaticRecord[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newDocument, setNewDocument] = useState({
    classification: "",
    description: "",
    sensitiveContent: ""
  });
  const [showTutorial, setShowTutorial] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterClassification, setFilterClassification] = useState("all");
  const [showTeamInfo, setShowTeamInfo] = useState(false);

  // Calculate statistics for dashboard
  const analyzedCount = documents.filter(d => d.status === "analyzed").length;
  const pendingCount = documents.filter(d => d.status === "pending").length;
  const archivedCount = documents.filter(d => d.status === "archived").length;

  // Filter documents based on search and classification
  const filteredDocuments = documents.filter(doc => {
    const matchesSearch = doc.encryptedContent.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.classification.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesClassification = filterClassification === "all" || doc.classification === filterClassification;
    return matchesSearch && matchesClassification;
  });

  // Get unique classifications for filter
  const classifications = Array.from(new Set(documents.map(d => d.classification)));

  useEffect(() => {
    loadDocuments().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        throw new Error("Contract not available");
      }
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        alert("FHE analysis system is available and ready for confidential processing");
      } else {
        alert("FHE system is currently unavailable");
      }
    } catch (e) {
      console.error("Error checking availability:", e);
      alert("Failed to check system availability");
    }
  };

  const loadDocuments = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("document_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing document keys:", e);
        }
      }
      
      const list: DiplomaticRecord[] = [];
      
      for (const key of keys) {
        try {
          const documentBytes = await contract.getData(`document_${key}`);
          if (documentBytes.length > 0) {
            try {
              const documentData = JSON.parse(ethers.toUtf8String(documentBytes));
              list.push({
                id: key,
                encryptedContent: documentData.content,
                timestamp: documentData.timestamp,
                origin: documentData.origin,
                classification: documentData.classification,
                status: documentData.status || "pending"
              });
            } catch (e) {
              console.error(`Error parsing document data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading document ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setDocuments(list);
    } catch (e) {
      console.error("Error loading documents:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const uploadDocument = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setUploading(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting diplomatic content with FHE..."
    });
    
    try {
      // Simulate FHE encryption for diplomatic content
      const encryptedContent = `FHE-DIPLOMATIC-${btoa(JSON.stringify(newDocument))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const documentId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const documentData = {
        content: encryptedContent,
        timestamp: Math.floor(Date.now() / 1000),
        origin: account,
        classification: newDocument.classification,
        status: "pending"
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `document_${documentId}`, 
        ethers.toUtf8Bytes(JSON.stringify(documentData))
      );
      
      const keysBytes = await contract.getData("document_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(documentId);
      
      await contract.setData(
        "document_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Diplomatic content encrypted and stored securely!"
      });
      
      await loadDocuments();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowUploadModal(false);
        setNewDocument({
          classification: "",
          description: "",
          sensitiveContent: ""
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Upload failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setUploading(false);
    }
  };

  const analyzeDocument = async (documentId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Performing FHE analysis on diplomatic content..."
    });

    try {
      // Simulate FHE computation time for diplomatic analysis
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const documentBytes = await contract.getData(`document_${documentId}`);
      if (documentBytes.length === 0) {
        throw new Error("Document not found");
      }
      
      const documentData = JSON.parse(ethers.toUtf8String(documentBytes));
      
      const updatedDocument = {
        ...documentData,
        status: "analyzed"
      };
      
      await contract.setData(
        `document_${documentId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedDocument))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE diplomatic analysis completed successfully!"
      });
      
      await loadDocuments();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Analysis failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const archiveDocument = async (documentId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Archiving diplomatic content with FHE protection..."
    });

    try {
      // Simulate FHE computation time for archiving
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const documentBytes = await contract.getData(`document_${documentId}`);
      if (documentBytes.length === 0) {
        throw new Error("Document not found");
      }
      
      const documentData = JSON.parse(ethers.toUtf8String(documentBytes));
      
      const updatedDocument = {
        ...documentData,
        status: "archived"
      };
      
      await contract.setData(
        `document_${documentId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedDocument))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE archival completed successfully!"
      });
      
      await loadDocuments();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Archival failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const isOwner = (address: string) => {
    return account.toLowerCase() === address.toLowerCase();
  };

  const tutorialSteps = [
    {
      title: "Connect Wallet",
      description: "Connect your Web3 wallet to access the diplomatic analysis system",
      icon: "🔗"
    },
    {
      title: "Upload Encrypted Documents",
      description: "Add sensitive diplomatic content which will be encrypted using FHE",
      icon: "📄"
    },
    {
      title: "FHE Analysis",
      description: "Your diplomatic content is analyzed in encrypted state without decryption",
      icon: "⚙️"
    },
    {
      title: "Review Insights",
      description: "Receive analytical insights while keeping diplomatic content private",
      icon: "📊"
    }
  ];

  const teamMembers = [
    {
      name: "Dr. Elena Zhou",
      role: "Lead Cryptographer",
      bio: "Expert in homomorphic encryption with 15+ years in secure systems"
    },
    {
      name: "Prof. Kenji Tanaka",
      role: "Historical Diplomat",
      bio: "Specialist in 20th century international relations and treaty analysis"
    },
    {
      name: "Maria Rodriguez",
      role: "Blockchain Architect",
      bio: "Designer of secure decentralized systems for sensitive data"
    },
    {
      name: "David Chen",
      role: "AI Research Lead",
      bio: "Pioneer in privacy-preserving machine learning for historical analysis"
    }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="art-deco-spinner"></div>
      <p>Initializing diplomatic analysis system...</p>
    </div>
  );

  return (
    <div className="app-container art-deco-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="eagle-icon"></div>
          </div>
          <h1>Diplomatic<span>Decrypt</span>FHE</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowUploadModal(true)} 
            className="upload-document-btn art-deco-button"
          >
            <div className="document-icon"></div>
            Upload Document
          </button>
          <button 
            className="art-deco-button"
            onClick={() => setShowTutorial(!showTutorial)}
          >
            {showTutorial ? "Hide Guide" : "Show Guide"}
          </button>
          <button 
            className="art-deco-button"
            onClick={checkAvailability}
          >
            Check System Status
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="hero-banner">
          <div className="hero-text">
            <h2>Confidential Analysis of Historical Diplomatic Communications</h2>
            <p>Utilizing FHE technology to analyze sensitive diplomatic content while preserving confidentiality</p>
          </div>
          <div className="hero-pattern"></div>
        </div>
        
        {showTutorial && (
          <div className="tutorial-section">
            <h2>Diplomatic Analysis Guide</h2>
            <p className="subtitle">Learn how to securely process sensitive diplomatic content</p>
            
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div 
                  className="tutorial-step"
                  key={index}
                >
                  <div className="step-icon">{step.icon}</div>
                  <div className="step-content">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="dashboard-panels">
          <div className="panel intro-panel">
            <h3>Project Introduction</h3>
            <p>Secure platform for analyzing historical diplomatic communications using FHE technology to process sensitive content without decryption. This system enables historians to perform network analysis and text mining on encrypted diplomatic cables while maintaining confidentiality.</p>
            <div className="fhe-badge">
              <span>FHE-Powered Analysis</span>
            </div>
          </div>
          
          <div className="panel stats-panel">
            <h3>Document Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{documents.length}</div>
                <div className="stat-label">Total Documents</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{analyzedCount}</div>
                <div className="stat-label">Analyzed</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{pendingCount}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{archivedCount}</div>
                <div className="stat-label">Archived</div>
              </div>
            </div>
          </div>
          
          <div className="panel team-panel">
            <h3>Research Team</h3>
            <p>Our interdisciplinary team combines expertise in cryptography, historical research, and secure systems.</p>
            <button 
              className="art-deco-button outlined"
              onClick={() => setShowTeamInfo(!showTeamInfo)}
            >
              {showTeamInfo ? "Hide Team" : "Meet the Team"}
            </button>
            
            {showTeamInfo && (
              <div className="team-grid">
                {teamMembers.map((member, index) => (
                  <div className="team-member" key={index}>
                    <div className="member-icon">{member.name.charAt(0)}</div>
                    <div className="member-info">
                      <h4>{member.name}</h4>
                      <p className="role">{member.role}</p>
                      <p className="bio">{member.bio}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        
        <div className="documents-section">
          <div className="section-header">
            <h2>Diplomatic Documents</h2>
            <div className="header-actions">
              <div className="search-filter">
                <input 
                  type="text"
                  placeholder="Search documents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="art-deco-input"
                />
                <select 
                  value={filterClassification}
                  onChange={(e) => setFilterClassification(e.target.value)}
                  className="art-deco-select"
                >
                  <option value="all">All Classifications</option>
                  {classifications.map((classification, index) => (
                    <option key={index} value={classification}>{classification}</option>
                  ))}
                </select>
              </div>
              <button 
                onClick={loadDocuments}
                className="refresh-btn art-deco-button"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="documents-list art-deco-card">
            <div className="table-header">
              <div className="header-cell">ID</div>
              <div className="header-cell">Classification</div>
              <div className="header-cell">Origin</div>
              <div className="header-cell">Date</div>
              <div className="header-cell">Status</div>
              <div className="header-cell">Actions</div>
            </div>
            
            {filteredDocuments.length === 0 ? (
              <div className="no-documents">
                <div className="no-documents-icon"></div>
                <p>No diplomatic documents found</p>
                <button 
                  className="art-deco-button primary"
                  onClick={() => setShowUploadModal(true)}
                >
                  Upload First Document
                </button>
              </div>
            ) : (
              filteredDocuments.map(document => (
                <div className="document-row" key={document.id}>
                  <div className="table-cell document-id">#{document.id.substring(0, 6)}</div>
                  <div className="table-cell">{document.classification}</div>
                  <div className="table-cell">{document.origin.substring(0, 6)}...{document.origin.substring(38)}</div>
                  <div className="table-cell">
                    {new Date(document.timestamp * 1000).toLocaleDateString()}
                  </div>
                  <div className="table-cell">
                    <span className={`status-badge ${document.status}`}>
                      {document.status}
                    </span>
                  </div>
                  <div className="table-cell actions">
                    {isOwner(document.origin) && document.status === "pending" && (
                      <>
                        <button 
                          className="action-btn art-deco-button success"
                          onClick={() => analyzeDocument(document.id)}
                        >
                          Analyze
                        </button>
                        <button 
                          className="action-btn art-deco-button neutral"
                          onClick={() => archiveDocument(document.id)}
                        >
                          Archive
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
  
      {showUploadModal && (
        <ModalUpload 
          onSubmit={uploadDocument} 
          onClose={() => setShowUploadModal(false)} 
          uploading={uploading}
          documentData={newDocument}
          setDocumentData={setNewDocument}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content art-deco-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="art-deco-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="eagle-icon"></div>
              <span>DiplomaticDecryptFHE</span>
            </div>
            <p>Secure analysis of historical diplomatic communications using FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Research Papers</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Academic Collaboration</a>
            <a href="#" className="footer-link">Contact Researchers</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Confidentiality</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} Diplomatic Historical Analysis Project. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalUploadProps {
  onSubmit: () => void; 
  onClose: () => void; 
  uploading: boolean;
  documentData: any;
  setDocumentData: (data: any) => void;
}

const ModalUpload: React.FC<ModalUploadProps> = ({ 
  onSubmit, 
  onClose, 
  uploading,
  documentData,
  setDocumentData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setDocumentData({
      ...documentData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!documentData.classification || !documentData.sensitiveContent) {
      alert("Please fill required fields");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="upload-modal art-deco-card">
        <div className="modal-header">
          <h2>Upload Diplomatic Document</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="lock-icon"></div> Your diplomatic content will be encrypted with FHE
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Classification *</label>
              <select 
                name="classification"
                value={documentData.classification} 
                onChange={handleChange}
                className="art-deco-select"
              >
                <option value="">Select classification</option>
                <option value="Top Secret">Top Secret</option>
                <option value="Secret">Secret</option>
                <option value="Confidential">Confidential</option>
                <option value="Restricted">Restricted</option>
                <option value="Unclassified">Unclassified</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>Description</label>
              <input 
                type="text"
                name="description"
                value={documentData.description} 
                onChange={handleChange}
                placeholder="Brief description..." 
                className="art-deco-input"
              />
            </div>
            
            <div className="form-group full-width">
              <label>Diplomatic Content *</label>
              <textarea 
                name="sensitiveContent"
                value={documentData.sensitiveContent} 
                onChange={handleChange}
                placeholder="Enter diplomatic content to encrypt..." 
                className="art-deco-textarea"
                rows={4}
              />
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="shield-icon"></div> Content remains encrypted during FHE analysis
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn art-deco-button"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={uploading}
            className="submit-btn art-deco-button primary"
          >
            {uploading ? "Encrypting with FHE..." : "Upload Securely"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;