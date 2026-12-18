import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { getOrSetCache, invalidateCache } from '../../shared/cache.js';
import { NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

export const TOUR_OPERATOR_SEQUENCE_KEY = 'TOUR_OPERATOR_GST_V1';
export const TOUR_OPERATOR_FIXED_PREFIX = 'INV-VIS-876';

export async function ensureTourOperatorSequence(
  prisma: Pick<Awaited<ReturnType<typeof getPrisma>>, 'invoiceSequence'>
) {
  return prisma.invoiceSequence.upsert({
    where: { sequenceKey: TOUR_OPERATOR_SEQUENCE_KEY },
    update: {
      prefix: TOUR_OPERATOR_FIXED_PREFIX,
      financialYear: '',
      resetRule: 'NEVER',
      isActive: true,
    },
    create: {
      sequenceKey: TOUR_OPERATOR_SEQUENCE_KEY,
      prefix: TOUR_OPERATOR_FIXED_PREFIX,
      suffix: '',
      financialYear: '',
      startingNumber: 876,
      nextNumber: 876,
      digitCount: 1,
      resetRule: 'NEVER',
      isActive: true,
    },
  });
}

export const companyService = {
  async getProfile() {
    return getOrSetCache('company', 'profile', 30_000, async () => {
      const prisma = await getPrisma();
      const [company, seq, existingTourSeq] = await Promise.all([
        prisma.companySetting.findFirst(),
        prisma.invoiceSequence.findFirst({ where: { sequenceKey: 'DEFAULT' } }),
        prisma.invoiceSequence.findFirst({ where: { sequenceKey: TOUR_OPERATOR_SEQUENCE_KEY } }),
      ]);
      if (!company) throw new NotFoundError('Company settings not initialized');

      const tourSeq =
        existingTourSeq &&
        existingTourSeq.prefix === TOUR_OPERATOR_FIXED_PREFIX &&
        existingTourSeq.resetRule === 'NEVER' &&
        existingTourSeq.isActive
          ? existingTourSeq
          : await ensureTourOperatorSequence(prisma);

      return {
      id: company.id,
      companyName: company.companyName,
      registeredName: company.registeredName,
      gstin: company.gstin || '',
      pan: company.pan || '',
      address: company.address,
      stateCode: company.stateCode,
      stateName: company.stateName,
      pinCode: company.pinCode,
      phone: company.phone || '',
      email: company.email || '',
      website: company.website || '',
      logoDataUrl: (company.invoiceDefaults as Record<string, unknown>)?.logoDataUrl as string | undefined,
      signatureDataUrl: (company.invoiceDefaults as Record<string, unknown>)?.signatureDataUrl as string | undefined,
      signatoryName: company.signatoryName || '',
      upiId: company.upiId || '',
      bankDetails: company.bankDetails,
      invoiceDefaults: company.invoiceDefaults,
      numberingConfig: seq
        ? {
            prefix: seq.prefix,
            suffix: seq.suffix,
            financialYearFormat: 'YYYY-YY',
            startingNumber: seq.startingNumber,
            nextNumber: seq.nextNumber,
            digitCount: seq.digitCount,
            resetRule: seq.resetRule,
          }
        : {
            prefix: 'INV/',
            suffix: '',
            financialYearFormat: 'YYYY-YY',
            startingNumber: 1,
            nextNumber: 1,
            digitCount: 4,
            resetRule: 'FINANCIAL_YEAR',
          },
      templateNumberingConfigs: {
        [TOUR_OPERATOR_SEQUENCE_KEY]: {
          prefix: tourSeq.prefix,
          suffix: tourSeq.suffix,
          startingNumber: tourSeq.startingNumber,
          nextNumber: tourSeq.nextNumber,
          digitCount: tourSeq.digitCount,
          resetRule: tourSeq.resetRule,
        },
      },
    };
    });
  },

  async updateProfile(input: Record<string, unknown>, actorId: string) {
    const prisma = await getPrisma();
    const existing = await prisma.companySetting.findFirst();
    if (!existing) throw new NotFoundError('Company settings not initialized');

    const invoiceDefaults: Record<string, unknown> = {
      ...((existing.invoiceDefaults as Record<string, unknown>) || {}),
      ...((input.invoiceDefaults as Record<string, unknown>) || {}),
    };
    if (input.logoDataUrl !== undefined) {
      if (input.logoDataUrl) invoiceDefaults.logoDataUrl = input.logoDataUrl;
      else delete invoiceDefaults.logoDataUrl;
    }
    if (input.signatureDataUrl !== undefined) {
      if (input.signatureDataUrl) invoiceDefaults.signatureDataUrl = input.signatureDataUrl;
      else delete invoiceDefaults.signatureDataUrl;
    }

    await prisma.companySetting.update({
      where: { id: existing.id },
      data: {
        ...(input.companyName ? { companyName: String(input.companyName) } : {}),
        ...(input.registeredName ? { registeredName: String(input.registeredName) } : {}),
        ...(input.gstin !== undefined ? { gstin: String(input.gstin) || null } : {}),
        ...(input.pan !== undefined ? { pan: String(input.pan) || null } : {}),
        ...(input.address ? { address: String(input.address) } : {}),
        ...(input.stateCode ? { stateCode: String(input.stateCode) } : {}),
        ...(input.stateName ? { stateName: String(input.stateName) } : {}),
        ...(input.pinCode ? { pinCode: String(input.pinCode) } : {}),
        ...(input.phone !== undefined ? { phone: String(input.phone) || null } : {}),
        ...(input.email !== undefined ? { email: String(input.email) || null } : {}),
        ...(input.website !== undefined ? { website: String(input.website) || null } : {}),
        ...(input.upiId !== undefined ? { upiId: String(input.upiId) || null } : {}),
        ...(input.signatoryName !== undefined ? { signatoryName: String(input.signatoryName) || null } : {}),
        ...(input.bankDetails ? { bankDetails: input.bankDetails as Prisma.InputJsonValue } : {}),
        invoiceDefaults: invoiceDefaults as Prisma.InputJsonValue,
      },
    });

    if (input.numberingConfig && typeof input.numberingConfig === 'object') {
      const nc = input.numberingConfig as Record<string, unknown>;
      await prisma.invoiceSequence.updateMany({
        where: { sequenceKey: 'DEFAULT' },
        data: {
          ...(nc.prefix !== undefined ? { prefix: String(nc.prefix) } : {}),
          ...(nc.suffix !== undefined ? { suffix: String(nc.suffix) } : {}),
          ...(nc.digitCount !== undefined ? { digitCount: Number(nc.digitCount) } : {}),
          ...(nc.startingNumber !== undefined ? { startingNumber: Math.max(1, Math.floor(Number(nc.startingNumber))) } : {}),
          ...(nc.nextNumber !== undefined ? { nextNumber: Math.max(1, Math.floor(Number(nc.nextNumber))) } : {}),
          ...(nc.resetRule !== undefined ? { resetRule: String(nc.resetRule) } : {}),
        },
      });
    }

    if (input.templateNumberingConfigs && typeof input.templateNumberingConfigs === 'object') {
      const map = input.templateNumberingConfigs as Record<string, unknown>;
      for (const [seqKey, rawVal] of Object.entries(map)) {
        if (!rawVal || typeof rawVal !== 'object') continue;
        const tc = rawVal as Record<string, unknown>;
        const existingSeq = await prisma.invoiceSequence.findUnique({ where: { sequenceKey: seqKey } });
        const isTourSeq = seqKey === TOUR_OPERATOR_SEQUENCE_KEY;
        const nextPrefix = isTourSeq
          ? TOUR_OPERATOR_FIXED_PREFIX
          : tc.prefix !== undefined
          ? String(tc.prefix).slice(0, 30)
          : existingSeq?.prefix ?? 'INV/';
        const nextSuffix = tc.suffix !== undefined ? String(tc.suffix).slice(0, 30) : existingSeq?.suffix ?? '';
        const nextStart =
          tc.startingNumber !== undefined
            ? Math.max(1, Math.floor(Number(tc.startingNumber) || 1))
            : existingSeq?.startingNumber ?? 876;
        const nextSeqNum =
          tc.nextNumber !== undefined
            ? Math.max(1, Math.floor(Number(tc.nextNumber) || nextStart))
            : existingSeq?.nextNumber ?? nextStart;
        const nextDigits =
          tc.digitCount !== undefined
            ? Math.max(1, Math.min(10, Math.floor(Number(tc.digitCount) || 1)))
            : existingSeq?.digitCount ?? 1;
        const nextResetRule = tc.resetRule !== undefined ? String(tc.resetRule) : existingSeq?.resetRule ?? 'NEVER';

        await prisma.invoiceSequence.upsert({
          where: { sequenceKey: seqKey },
          update: {
            prefix: nextPrefix,
            suffix: nextSuffix,
            startingNumber: nextStart,
            nextNumber: nextSeqNum,
            digitCount: nextDigits,
            resetRule: nextResetRule,
          },
          create: {
            sequenceKey: seqKey,
            prefix: nextPrefix,
            suffix: nextSuffix,
            financialYear: seqKey === TOUR_OPERATOR_SEQUENCE_KEY ? '' : '2026-27',
            startingNumber: nextStart,
            nextNumber: nextSeqNum,
            digitCount: nextDigits,
            resetRule: nextResetRule,
            isActive: true,
          },
        });
      }
    }

    await auditService.record({
      actorUserId: actorId,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'COMPANY',
      entityId: existing.id,
      summary: 'Updated central company profile and invoice numbering settings',
    });

    invalidateCache('company');
    return this.getProfile();
  },
};
