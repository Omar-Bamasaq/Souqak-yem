import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import Wallet from '../models/Wallet.js';
import Withdrawal from '../models/Withdrawal.js';
import ReferralCommission from '../models/ReferralCommission.js';
import ReferralProfile from '../models/ReferralProfile.js';
import SystemSettings from '../models/SystemSettings.js';
import { getExchangeRate } from '../utils/exchangeRates.js';
import { deductAvailableBalance, withFinancialTransaction } from './walletService.js';
import { reserveReferralCommissions } from './referralService.js';

const minimums = { YER: 1000, YER_ADEN: 1000, YER_SANAA: 1000, SAR: 2.5, USD: 1 };
const digest = (value) => createHash('sha256').update(value).digest('hex');
const location = (value) => value && value !== 'null' ? value : undefined;
export const isWithdrawalKey = (key) => typeof key === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(key);
const withdrawalId = (user, key) => new mongoose.Types.ObjectId(digest(`wallet-withdrawal:${user}:${key}`).slice(0, 24));

export function findWalletWithdrawal(user, key) {
  const userId = new mongoose.Types.ObjectId(user);
  return Withdrawal.findOne({ _id: withdrawalId(userId, key), user: userId });
}

export async function submitWalletWithdrawal(user, fields, key, file) {
  const { amount, currency, receiptType, bankName, accountName, accountNumber, accountCurrency, governorateId, cityId, phoneNumber } = fields;
  if (key !== undefined && !isWithdrawalKey(key)) {
    return { error: 'مفتاح منع تكرار السحب غير صالح.' };
  }
  if (!['number', 'string'].includes(typeof amount)
      || ![currency, receiptType, bankName, accountName, phoneNumber].every((value) => typeof value === 'string' && value.trim())
      || !['bank_account', 'exchange_transfer'].includes(receiptType)
      || [accountNumber, accountCurrency, governorateId, cityId].some((value) => value !== undefined && typeof value !== 'string')
      || [governorateId, cityId].some((value) => location(value) && !mongoose.isObjectIdOrHexString(value))) {
    return { error: 'يرجى إكمال بيانات السحب بشكل صحيح.' };
  }
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return { error: 'المبلغ المطلوب غير صالح.' };

  const userId = new mongoose.Types.ObjectId(user);
  const id = key ? withdrawalId(userId, key) : new mongoose.Types.ObjectId();
  const bankDetails = { receiptType, bankName, accountName, accountNumber, accountCurrency,
    governorateId: location(governorateId), cityId: location(cityId) };
  const image = key && file ? digest(await readFile(file.path)) : null;
  const fingerprint = key ? digest(JSON.stringify({ value, currency, phoneNumber, bankDetails, image })) : undefined;
  if (file) bankDetails.identityImage = `ids/${file.filename}`;

  const findReplay = (session) => Withdrawal.findOne({ _id: id, user: userId }).select('+requestFingerprint').session(session ?? null);
  const replay = (existing) => existing.requestFingerprint === fingerprint
    ? { withdrawal: existing, repeated: true, keepUpload: !!file && existing.bankDetails.identityImage === bankDetails.identityImage }
    : { error: 'استُخدم مفتاح منع التكرار لطلب سحب مختلف.', status: 409 };
  try {
    return await withFinancialTransaction(async (session) => {
      if (key) {
        const existing = await findReplay(session);
        if (existing) return replay(existing);
      }
      if (!Object.hasOwn(minimums, currency)) return { error: 'عملة السحب غير مدعومة.' };
      const minimum = minimums[currency];
      if (value < minimum) return { error: `الحد الأدنى للسحب هو ${minimum.toLocaleString()} ${currency}.` };

      const settings = await SystemSettings.getSettings(session);
      const rate = getExchangeRate(settings.exchangeRates, currency, settings.exchangeRatePairs);
      if (value / rate >= settings.withdrawalIdentityThresholdUsd && !file) {
        return { error: `نحتاج التحقق من هويتك لإتمام سحب ${value} ${currency}. يرجى إرفاق صورة الهوية.` };
      }

      const wallet = await Wallet.findOne({ user: userId }).session(session);
      const balance = wallet?.balances.find((item) => item.currency === currency);
      const [frozen] = await ReferralCommission.aggregate([
        { $match: { referrerUserId: userId, currency, status: 'FROZEN' } },
        { $group: { _id: null, total: { $sum: '$commissionAmount' } } }
      ]).session(session);
      const profile = await ReferralProfile.findOne({ userId }).session(session).lean();
      const recovery = profile?.recoveryBalances?.find((item) => item.currency === currency)?.amount ?? 0;
      if (!balance || balance.availableBalance - (frozen?.total ?? 0) - recovery < value) {
        return { error: 'رصيدك المتاح لهذه العملة غير كافٍ.' };
      }
      const duplicate = await Withdrawal.exists({ user: userId, amount: value, currency, status: 'PENDING',
        createdAt: { $gt: new Date(Date.now() - 60000) } }).session(session);
      if (duplicate) return { error: 'يوجد طلب سحب مماثل قيد المراجعة حالياً، يرجى الانتظار دقيقة قبل المحاولة مرة أخرى.' };

      await deductAvailableBalance(userId, value, `طلب سحب (${receiptType === 'bank_account' ? 'حساب' : 'حوالة'}) إلى ${bankName}`,
        currency, { session, withdrawalId: id });
      const [withdrawal] = await Withdrawal.create([{ _id: id, user: userId, amount: value, currency, phoneNumber,
        feeAmount: 0, finalAmount: value, bankDetails, requestFingerprint: fingerprint }], { session });
      await reserveReferralCommissions(userId, value, currency, id, session);
      return { withdrawal, keepUpload: !!file };
    });
  } catch (error) {
    const uncertain = error.hasErrorLabel?.('UnknownTransactionCommitResult');
    if (key && (error.code === 11000 || uncertain)) {
      const existing = uncertain ? await findReplay().catch(() => null) : await findReplay();
      if (existing) return replay(existing);
    }
    throw error;
  }
}
