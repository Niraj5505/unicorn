const mongoose = require('mongoose');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { isEligibleIncomeType, calculateAllowedIncomeCredit, syncUserIncomeStatus } = require('./incomeCapService');
const ApiError = require('../utils/ApiError');

/**
 * Normalizes wallet type string to the 2 canonical wallets: MAIN | INCOME
 */
function normalizeType(walletType) {
  const clean = String(walletType || 'MAIN').toUpperCase();
  if (clean.includes('INC') || clean.includes('ROI') || clean.includes('REF') || clean.includes('BON')) {
    return 'INCOME';
  }
  return 'MAIN';
}

/**
 * Gets or creates the individual ledger account document for a user.
 * Strictly enforces 2 Wallets per User: MAIN and INCOME.
 * Auto-consolidates any legacy ROI/REFERRAL wallet balances into INCOME once.
 */
async function getOrCreateAccount(userId, walletType, session = null) {
  const type = normalizeType(walletType);
  const query = Wallet.findOne({ userId, type });
  if (session) query.session(session);
  let account = await query;

  if (!account) {
    const [created] = await Wallet.create(
      [
        {
          userId,
          type,
          balance: 0,
          reservedWithdrawal: 0,
          balanceUNC: type === 'MAIN' ? 100 : 0, // 100 welcome UNC tokens on MAIN
          balanceINR: 0,
          mainBalance: 0,
          incomeBalance: 0,
          roiBalance: 0,
          referralBalance: 0,
          uncBalance: type === 'MAIN' ? 100 : 0
        }
      ],
      session ? { session } : {}
    );
    account = created;
  }

  // One-time consolidation of any legacy ROI / REFERRAL wallets into the single INCOME wallet
  if (type === 'INCOME') {
    const legacyQuery = Wallet.find({
      userId,
      type: { $in: ['ROI', 'roi', 'REFERRAL', 'referral'] },
      $or: [{ balance: { $gt: 0 } }, { reservedWithdrawal: { $gt: 0 } }]
    });
    if (session) legacyQuery.session(session);
    const legacyWallets = await legacyQuery;

    if (legacyWallets.length > 0) {
      let addBalance = 0;
      let addReserved = 0;
      for (const lw of legacyWallets) {
        addBalance = roundCurrency(addBalance + Number(lw.balance || 0));
        addReserved = roundCurrency(addReserved + Number(lw.reservedWithdrawal || 0));
        lw.balance = 0;
        lw.balanceINR = 0;
        lw.roiBalance = 0;
        lw.referralBalance = 0;
        lw.reservedWithdrawal = 0;
        lw.lockedBalance = 0;
        await lw.save(session ? { session } : {});
      }
      if (addBalance > 0 || addReserved > 0) {
        account.balance = roundCurrency(Number(account.balance || 0) + addBalance);
        account.balanceINR = account.balance;
        account.incomeBalance = account.balance;
        account.reservedWithdrawal = roundCurrency(Number(account.reservedWithdrawal || 0) + addReserved);
        account.lockedBalance = account.reservedWithdrawal;
        await account.save(session ? { session } : {});
      }
    }
  }

  return account;
}

/**
 * Computes withdrawable/available balance excluding any funds reserved for pending withdrawals.
 */
function getAvailableBalance(account) {
  if (!account) return 0;
  return Math.max(0, Number(account.balance ?? account.balanceINR ?? 0) - Number(account.reservedWithdrawal || 0));
}

/**
 * Ensures all 3 distinct wallet accounts exist (MAIN, REFERRAL, ROI)
 * and returns a unified state object compatible with existing frontend queries
 */
async function getOrCreateWallet(userId) {
  const [main, income] = await Promise.all([
    getOrCreateAccount(userId, 'MAIN'),
    getOrCreateAccount(userId, 'INCOME')
  ]);

  const mainAvail = getAvailableBalance(main);
  const incomeAvail = getAvailableBalance(income);

  return {
    _id: main._id,
    userId,
    main,
    income,
    mainBalance: mainAvail,
    incomeBalance: incomeAvail,
    roiBalance: incomeAvail,
    referralBalance: 0,
    uncBalance: main.balanceUNC || 0,
    reservedWithdrawal: (main.reservedWithdrawal || 0) + (income.reservedWithdrawal || 0),
    balanceINR: mainAvail,
    balanceUNC: main.balanceUNC || 0,
    async save() {
      await Promise.all([main.save(), income.save()]);
    }
  };
}

function roundCurrency(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}

/**
 * Credits funds into a user wallet and writes an immutable double-entry ledger record
 */
exports.credit = async ({
  userId,
  walletType,
  amount,
  type,
  referenceId = '',
  description,
  subtitle = '',
  txHash = '',
  idempotencyKey = null,
  session: externalSession = null
}) => {
  const numAmount = roundCurrency(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new ApiError(400, 'Invalid credit amount. Must be positive.');
  }

  // Fast-path idempotency check
  if (idempotencyKey) {
    const existing = await Transaction.findOne({ idempotencyKey });
    if (existing) {
      return { transaction: existing, duplicate: true };
    }
  }

  const accountType = normalizeType(walletType);
  const baseAccount = await getOrCreateAccount(userId, accountType, externalSession);
  const isUnc = String(walletType).toLowerCase() === 'unc';

  const incFields = isUnc
    ? { balanceUNC: numAmount, uncBalance: numAmount }
    : {
        balance: numAmount,
        balanceINR: numAmount,
        ...(accountType === 'MAIN' ? { mainBalance: numAmount } : {}),
        ...(accountType === 'ROI' ? { roiBalance: numAmount } : {}),
        ...(accountType === 'REFERRAL' ? { referralBalance: numAmount } : {})
      };

  const executeAtomicCredit = async (session = null) => {
    if (idempotencyKey) {
      const existingInSession = await Transaction.findOne({ idempotencyKey }).session(session);
      if (existingInSession) {
        return { transaction: existingInSession, duplicate: true, amountCredited: 0 };
      }
    }

    let effectiveAmount = numAmount;
    let isPartialCap = false;
    let nextIncomeStatus = null;
    let effectiveSubtitle = subtitle;
    const isIncomeCredit = !isUnc && isEligibleIncomeType(type);

    if (isIncomeCredit) {
      const capCheck = await calculateAllowedIncomeCredit(userId, numAmount, session);
      if (capCheck.cappedOut || capCheck.allowedAmount <= 0) {
        const statusUpdate = { incomeStatus: capCheck.newStatus };
        if (capCheck.newStatus === 'MAX_LIMIT_REACHED') {
          statusUpdate.incomeStoppedAt = capCheck.summary?.incomeStoppedAt || new Date();
        }
        await User.findByIdAndUpdate(userId, { $set: statusUpdate }, { session });
        return {
          cappedOut: true,
          amountCredited: 0,
          requestedAmount: numAmount,
          incomeStatus: capCheck.newStatus,
          capReason: capCheck.reason,
          transaction: null
        };
      }
      effectiveAmount = capCheck.allowedAmount;
      isPartialCap = capCheck.isPartial;
      nextIncomeStatus = capCheck.newStatus;
      if (isPartialCap) {
        effectiveSubtitle = `${subtitle ? subtitle + ' · ' : ''}Capped at 3X limit (₹${effectiveAmount.toLocaleString('en-IN')} of ₹${numAmount.toLocaleString('en-IN')})`;
      }
    }

    const effectiveIncFields = isUnc
      ? { balanceUNC: effectiveAmount, uncBalance: effectiveAmount }
      : {
          balance: effectiveAmount,
          balanceINR: effectiveAmount,
          ...(accountType === 'MAIN' ? { mainBalance: effectiveAmount } : {}),
          ...(accountType === 'INCOME' ? { incomeBalance: effectiveAmount } : {})
        };

    const updatedAccount = await Wallet.findOneAndUpdate(
      { _id: baseAccount._id },
      { $inc: effectiveIncFields },
      { new: true, session }
    );

    const balanceAfter = roundCurrency(isUnc ? (updatedAccount.balanceUNC || 0) : updatedAccount.balance);
    const balanceBefore = roundCurrency(balanceAfter - effectiveAmount);

    const [createdTx] = await Transaction.create(
      [
        {
          walletId: updatedAccount._id,
          userId,
          walletType: accountType,
          type,
          amount: effectiveAmount,
          amountINR: effectiveAmount,
          requestedAmount: isPartialCap ? numAmount : null,
          amountUNC: isUnc ? effectiveAmount : 0,
          amountFormatted: `+₹${effectiveAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
          direction: 'CREDIT',
          entryType: 'credit',
          balanceBefore,
          balanceAfter,
          referenceId,
          description,
          subtitle: effectiveSubtitle,
          status: 'completed',
          txHash,
          idempotencyKey: idempotencyKey || undefined
        }
      ],
      { session }
    );

    if (isIncomeCredit && nextIncomeStatus) {
      const statusUpdate = {
        incomeStatus: nextIncomeStatus,
        incomeStoppedAt: nextIncomeStatus === 'MAX_LIMIT_REACHED' ? new Date() : null
      };
      await User.findByIdAndUpdate(userId, { $set: statusUpdate }, { session });
    }

    return {
      wallet: updatedAccount,
      transaction: createdTx,
      amountCredited: effectiveAmount,
      requestedAmount: numAmount,
      isPartialCap,
      incomeStatus: nextIncomeStatus
    };
  };

  if (externalSession) {
    return await executeAtomicCredit(externalSession);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result = null;
    await session.withTransaction(async () => {
      result = await executeAtomicCredit(session);
    });
    return result;
  } catch (err) {
    if (err && (err.code === 11000 || String(err.message || '').includes('E11000')) && idempotencyKey) {
      const existing = await Transaction.findOne({ idempotencyKey });
      if (existing) {
        return { transaction: existing, duplicate: true };
      }
    }
    // Fallback for standalone MongoDB without replica set support
    if (err && (err.code === 20 || String(err.message || '').includes('replica set'))) {
      if (idempotencyKey) {
        try {
          const preBalance = roundCurrency(isUnc ? (baseAccount.balanceUNC || 0) : baseAccount.balance);
          const createdTx = await Transaction.create({
            walletId: baseAccount._id,
            userId,
            walletType: accountType,
            type,
            amount: numAmount,
            amountINR: numAmount,
            amountUNC: isUnc ? numAmount : 0,
            amountFormatted: `+₹${numAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
            direction: 'CREDIT',
            entryType: 'credit',
            balanceBefore: preBalance,
            balanceAfter: roundCurrency(preBalance + numAmount),
            referenceId,
            description,
            subtitle,
            status: 'completed',
            txHash,
            idempotencyKey
          });
          const updatedAccount = await Wallet.findOneAndUpdate(
            { _id: baseAccount._id },
            { $inc: incFields },
            { new: true }
          );
          return { wallet: updatedAccount, transaction: createdTx };
        } catch (fallbackErr) {
          if (fallbackErr && fallbackErr.code === 11000) {
            const existing = await Transaction.findOne({ idempotencyKey });
            if (existing) return { transaction: existing, duplicate: true };
          }
          throw fallbackErr;
        }
      }
      return executeAtomicCredit(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

/**
 * Debits funds from a user wallet with strict overdraft prevention
 */
exports.debit = async ({
  userId,
  walletType,
  amount,
  type,
  referenceId = '',
  description,
  subtitle = '',
  txHash = '',
  idempotencyKey = null,
  session: externalSession = null
}) => {
  const numAmount = roundCurrency(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new ApiError(400, 'Invalid debit amount. Must be positive.');
  }

  const accountType = normalizeType(walletType);
  const account = await getOrCreateAccount(userId, accountType);

  const available = getAvailableBalance(account);
  if (available < numAmount) {
    throw new ApiError(
      400,
      `Insufficient available funds in ${accountType} wallet. Available: ₹${available.toLocaleString('en-IN')}`
    );
  }

  const balanceBefore = roundCurrency(account.balance);
  const balanceAfter = roundCurrency(balanceBefore - numAmount);

  account.balance = balanceAfter;
  account.balanceINR = balanceAfter;
  if (accountType === 'MAIN') account.mainBalance = balanceAfter;
  if (accountType === 'INCOME') account.incomeBalance = balanceAfter;
  if (accountType === 'ROI') account.roiBalance = balanceAfter;
  if (accountType === 'REFERRAL') account.referralBalance = balanceAfter;

  await account.save();

  const transaction = await Transaction.create({
    walletId: account._id,
    userId,
    walletType: accountType,
    type,
    amount: numAmount,
    amountINR: numAmount,
    amountFormatted: `-₹${numAmount.toLocaleString('en-IN')}`,
    direction: 'DEBIT',
    entryType: 'debit',
    balanceBefore,
    balanceAfter,
    referenceId,
    description,
    subtitle,
    status: 'completed',
    txHash,
    idempotencyKey: idempotencyKey || undefined
  });

  return { wallet: account, transaction };
};

/**
 * Reserves withdrawal funds: moves funds from available balance to reservedWithdrawal
 * to strictly prevent double-spending
 */
exports.reserveForWithdrawal = async (userId, walletType, amount) => {
  const numAmount = roundCurrency(amount);
  const accountType = normalizeType(walletType);
  const account = await getOrCreateAccount(userId, accountType);

  const available = getAvailableBalance(account);
  if (available < numAmount) {
    throw new ApiError(
      400,
      `Insufficient available funds in ${accountType} wallet. Available: ₹${available.toLocaleString('en-IN')}`
    );
  }

  account.reservedWithdrawal = roundCurrency((account.reservedWithdrawal || 0) + numAmount);
  account.lockedBalance = account.reservedWithdrawal;
  await account.save();

  return account;
};

/**
 * Releases reserved funds back to available balance if withdrawal is rejected
 */
exports.releaseReservedWithdrawal = async (userId, walletType, amount) => {
  const numAmount = roundCurrency(amount);
  const accountType = normalizeType(walletType);
  const account = await getOrCreateAccount(userId, accountType);

  account.reservedWithdrawal = Math.max(0, roundCurrency((account.reservedWithdrawal || 0) - numAmount));
  account.lockedBalance = account.reservedWithdrawal;
  await account.save();

  return account;
};

/**
 * Finalizes payout by clearing reserved amount and deducting from balance
 */
exports.finalizeWithdrawal = async (userId, walletType, amount) => {
  const numAmount = roundCurrency(amount);
  const accountType = normalizeType(walletType);
  const account = await getOrCreateAccount(userId, accountType);

  account.reservedWithdrawal = Math.max(0, roundCurrency((account.reservedWithdrawal || 0) - numAmount));
  account.balance = Math.max(0, roundCurrency(account.balance - numAmount));
  account.balanceINR = account.balance;
  account.lockedBalance = account.reservedWithdrawal;
  if (accountType === 'MAIN') account.mainBalance = account.balance;
  if (accountType === 'INCOME') account.incomeBalance = account.balance;
  if (accountType === 'ROI') account.roiBalance = account.balance;
  if (accountType === 'REFERRAL') account.referralBalance = account.balance;
  await account.save();

  return account;
};

exports.reverseIncomeTransaction = async (transactionId, adminId, reason = 'Reversed by administrator') => {
  const AuditLog = require('../models/AuditLog');
  const { ELIGIBLE_INCOME_TYPES } = require('./incomeCapService');

  const session = await mongoose.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const tx = await Transaction.findOneAndUpdate(
        {
          _id: transactionId,
          entryType: 'credit',
          status: 'completed',
          type: { $in: ELIGIBLE_INCOME_TYPES }
        },
        { $set: { status: 'reversed' } },
        { new: true, session }
      );

      if (!tx) {
        throw new ApiError(404, 'Completed eligible income transaction not found or already reversed.');
      }

      const accountType = normalizeType(tx.walletType);
      const decAmt = -roundCurrency(tx.amount);
      const decFields = {
        balance: decAmt,
        balanceINR: decAmt,
        ...(accountType === 'MAIN' ? { mainBalance: decAmt } : {}),
        ...(accountType === 'INCOME' ? { incomeBalance: decAmt } : {}),
        ...(accountType === 'ROI' ? { roiBalance: decAmt } : {}),
        ...(accountType === 'REFERRAL' ? { referralBalance: decAmt } : {})
      };

      const wallet = await Wallet.findOneAndUpdate(
        { userId: tx.userId, type: accountType },
        { $inc: decFields },
        { new: true, session }
      );

      const summary = await syncUserIncomeStatus(tx.userId, session);

      await AuditLog.create(
        [
          {
            performedBy: adminId || tx.userId,
            action: 'REVERSE_INCOME_TRANSACTION',
            entityType: 'Transaction',
            entityId: tx._id,
            details: {
              userId: tx.userId,
              amount: tx.amount,
              type: tx.type,
              reason,
              recalculatedIncomeStatus: summary.incomeStatus,
              recalculatedRemainingIncome: summary.remainingIncome
            }
          }
        ],
        { session }
      );

      result = { transaction: tx, wallet, incomeCapSummary: summary };
    });
    return result;
  } finally {
    await session.endSession();
  }
};

exports.getAvailableBalance = getAvailableBalance;
exports.getOrCreateWallet = getOrCreateWallet;
exports.getOrCreateAccount = getOrCreateAccount;
