// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "./ModelNFT.sol";

/// @title ModelMarketplace - A decentralized AI model marketplace
/// @notice Allows developers to list AI models and users to purchase access
contract ModelMarketplace is ReentrancyGuard {

    uint256 public constant CREATOR_ROYALTY_BPS = 1000;
    uint256 public constant BPS_DENOMINATOR = 10000;
    uint256 public constant NEURAL_PER_ETH = 1000;

    struct Model {
        uint256 id;
        address payable owner;
        string name;
        string description;
        string category;
        string ipfsHash;
        string modelHash;
        string verificationStatus;
        uint256 verificationScore;
        uint256 price; // in wei
        bool isActive;
        uint256 createdAt;
    }

    uint256 public modelCount;
    address payable public immutable platform;
    ModelNFT public immutable licenseNFT;
    IERC20 public immutable neuralToken;

    // modelId => Model
    mapping(uint256 => Model) public models;

    // modelId => buyer address => has access
    mapping(uint256 => mapping(address => bool)) private _access;

    // Events
    event ModelListed(
        uint256 indexed id,
        address indexed owner,
        string name,
        uint256 price,
        string ipfsHash
    );
    event ModelPurchased(
        uint256 indexed id,
        address indexed buyer,
        address indexed seller,
        uint256 price
    );
    event LicenseMinted(uint256 indexed modelId, address indexed buyer, uint256 amount);
    event NeuralPurchase(uint256 indexed modelId, address indexed buyer, uint256 tokenAmount);

    constructor(address payable _platform, address _licenseNFT, address _neuralToken) {
        require(_platform != address(0), "Platform required");
        require(_licenseNFT != address(0), "License NFT required");
        require(_neuralToken != address(0), "NEURAL token required");
        platform = _platform;
        licenseNFT = ModelNFT(_licenseNFT);
        neuralToken = IERC20(_neuralToken);
    }

    // ─── Developer Actions ──────────────────────────────────────────────────────

    /// @notice List a new AI model on the marketplace
    function uploadModel(
        string calldata _name,
        string calldata _description,
        string calldata _category,
        string calldata _ipfsHash,
        string calldata _modelHash,
        string calldata _verificationStatus,
        uint256 _verificationScore,
        uint256 _price
    ) external returns (uint256) {
        require(bytes(_name).length > 0, "Name required");
        require(bytes(_ipfsHash).length > 0, "IPFS hash required");

        modelCount++;
        models[modelCount] = Model({
            id: modelCount,
            owner: payable(msg.sender),
            name: _name,
            description: _description,
            category: _category,
            ipfsHash: _ipfsHash,
            modelHash: _modelHash,
            verificationStatus: _verificationStatus,
            verificationScore: _verificationScore,
            price: _price,
            isActive: true,
            createdAt: block.timestamp
        });

        // Owner always has access to their own model
        _access[modelCount][msg.sender] = true;

        emit ModelListed(modelCount, msg.sender, _name, _price, _ipfsHash);
        return modelCount;
    }

    // ─── Buyer Actions ──────────────────────────────────────────────────────────

    /// @notice Purchase access to an AI model
    function buyModel(uint256 _modelId) external payable nonReentrant {
        Model storage model = models[_modelId];
        require(model.isActive, "Model not active");
        require(msg.sender != model.owner, "Owner already has access");
        require(!_access[_modelId][msg.sender], "Already purchased");
        require(msg.value >= model.price, "Insufficient ETH sent");

        _access[_modelId][msg.sender] = true;
        uint256 creatorAmount = (msg.value * CREATOR_ROYALTY_BPS) / BPS_DENOMINATOR;
        uint256 platformAmount = msg.value - creatorAmount;
        (bool creatorPaid, ) = model.owner.call{value: creatorAmount}("");
        require(creatorPaid, "Creator payment failed");
        (bool platformPaid, ) = platform.call{value: platformAmount}("");
        require(platformPaid, "Platform payment failed");
        licenseNFT.mint(msg.sender, _modelId, 1, "");

        emit ModelPurchased(_modelId, msg.sender, model.owner, msg.value);
        emit LicenseMinted(_modelId, msg.sender, 1);
    }

    /// @notice Purchase a model with NEURAL; ETH remains the primary payment option.
    function buyModelWithNeural(uint256 _modelId) external nonReentrant {
        Model storage model = models[_modelId];
        require(model.isActive, "Model not active");
        require(msg.sender != model.owner, "Owner already has access");
        require(!_access[_modelId][msg.sender], "Already purchased");
        uint256 tokenAmount = model.price * NEURAL_PER_ETH;
        require(neuralToken.transferFrom(msg.sender, address(this), tokenAmount), "NEURAL payment failed");

        _access[_modelId][msg.sender] = true;
        uint256 creatorAmount = (tokenAmount * CREATOR_ROYALTY_BPS) / BPS_DENOMINATOR;
        require(neuralToken.transfer(model.owner, creatorAmount), "Creator token payment failed");
        require(neuralToken.transfer(platform, tokenAmount - creatorAmount), "Platform token payment failed");
        licenseNFT.mint(msg.sender, _modelId, 1, "");

        emit NeuralPurchase(_modelId, msg.sender, tokenAmount);
        emit LicenseMinted(_modelId, msg.sender, 1);
    }

    // ─── View Functions ─────────────────────────────────────────────────────────

    /// @notice Check if a user has access to a model
    function checkAccess(uint256 _modelId, address _user) external view returns (bool) {
        return _access[_modelId][_user];
    }

    /// @notice Get a model's full details
    function getModel(uint256 _modelId) external view returns (
        uint256 id,
        address owner,
        string memory name,
        string memory description,
        string memory category,
        string memory ipfsHash,
        string memory modelHash,
        string memory verificationStatus,
        uint256 verificationScore,
        uint256 price,
        bool isActive,
        uint256 createdAt
    ) {
        Model storage m = models[_modelId];
        require(m.id != 0, "Model does not exist");
        return (m.id, m.owner, m.name, m.description, m.category, m.ipfsHash, m.modelHash, m.verificationStatus, m.verificationScore, m.price, m.isActive, m.createdAt);
    }

    /// @notice Get total number of models listed
    function getModelCount() external view returns (uint256) {
        return modelCount;
    }

    /// @notice Deactivate a model (owner only)
    function deactivateModel(uint256 _modelId) external {
        require(models[_modelId].owner == msg.sender, "Not the owner");
        models[_modelId].isActive = false;
    }
}
