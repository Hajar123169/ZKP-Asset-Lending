// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @title Prêt de matériel universitaire sans ZKP, groupe 10
/// @notice Démonstration locale. Le code fictif apparaît dans les données de la transaction.
contract AssetLending {
    // 1. Un actif n'a qu'un emprunteur à la fois. L'adresse zéro indique un actif libre.
    struct Asset {
        string name;
        address borrower;
    }

    address public immutable admin;
    mapping(string => Asset) private assets;
    mapping(address => bytes32) public authorizationHash;
    mapping(address => mapping(uint256 => bool)) public usedRequests;

    event AssetAdded(string assetId, string name);
    event AuthorizationChanged(address indexed student, bool authorized);
    event AssetBorrowed(string assetId, address indexed borrower, uint256 requestId);
    event AssetReturned(string assetId, address indexed borrower);

    constructor() {
        admin = msg.sender;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "Admin uniquement");
        _;
    }

    // 2. Le compte qui déploie le contrat gère le matériel et les autorisations.
    function addAsset(string calldata assetId, string calldata name) external onlyAdmin {
        require(bytes(assetId).length > 0 && bytes(name).length > 0, "Identifiant ou nom vide");
        require(bytes(assets[assetId].name).length == 0, "Actif deja enregistre");
        assets[assetId] = Asset(name, address(0));
        emit AssetAdded(assetId, name);
    }

    /// @param digest Empreinte SHA-256 du code fictif. La valeur zéro révoque le droit.
    function setAuthorization(address student, bytes32 digest) external onlyAdmin {
        require(student != address(0), "Adresse invalide");
        authorizationHash[student] = digest;
        emit AuthorizationChanged(student, digest != bytes32(0));
    }

    // 3. Le contrôle direct caractérise cette version sans preuve.
    // Le code est réutilisable par son titulaire. Chaque demande a un numéro unique par compte.
    function borrowAsset(
        string calldata assetId,
        string calldata demoCode,
        uint256 requestId
    ) external {
        Asset storage asset = assets[assetId];
        require(bytes(asset.name).length > 0, "Actif inconnu");
        require(asset.borrower == address(0), "Actif deja emprunte");
        require(!usedRequests[msg.sender][requestId], "Demande deja utilisee");

        bytes32 expected = authorizationHash[msg.sender];
        require(expected != bytes32(0), "Compte non autorise");
        require(bytes(demoCode).length > 0 && sha256(bytes(demoCode)) == expected,
            "Autorisation invalide");

        usedRequests[msg.sender][requestId] = true;
        asset.borrower = msg.sender;
        emit AssetBorrowed(assetId, msg.sender, requestId);
    }

    // 4. Une révocation empêche de nouveaux prêts mais ne bloque pas la restitution.
    function returnAsset(string calldata assetId) external {
        Asset storage asset = assets[assetId];
        require(bytes(asset.name).length > 0, "Actif inconnu");
        require(asset.borrower == msg.sender, "Retour reserve a l emprunteur");
        asset.borrower = address(0);
        emit AssetReturned(assetId, msg.sender);
    }

    // 5. L'interface lit l'état de l'actif sans modifier la blockchain.
    function getAsset(string calldata assetId)
        external view returns (string memory name, bool available, address borrower)
    {
        Asset storage asset = assets[assetId];
        require(bytes(asset.name).length > 0, "Actif inconnu");
        return (asset.name, asset.borrower == address(0), asset.borrower);
    }
}
