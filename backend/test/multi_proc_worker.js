const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const ledgerService = require('../services/ledgerService');
const investmentController = require('../controllers/investmentController');

async function main() {
  const [, , mode, arg1, arg2, arg3, arg4] = process.argv;
  await connectDB();

  try {
    if (mode === 'credit') {
      const res = await ledgerService.credit({
        userId: arg1,
        walletType: arg2,
        amount: Number(arg3),
        type: arg4,
        description: `MultiProc ${arg4}`
      });
      console.log(JSON.stringify({ ok: true, res: { cappedOut: res?.cappedOut, amountCredited: res?.amountCredited, duplicate: res?.duplicate } }));
    } else if (mode === 'credit_idem') {
      const res = await ledgerService.credit({
        userId: arg1,
        walletType: 'referral',
        amount: Number(arg2),
        type: 'rank_reward',
        description: 'MultiProc Idem',
        idempotencyKey: arg3
      });
      console.log(JSON.stringify({ ok: true, duplicate: Boolean(res?.duplicate), amountCredited: res?.amountCredited || 0 }));
    } else if (mode === 'approve_inv') {
      let errMsg = null;
      let ok = false;
      await investmentController.approveInvestment(
        { params: { id: arg1 }, body: {}, user: { _id: arg2 } },
        { status: () => ({ json: () => {} }), json: () => { ok = true; } },
        (e) => { errMsg = e?.message || 'err'; }
      );
      console.log(JSON.stringify({ ok, errMsg }));
    } else if (mode === 'reverse_tx') {
      try {
        const res = await ledgerService.reverseIncomeTransaction(arg1, arg2, 'MultiProc Reversal');
        console.log(JSON.stringify({ ok: true, status: res?.incomeCapSummary?.incomeStatus }));
      } catch (e) {
        console.log(JSON.stringify({ ok: false, errMsg: e.message }));
      }
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, crash: err.message }));
  process.exit(1);
});
