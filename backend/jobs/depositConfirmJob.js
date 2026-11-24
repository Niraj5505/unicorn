const Deposit = require('../models/Deposit');
const ledgerService = require('../services/ledgerService');
const { verifyUsdtDepositOnChain, PLATFORM_USDT_DEPOSIT_ADDRESS } = require('../services/blockchainService');

/**
 * Periodically confirm on-chain pending/confirming USDT BEP-20 deposits
 */
async function runDepositConfirmJob() {
  console.log(`[Deposit Confirm Job] Checking pending on-chain deposits at ${new Date().toISOString()}...`);
  
  const pendingCryptoDeposits = await Deposit.find({
    status: { $in: ['confirming', 'detected', 'pending'] },
    paymentMethod: { $in: ['USDT (BEP-20)', 'USDT', 'crypto'] },
    blockchainTxHash: { $exists: true, $ne: '' }
  });

  let confirmedCount = 0;

  for (const dep of pendingCryptoDeposits) {
    try {
      const verification = await verifyUsdtDepositOnChain(
        dep.blockchainTxHash,
        dep.destinationAddress || PLATFORM_USDT_DEPOSIT_ADDRESS
      );

      dep.confirmations = verification.confirmations || dep.confirmations;
      dep.blockNumber = verification.blockNumber || dep.blockNumber;
      dep.verificationDetails = verification;

      if (verification.status === 'failed' || verification.status === 'rejected') {
        dep.failureReason = verification.reason || '';
      }
      // Note: Deposits remain pending until manually approved by an Administrator.
      await dep.save();
    } catch (err) {
      console.warn(`[Deposit Confirm Job] Verification pending for tx ${dep.blockchainTxHash}:`, err.message);
    }
  }

  console.log(`[Deposit Confirm Job] Completed. Auto-confirmed ${confirmedCount} deposits.`);
  return { confirmedCount };
}

module.exports = {
  runDepositConfirmJob
};
