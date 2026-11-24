const router = require('express').Router();
const walletController = require('../controllers/wallet.controller');

// GET /api/wallet/balance - Retrieve wallet info and effective rate
router.get('/balance', walletController.getWalletBalance);

// GET /api/wallet/transactions/export - Export transaction logs as CSV
router.get('/transactions/export', walletController.exportTransactionsCsv);

// GET /api/wallet/transactions - Retrieve transaction logs
router.get('/transactions', walletController.getTransactionHistory);

// POST /api/wallet/admin/update - Super Admin updates an OEM's wallet settings
router.post('/admin/update', walletController.updateOemWallet);

// POST /api/wallet/transfer - OEM transfers credits to Dealer
router.post('/transfer', walletController.transferCredits);

// GET /api/wallet/admin/oems - Super Admin retrieves list of OEM wallets
router.get('/admin/oems', walletController.getOemsWallets);

// GET /api/wallet/oem/dealers - OEM retrieves list of Dealer wallets
router.get('/oem/dealers', walletController.getDealersWallets);

module.exports = router;
