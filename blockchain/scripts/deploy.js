const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);

  const ModelNFT = await hre.ethers.getContractFactory("ModelNFT");
  const licenseNFT = await ModelNFT.deploy();
  await licenseNFT.waitForDeployment();
  const licenseAddress = await licenseNFT.getAddress();
  console.log(`✅ ModelNFT deployed to: ${licenseAddress}`);

  const NeuralToken = await hre.ethers.getContractFactory("NeuralToken");
  const neuralToken = await NeuralToken.deploy();
  await neuralToken.waitForDeployment();
  const neuralAddress = await neuralToken.getAddress();
  console.log(`✅ NeuralToken deployed to: ${neuralAddress}`);

  const ModelMarketplace = await hre.ethers.getContractFactory("ModelMarketplace");
  const marketplace = await ModelMarketplace.deploy(deployer.address, licenseAddress, neuralAddress);
  await marketplace.waitForDeployment();

  const address = await marketplace.getAddress();
  console.log(`✅ ModelMarketplace deployed to: ${address}`);
  await licenseNFT.transferOwnership(address);

  // Build contract data object
  const artifact = await hre.artifacts.readArtifact("ModelMarketplace");
  const nftArtifact = await hre.artifacts.readArtifact("ModelNFT");
  const neuralArtifact = await hre.artifacts.readArtifact("NeuralToken");
  const contractData = {
    address,
    abi: artifact.abi,
    network: hre.network.name,
    deployedAt: new Date().toISOString(),
  };
  const nftData = { address: licenseAddress, abi: nftArtifact.abi, network: hre.network.name, deployedAt: new Date().toISOString() };
  const neuralData = { address: neuralAddress, abi: neuralArtifact.abi, network: hre.network.name, deployedAt: new Date().toISOString() };

  // Save to frontend
  const frontendDir = path.join(__dirname, "../../frontend/src/contracts");
  fs.mkdirSync(frontendDir, { recursive: true });
  fs.writeFileSync(
    path.join(frontendDir, "ModelMarketplace.json"),
    JSON.stringify(contractData, null, 2)
  );
  fs.writeFileSync(path.join(frontendDir, "ModelNFT.json"), JSON.stringify(nftData, null, 2));
  fs.writeFileSync(path.join(frontendDir, "NeuralToken.json"), JSON.stringify(neuralData, null, 2));

  // Save to backend
  const backendDir = path.join(__dirname, "../../backend/contracts");
  fs.mkdirSync(backendDir, { recursive: true });
  fs.writeFileSync(
    path.join(backendDir, "ModelMarketplace.json"),
    JSON.stringify(contractData, null, 2)
  );
  fs.writeFileSync(path.join(backendDir, "ModelNFT.json"), JSON.stringify(nftData, null, 2));
  fs.writeFileSync(path.join(backendDir, "NeuralToken.json"), JSON.stringify(neuralData, null, 2));

  console.log("📄 Contract ABI + address saved to frontend/src/contracts/ and backend/contracts/");
  console.log("\n📋 Next steps:");
  console.log("   1. Copy the contract address above");
  console.log("   2. Update VITE_CONTRACT_ADDRESS in frontend/.env");
  console.log(`   3. Contract Address: ${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
