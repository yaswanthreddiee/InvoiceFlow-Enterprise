import { Prisma } from '@prisma/client';
import { getPrisma } from '../../db/prisma.js';
import { getOrSetCache, invalidateCache } from '../../shared/cache.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { auditService } from '../audit/audit.service.js';
import { validateSafeFormula } from '../calculations/calculation.service.js';
import { notificationService } from '../notifications/notification.service.js';

export interface TemplateUpsertInput {
  id?: string;
  code: string;
  name: string;
  description?: string;
  category: string;
  supportsGst: boolean;
  defaultCurrency: string;
  paperSize: string;
  orientation?: string;
  accentColor?: string;
  sections: Array<{
    id?: string;
    sectionKey: string;
    title: string;
    sectionType: 'STANDARD' | 'REPEATER';
    displayOrder: number;
    columns?: number;
    isCollapsible?: boolean;
    visibilityRule?: unknown;
  }>;
  fields: Array<{
    id?: string;
    sectionId?: string;
    sectionKey?: string;
    fieldKey: string;
    label: string;
    fieldType: string;
    placeholder?: string;
    description?: string;
    isRequired?: boolean;
    isReadOnly?: boolean;
    includeInPdf?: boolean;
    includeInCalc?: boolean;
    displayOrder: number;
    colSpan?: number;
    defaultValue?: unknown;
    options?: unknown;
    validationRules?: unknown;
    visibilityRule?: unknown;
    requiredRule?: unknown;
    repeaterColumns?: unknown;
  }>;
  calculations?: Array<{
    calcKey: string;
    formulaName: string;
    formulaType: string;
    outputFieldKey: string;
    inputFieldKeys?: string[];
    expressionAst: string;
    executionOrder: number;
    decimalPrecision?: number;
    roundingMode?: string;
    taxTreatment?: string;
    isVisible?: boolean;
  }>;
  pdfBlocks?: unknown[];
  pdfMappings?: Array<{
    sourceKey: string;
    pdfElementId: string;
    label: string;
    pageNumber?: number;
    formatPattern?: string;
    isRequiredMapping?: boolean;
  }>;
}

function serializeTemplate(
  tmpl: Prisma.TemplateGetPayload<{
    include: {
      category: true;
      createdBy: true;
      versions: {
        include: {
          createdBy: true;
          publishedBy: true;
          sections: true;
          fields: true;
          calculations: true;
          mappings: true;
        };
      };
    };
  }>
) {
  const sortedVersions = [...tmpl.versions].sort((a, b) => b.versionNumber - a.versionNumber);
  const currentVersion =
    sortedVersions.find((v) => v.id === tmpl.activeVersionId) ||
    sortedVersions[0];

  return {
    id: tmpl.id,
    code: tmpl.code,
    name: tmpl.name,
    description: tmpl.description || '',
    category: tmpl.category.code,
    status: tmpl.status,
    activeVersionId: tmpl.activeVersionId || currentVersion?.id || '',
    versionNumber: currentVersion?.versionNumber ?? 1,
    supportsGst: tmpl.supportsGst,
    defaultCurrency: tmpl.defaultCurrency,
    paperSize: tmpl.paperSize,
    orientation: tmpl.orientation,
    accentColor: tmpl.accentColor,
    sections: (currentVersion?.sections ?? [])
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((s) => ({
        id: s.id,
        sectionKey: s.sectionKey,
        title: s.title,
        sectionType: s.sectionType,
        displayOrder: s.displayOrder,
        columns: s.columns,
        isCollapsible: s.isCollapsible,
        visibilityRule: s.visibilityRule ?? undefined,
      })),
    fields: (currentVersion?.fields ?? [])
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((f) => ({
        id: f.id,
        sectionId: f.sectionId,
        fieldKey: f.fieldKey,
        label: f.label,
        fieldType: f.fieldType,
        placeholder: f.placeholder ?? undefined,
        description: f.description ?? undefined,
        isRequired: f.isRequired,
        isReadOnly: f.isReadOnly,
        includeInPdf: f.includeInPdf,
        includeInCalc: f.includeInCalc,
        displayOrder: f.displayOrder,
        colSpan: f.colSpan,
        defaultValue: f.defaultValue ?? undefined,
        options: f.optionsConfig ?? undefined,
        validationRules: f.validationRules ?? undefined,
        visibilityRule: f.visibilityRule ?? undefined,
        requiredRule: f.requiredRule ?? undefined,
        repeaterColumns: f.repeaterColumns ?? undefined,
      })),
    calculations: (currentVersion?.calculations ?? [])
      .sort((a, b) => a.executionOrder - b.executionOrder)
      .map((c) => ({
        id: c.id,
        calcKey: c.calcKey,
        formulaName: c.formulaName,
        formulaType: c.formulaType,
        outputFieldKey: c.outputFieldKey,
        inputFieldKeys: c.inputFieldKeys,
        expressionAst: c.expressionAst,
        executionOrder: c.executionOrder,
        decimalPrecision: c.decimalPrecision,
        roundingMode: c.roundingMode,
        taxTreatment: c.taxTreatment ?? undefined,
        isVisible: c.isVisible,
      })),
    pdfBlocks: Array.isArray(currentVersion?.layoutConfig) ? currentVersion.layoutConfig : [],
    pdfMappings: (currentVersion?.mappings ?? []).map((m) => ({
      id: m.id,
      sourceKey: m.sourceKey,
      pdfElementId: m.pdfElementId,
      label: m.label,
      isRequiredMapping: m.isRequiredMapping,
      formatPattern: m.formatPattern ?? undefined,
    })),
    versions: sortedVersions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      status: v.status,
      createdByName: v.createdBy.name,
      publishedByName: v.publishedBy?.name,
      publishedAt: v.publishedAt?.toISOString(),
      createdAt: v.createdAt.toISOString(),
      changeNote: v.changeNote ?? undefined,
    })),
    updatedAt: tmpl.updatedAt.toISOString(),
    createdByName: tmpl.createdBy.name,
  };
}

const TEMPLATE_FULL_INCLUDE = {
  category: true,
  createdBy: true,
  versions: {
    include: {
      createdBy: true,
      publishedBy: true,
      sections: true,
      fields: true,
      calculations: true,
      mappings: true,
    },
  },
} as const;

export const templateService = {
  async listCategories() {
    return getOrSetCache('templates', 'categories', 120_000, async () => {
      const prisma = await getPrisma();
      return prisma.templateCategory.findMany({ orderBy: { name: 'asc' } });
    });
  },

  async list(includeDrafts: boolean) {
    return getOrSetCache('templates', `list:${includeDrafts ? 'all' : 'pub'}`, 30_000, async () => {
      const prisma = await getPrisma();
      const rows = await prisma.template.findMany({
        where: {
          deletedAt: null,
          ...(includeDrafts ? {} : { status: 'PUBLISHED' }),
        },
        include: {
          category: true,
          createdBy: { select: { name: true } },
          versions: {
            orderBy: { versionNumber: 'desc' },
            select: {
              id: true,
              versionNumber: true,
              status: true,
              createdAt: true,
              publishedAt: true,
              changeNote: true,
              createdBy: { select: { name: true } },
              publishedBy: { select: { name: true } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
      });

      const activeVersionIds = rows
        .map((r) => r.activeVersionId || r.versions[0]?.id)
        .filter((id): id is string => Boolean(id));

      const activeVersions =
        activeVersionIds.length > 0
          ? await prisma.templateVersion.findMany({
              where: { id: { in: activeVersionIds } },
              include: {
                createdBy: true,
                publishedBy: true,
                sections: true,
                fields: true,
                calculations: true,
                mappings: true,
              },
            })
          : [];
      const activeVerMap = new Map(activeVersions.map((v) => [v.id, v]));

      return rows.map((tmpl) => {
        const targetId = tmpl.activeVersionId || tmpl.versions[0]?.id;
        const activeVer = targetId ? activeVerMap.get(targetId) : undefined;
        const mergedVersions = tmpl.versions.map((v) => {
          if (activeVer && v.id === activeVer.id) return activeVer;
          return {
            ...v,
            templateId: tmpl.id,
            layoutConfig: [],
            themeConfig: {},
            createdById: '',
            publishedById: null,
            sections: [],
            fields: [],
            calculations: [],
            mappings: [],
          };
        });
        return serializeTemplate({
          ...tmpl,
          versions: mergedVersions,
        } as unknown as Parameters<typeof serializeTemplate>[0]);
      });
    });
  },

  async getById(id: string) {
    return getOrSetCache('templates', `byId:${id}`, 30_000, async () => {
      const prisma = await getPrisma();
      const row = await prisma.template.findFirst({
        where: { id, deletedAt: null },
        include: TEMPLATE_FULL_INCLUDE,
      });
      if (!row) throw new NotFoundError('Template not found');
      return serializeTemplate(row);
    });
  },

  async create(input: TemplateUpsertInput, actorId: string) {
    const prisma = await getPrisma();
    const cat = await prisma.templateCategory.findUnique({ where: { code: input.category } });
    if (!cat) throw new ValidationError(`Unknown template category "${input.category}"`);

    const dup = await prisma.template.findUnique({ where: { code: input.code } });
    if (dup) throw new ConflictError(`Template code "${input.code}" already exists`);

    for (const calc of input.calculations ?? []) {
      const check = validateSafeFormula(calc.expressionAst);
      if (!check.valid) throw new ValidationError(`Formula "${calc.formulaName}": ${check.error}`);
    }

    // Verify unique field keys
    const keys = new Set<string>();
    for (const f of input.fields) {
      if (keys.has(f.fieldKey)) throw new ValidationError(`Duplicate field key "${f.fieldKey}"`);
      keys.add(f.fieldKey);
    }

    const createdId = await prisma.$transaction(async (tx) => {
      const tmpl = await tx.template.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? '',
          categoryId: cat.id,
          status: 'DRAFT',
          supportsGst: input.supportsGst,
          defaultCurrency: input.defaultCurrency,
          paperSize: input.paperSize,
          orientation: input.orientation || 'portrait',
          accentColor: input.accentColor || '#155EEF',
          createdById: actorId,
        },
      });

      const ver = await tx.templateVersion.create({
        data: {
          templateId: tmpl.id,
          versionNumber: 1,
          status: 'DRAFT',
          layoutConfig: (input.pdfBlocks ?? []) as Prisma.InputJsonValue,
          createdById: actorId,
        },
      });

      await tx.template.update({ where: { id: tmpl.id }, data: { activeVersionId: ver.id } });

      const sectionIdMap = new Map<string, string>();
      for (const sec of input.sections) {
        const createdSec = await tx.templateSection.create({
          data: {
            templateVersionId: ver.id,
            sectionKey: sec.sectionKey,
            title: sec.title,
            sectionType: sec.sectionType,
            displayOrder: sec.displayOrder,
            columns: sec.columns ?? 2,
            isCollapsible: Boolean(sec.isCollapsible),
            visibilityRule: sec.visibilityRule ? (sec.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
        if (sec.id) sectionIdMap.set(sec.id, createdSec.id);
        sectionIdMap.set(sec.sectionKey, createdSec.id);
      }

      for (const f of input.fields) {
        const targetSecId =
          (f.sectionId && sectionIdMap.get(f.sectionId)) ||
          (f.sectionKey && sectionIdMap.get(f.sectionKey)) ||
          Array.from(sectionIdMap.values())[0];

        if (!targetSecId) throw new ValidationError('Every field must belong to a section');

        await tx.templateField.create({
          data: {
            templateVersionId: ver.id,
            sectionId: targetSecId,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            placeholder: f.placeholder ?? null,
            description: f.description ?? null,
            isRequired: Boolean(f.isRequired),
            isReadOnly: Boolean(f.isReadOnly),
            includeInPdf: f.includeInPdf ?? true,
            includeInCalc: Boolean(f.includeInCalc),
            displayOrder: f.displayOrder,
            colSpan: f.colSpan ?? 6,
            defaultValue: f.defaultValue !== undefined ? (f.defaultValue as Prisma.InputJsonValue) : Prisma.JsonNull,
            optionsConfig: f.options !== undefined ? (f.options as Prisma.InputJsonValue) : Prisma.JsonNull,
            validationRules: f.validationRules !== undefined ? (f.validationRules as Prisma.InputJsonValue) : Prisma.JsonNull,
            visibilityRule: f.visibilityRule !== undefined ? (f.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            requiredRule: f.requiredRule !== undefined ? (f.requiredRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            repeaterColumns: f.repeaterColumns !== undefined ? (f.repeaterColumns as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
      }

      for (const c of input.calculations ?? []) {
        await tx.templateCalculation.create({
          data: {
            templateVersionId: ver.id,
            calcKey: c.calcKey,
            formulaName: c.formulaName,
            formulaType: c.formulaType,
            outputFieldKey: c.outputFieldKey,
            inputFieldKeys: (c.inputFieldKeys ?? []) as Prisma.InputJsonValue,
            expressionAst: c.expressionAst,
            executionOrder: c.executionOrder,
            decimalPrecision: c.decimalPrecision ?? 2,
            roundingMode: c.roundingMode || 'HALF_UP',
            taxTreatment: c.taxTreatment ?? null,
            isVisible: c.isVisible ?? true,
          },
        });
      }

      for (const m of input.pdfMappings ?? []) {
        await tx.templateMapping.create({
          data: {
            templateVersionId: ver.id,
            sourceKey: m.sourceKey,
            pdfElementId: m.pdfElementId,
            label: m.label,
            pageNumber: m.pageNumber ?? 1,
            formatPattern: m.formatPattern ?? null,
            isRequiredMapping: Boolean(m.isRequiredMapping),
          },
        });
      }

      await auditService.record(
        {
          actorUserId: actorId,
          action: 'TEMPLATE_CREATED',
          entityType: 'TEMPLATE',
          entityId: tmpl.id,
          summary: `Created template ${tmpl.name}`,
        },
        tx
      );

      return tmpl.id;
    });

    invalidateCache('templates');
    return this.getById(createdId);
  },

  async updateDraft(id: string, input: TemplateUpsertInput, actorId: string) {
    const prisma = await getPrisma();
    const existing = await prisma.template.findFirst({
      where: { id, deletedAt: null },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });
    if (!existing) throw new NotFoundError('Template not found');

    const cat = await prisma.templateCategory.findUnique({ where: { code: input.category } });
    if (!cat) throw new ValidationError(`Unknown template category "${input.category}"`);

    for (const calc of input.calculations ?? []) {
      const check = validateSafeFormula(calc.expressionAst);
      if (!check.valid) throw new ValidationError(`Formula "${calc.formulaName}": ${check.error}`);
    }

    const keys = new Set<string>();
    for (const f of input.fields) {
      if (keys.has(f.fieldKey)) throw new ValidationError(`Duplicate field key "${f.fieldKey}"`);
      keys.add(f.fieldKey);
    }

    await prisma.$transaction(async (tx) => {
      await tx.template.update({
        where: { id },
        data: {
          name: input.name,
          description: input.description ?? '',
          categoryId: cat.id,
          supportsGst: input.supportsGst,
          defaultCurrency: input.defaultCurrency,
          paperSize: input.paperSize,
          orientation: input.orientation || 'portrait',
          accentColor: input.accentColor || '#155EEF',
        },
      });

      // If latest version is DRAFT, update it in place; if PUBLISHED, create a new DRAFT version so published remains immutable
      const latestVer = existing.versions[0];
      let targetVersionId: string;

      if (latestVer && latestVer.status === 'DRAFT') {
        targetVersionId = latestVer.id;
        await tx.templateVersion.update({
          where: { id: targetVersionId },
          data: { layoutConfig: (input.pdfBlocks ?? []) as Prisma.InputJsonValue },
        });
        await tx.templateMapping.deleteMany({ where: { templateVersionId: targetVersionId } });
        await tx.templateCalculation.deleteMany({ where: { templateVersionId: targetVersionId } });
        await tx.templateField.deleteMany({ where: { templateVersionId: targetVersionId } });
        await tx.templateSection.deleteMany({ where: { templateVersionId: targetVersionId } });
      } else {
        const nextNum = (latestVer?.versionNumber ?? 0) + 1;
        const createdVer = await tx.templateVersion.create({
          data: {
            templateId: id,
            versionNumber: nextNum,
            status: 'DRAFT',
            layoutConfig: (input.pdfBlocks ?? []) as Prisma.InputJsonValue,
            createdById: actorId,
          },
        });
        targetVersionId = createdVer.id;
      }

      const sectionIdMap = new Map<string, string>();
      for (const sec of input.sections) {
        const createdSec = await tx.templateSection.create({
          data: {
            templateVersionId: targetVersionId,
            sectionKey: sec.sectionKey,
            title: sec.title,
            sectionType: sec.sectionType,
            displayOrder: sec.displayOrder,
            columns: sec.columns ?? 2,
            isCollapsible: Boolean(sec.isCollapsible),
            visibilityRule: sec.visibilityRule ? (sec.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
        if (sec.id) sectionIdMap.set(sec.id, createdSec.id);
        sectionIdMap.set(sec.sectionKey, createdSec.id);
      }

      for (const f of input.fields) {
        const secId =
          (f.sectionId && sectionIdMap.get(f.sectionId)) ||
          (f.sectionKey && sectionIdMap.get(f.sectionKey)) ||
          Array.from(sectionIdMap.values())[0];

        await tx.templateField.create({
          data: {
            templateVersionId: targetVersionId,
            sectionId: secId,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            placeholder: f.placeholder ?? null,
            description: f.description ?? null,
            isRequired: Boolean(f.isRequired),
            isReadOnly: Boolean(f.isReadOnly),
            includeInPdf: f.includeInPdf ?? true,
            includeInCalc: Boolean(f.includeInCalc),
            displayOrder: f.displayOrder,
            colSpan: f.colSpan ?? 6,
            defaultValue: f.defaultValue !== undefined ? (f.defaultValue as Prisma.InputJsonValue) : Prisma.JsonNull,
            optionsConfig: f.options !== undefined ? (f.options as Prisma.InputJsonValue) : Prisma.JsonNull,
            validationRules: f.validationRules !== undefined ? (f.validationRules as Prisma.InputJsonValue) : Prisma.JsonNull,
            visibilityRule: f.visibilityRule !== undefined ? (f.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            requiredRule: f.requiredRule !== undefined ? (f.requiredRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            repeaterColumns: f.repeaterColumns !== undefined ? (f.repeaterColumns as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
      }

      for (const c of input.calculations ?? []) {
        await tx.templateCalculation.create({
          data: {
            templateVersionId: targetVersionId,
            calcKey: c.calcKey,
            formulaName: c.formulaName,
            formulaType: c.formulaType,
            outputFieldKey: c.outputFieldKey,
            inputFieldKeys: (c.inputFieldKeys ?? []) as Prisma.InputJsonValue,
            expressionAst: c.expressionAst,
            executionOrder: c.executionOrder,
            decimalPrecision: c.decimalPrecision ?? 2,
            roundingMode: c.roundingMode || 'HALF_UP',
            taxTreatment: c.taxTreatment ?? null,
            isVisible: c.isVisible ?? true,
          },
        });
      }

      for (const m of input.pdfMappings ?? []) {
        await tx.templateMapping.create({
          data: {
            templateVersionId: targetVersionId,
            sourceKey: m.sourceKey,
            pdfElementId: m.pdfElementId,
            label: m.label,
            pageNumber: m.pageNumber ?? 1,
            formatPattern: m.formatPattern ?? null,
            isRequiredMapping: Boolean(m.isRequiredMapping),
          },
        });
      }

      await auditService.record(
        {
          actorUserId: actorId,
          action: 'TEMPLATE_UPDATED',
          entityType: 'TEMPLATE',
          entityId: id,
          summary: `Saved draft edits for template ${input.name}`,
        },
        tx
      );
    });

    invalidateCache('templates');
    return this.getById(id);
  },

  async publish(id: string, changeNote: string, actorId: string) {
    const prisma = await getPrisma();
    const tmpl = await prisma.template.findFirst({
      where: { id, deletedAt: null },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { sections: true, fields: true, calculations: true, mappings: true },
        },
      },
    });
    if (!tmpl) throw new NotFoundError('Template not found');
    const targetVer = tmpl.versions[0];
    if (!targetVer) throw new ValidationError('No template version available to publish');

    if (targetVer.sections.length === 0 || targetVer.fields.length === 0) {
      throw new ValidationError('Template must contain at least one section and field before publishing');
    }
    for (const calc of targetVer.calculations) {
      const check = validateSafeFormula(calc.expressionAst);
      if (!check.valid) throw new ValidationError(`Formula "${calc.formulaName}" failed validation: ${check.error}`);
    }
    const missingReqMappings = targetVer.mappings.filter((m) => m.isRequiredMapping && !m.pdfElementId);
    if (missingReqMappings.length > 0) {
      throw new ValidationError('Required PDF field mappings are missing');
    }

    await prisma.$transaction(async (tx) => {
      await tx.templateVersion.updateMany({
        where: { templateId: id, status: 'PUBLISHED' },
        data: { status: 'SUPERSEDED' },
      });
      await tx.templateVersion.update({
        where: { id: targetVer.id },
        data: {
          status: 'PUBLISHED',
          publishedById: actorId,
          publishedAt: new Date(),
          changeNote: changeNote || targetVer.changeNote || 'Published template version',
        },
      });
      await tx.template.update({
        where: { id },
        data: { status: 'PUBLISHED', activeVersionId: targetVer.id },
      });
      await auditService.record(
        {
          actorUserId: actorId,
          action: 'TEMPLATE_PUBLISHED',
          entityType: 'TEMPLATE',
          entityId: id,
          summary: `Published template ${tmpl.name} v${targetVer.versionNumber}`,
        },
        tx
      );
    });

    await notificationService.emitToRoleCodes(['COMPANY_ADMIN', 'EMPLOYEE', 'ACCOUNTS_MANAGER'], {
      eventType: 'TEMPLATE_PUBLISHED',
      title: 'Template Published',
      message: `${tmpl.name} v${targetVer.versionNumber} is now available for invoicing.`,
      linkTo: '/templates',
    });

    invalidateCache('templates');
    return this.getById(id);
  },

  async duplicate(id: string, actorId: string) {
    const src = await this.getById(id);
    return this.create(
      {
        code: `${src.code}_COPY_${Date.now().toString().slice(-4)}`,
        name: `${src.name} (Copy)`,
        description: src.description,
        category: src.category,
        supportsGst: src.supportsGst,
        defaultCurrency: src.defaultCurrency,
        paperSize: src.paperSize,
        orientation: src.orientation,
        accentColor: src.accentColor,
        sections: src.sections.map((s) => ({
          ...s,
          sectionType: s.sectionType as 'STANDARD' | 'REPEATER',
        })),
        fields: src.fields,
        calculations: src.calculations.map((c) => ({
          ...c,
          inputFieldKeys: Array.isArray(c.inputFieldKeys) ? (c.inputFieldKeys as string[]) : [],
        })),
        pdfBlocks: src.pdfBlocks,
        pdfMappings: src.pdfMappings,
      },
      actorId
    );
  },

  async archive(id: string, actorId: string) {
    const prisma = await getPrisma();
    const tmpl = await prisma.template.findFirst({ where: { id, deletedAt: null } });
    if (!tmpl) throw new NotFoundError('Template not found');

    await prisma.template.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await auditService.record({
      actorUserId: actorId,
      action: 'TEMPLATE_ARCHIVED',
      entityType: 'TEMPLATE',
      entityId: id,
      summary: `Archived template ${tmpl.name}`,
    });
    invalidateCache('templates');
    return this.getById(id);
  },

  async restoreVersion(templateId: string, versionId: string, actorId: string) {
    const prisma = await getPrisma();
    const ver = await prisma.templateVersion.findFirst({
      where: { id: versionId, templateId },
      include: { sections: true, fields: true, calculations: true, mappings: true },
    });
    if (!ver) throw new NotFoundError('Template version not found');

    const latest = await prisma.templateVersion.findFirst({
      where: { templateId },
      orderBy: { versionNumber: 'desc' },
    });
    const nextNum = (latest?.versionNumber ?? 0) + 1;

    await prisma.$transaction(async (tx) => {
      await tx.templateVersion.updateMany({
        where: { templateId, status: 'PUBLISHED' },
        data: { status: 'SUPERSEDED' },
      });
      const restored = await tx.templateVersion.create({
        data: {
          templateId,
          versionNumber: nextNum,
          status: 'PUBLISHED',
          layoutConfig: ver.layoutConfig as Prisma.InputJsonValue,
          themeConfig: ver.themeConfig as Prisma.InputJsonValue,
          changeNote: `Restored from v${ver.versionNumber}`,
          createdById: actorId,
          publishedById: actorId,
          publishedAt: new Date(),
        },
      });
      const secMap = new Map<string, string>();
      for (const s of ver.sections) {
        const cs = await tx.templateSection.create({
          data: {
            templateVersionId: restored.id,
            sectionKey: s.sectionKey,
            title: s.title,
            sectionType: s.sectionType,
            displayOrder: s.displayOrder,
            columns: s.columns,
            isCollapsible: s.isCollapsible,
            visibilityRule: s.visibilityRule !== null ? (s.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
        secMap.set(s.id, cs.id);
      }
      for (const f of ver.fields) {
        await tx.templateField.create({
          data: {
            templateVersionId: restored.id,
            sectionId: secMap.get(f.sectionId)!,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            placeholder: f.placeholder,
            description: f.description,
            isRequired: f.isRequired,
            isReadOnly: f.isReadOnly,
            includeInPdf: f.includeInPdf,
            includeInCalc: f.includeInCalc,
            displayOrder: f.displayOrder,
            colSpan: f.colSpan,
            defaultValue: f.defaultValue !== null ? (f.defaultValue as Prisma.InputJsonValue) : Prisma.JsonNull,
            optionsConfig: f.optionsConfig !== null ? (f.optionsConfig as Prisma.InputJsonValue) : Prisma.JsonNull,
            validationRules: f.validationRules !== null ? (f.validationRules as Prisma.InputJsonValue) : Prisma.JsonNull,
            visibilityRule: f.visibilityRule !== null ? (f.visibilityRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            requiredRule: f.requiredRule !== null ? (f.requiredRule as Prisma.InputJsonValue) : Prisma.JsonNull,
            repeaterColumns: f.repeaterColumns !== null ? (f.repeaterColumns as Prisma.InputJsonValue) : Prisma.JsonNull,
          },
        });
      }
      for (const c of ver.calculations) {
        await tx.templateCalculation.create({
          data: {
            templateVersionId: restored.id,
            calcKey: c.calcKey,
            formulaName: c.formulaName,
            formulaType: c.formulaType,
            outputFieldKey: c.outputFieldKey,
            inputFieldKeys: c.inputFieldKeys as Prisma.InputJsonValue,
            expressionAst: c.expressionAst,
            executionOrder: c.executionOrder,
            decimalPrecision: c.decimalPrecision,
            roundingMode: c.roundingMode,
            taxTreatment: c.taxTreatment,
            isVisible: c.isVisible,
          },
        });
      }
      for (const m of ver.mappings) {
        await tx.templateMapping.create({
          data: {
            templateVersionId: restored.id,
            sourceKey: m.sourceKey,
            pdfElementId: m.pdfElementId,
            label: m.label,
            pageNumber: m.pageNumber,
            formatPattern: m.formatPattern,
            isRequiredMapping: m.isRequiredMapping,
          },
        });
      }
      await tx.template.update({
        where: { id: templateId },
        data: { status: 'PUBLISHED', activeVersionId: restored.id },
      });
      await auditService.record(
        {
          actorUserId: actorId,
          action: 'TEMPLATE_VERSION_RESTORED',
          entityType: 'TEMPLATE',
          entityId: templateId,
          summary: `Restored v${ver.versionNumber} as published v${nextNum}`,
        },
        tx
      );
    });

    invalidateCache('templates');
    return this.getById(templateId);
  },
};
