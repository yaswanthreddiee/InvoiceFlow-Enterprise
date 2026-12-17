import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { NotFoundError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';

export const companyService = {
  async getProfile() {
    const prisma = await getPrisma();
    const company = await prisma.companySetting.findFirst();
    if (!company) throw new NotFoundError('Company settings not initialized');
    const seq = await prisma.invoiceSequence.findFirst({ where: { sequenceKey: 'DEFAULT' } });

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
    };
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
          ...(nc.nextNumber !== undefined ? { nextNumber: Number(nc.nextNumber) } : {}),
          ...(nc.resetRule !== undefined ? { resetRule: String(nc.resetRule) } : {}),
        },
      });
    }

    await auditService.record({
      actorUserId: actorId,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'COMPANY',
      entityId: existing.id,
      summary: 'Updated central company profile and invoice numbering settings',
    });

    return this.getProfile();
  },
};
