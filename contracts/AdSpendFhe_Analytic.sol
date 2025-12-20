pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract AdSpendFhe_Analytic is ZamaEthereumConfig {
    
    struct AdSpendData {
        string campaignName;                    
        euint32 encryptedSpend;        
        uint256 impressions;          
        uint256 clicks;          
        string adContent;            
        address advertiser;               
        uint256 timestamp;             
        uint32 decryptedSpend; 
        bool isVerified; 
    }
    

    mapping(string => AdSpendData) public adSpendData;
    
    string[] public campaignIds;
    
    event AdSpendDataCreated(string indexed campaignId, address indexed advertiser);
    event DecryptionVerified(string indexed campaignId, uint32 decryptedSpend);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAdSpendData(
        string calldata campaignId,
        string calldata campaignName,
        externalEuint32 encryptedSpend,
        bytes calldata inputProof,
        uint256 impressions,
        uint256 clicks,
        string calldata adContent
    ) external {
        require(bytes(adSpendData[campaignId].campaignName).length == 0, "Ad spend data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedSpend, inputProof)), "Invalid encrypted input");
        
        adSpendData[campaignId] = AdSpendData({
            campaignName: campaignName,
            encryptedSpend: FHE.fromExternal(encryptedSpend, inputProof),
            impressions: impressions,
            clicks: clicks,
            adContent: adContent,
            advertiser: msg.sender,
            timestamp: block.timestamp,
            decryptedSpend: 0,
            isVerified: false
        });
        
        FHE.allowThis(adSpendData[campaignId].encryptedSpend);
        
        FHE.makePubliclyDecryptable(adSpendData[campaignId].encryptedSpend);
        
        campaignIds.push(campaignId);
        
        emit AdSpendDataCreated(campaignId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata campaignId, 
        bytes memory abiEncodedClearSpend,
        bytes memory decryptionProof
    ) external {
        require(bytes(adSpendData[campaignId].campaignName).length > 0, "Ad spend data does not exist");
        require(!adSpendData[campaignId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(adSpendData[campaignId].encryptedSpend);
        
        FHE.checkSignatures(cts, abiEncodedClearSpend, decryptionProof);
        
        uint32 decodedSpend = abi.decode(abiEncodedClearSpend, (uint32));
        
        adSpendData[campaignId].decryptedSpend = decodedSpend;
        adSpendData[campaignId].isVerified = true;
        
        emit DecryptionVerified(campaignId, decodedSpend);
    }
    
    function getEncryptedSpend(string calldata campaignId) external view returns (euint32) {
        require(bytes(adSpendData[campaignId].campaignName).length > 0, "Ad spend data does not exist");
        return adSpendData[campaignId].encryptedSpend;
    }
    
    function getAdSpendData(string calldata campaignId) external view returns (
        string memory campaignName,
        uint256 impressions,
        uint256 clicks,
        string memory adContent,
        address advertiser,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedSpend
    ) {
        require(bytes(adSpendData[campaignId].campaignName).length > 0, "Ad spend data does not exist");
        AdSpendData storage data = adSpendData[campaignId];
        
        return (
            data.campaignName,
            data.impressions,
            data.clicks,
            data.adContent,
            data.advertiser,
            data.timestamp,
            data.isVerified,
            data.decryptedSpend
        );
    }
    
    function getAllCampaignIds() external view returns (string[] memory) {
        return campaignIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}