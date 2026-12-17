import { env } from '@/config/env';
import type { InvoiceTemplate, TemplateStatus, UserProfile } from '@/types';
import { validateSafeExpressionSyntax } from '@/utils/safeFormulaEvaluator';
import { ApiError, httpClient } from './apiClient';
import { appendMockAudit, getMockDb, saveMockDb } from './mockDb';

export const templateService = {
  async listTemplates(includeDrafts: boolean): Promise<InvoiceTemplate[]> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: InvoiceTemplate[] }>('/templates');
      return res.data.data;
    }
    const list = getMockDb().templates;
    return includeDrafts ? list : list.filter((t) => t.status === 'PUBLISHED');
  },

  async getTemplateById(id: string): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      const res = await httpClient.get<{ data: InvoiceTemplate }>(`/templates/${id}`);
      return res.data.data;
    }
    const found = getMockDb().templates.find((t) => t.id === id);
    if (!found) throw new ApiError('Template not found', 404);
    return found;
  },

  async saveTemplate(template: InvoiceTemplate, actor: UserProfile, isNew = false): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      const isCreate = isNew || template.id.startsWith('tmpl-');
      const res = isCreate
        ? await httpClient.post<{ data: InvoiceTemplate }>('/templates', template)
        : await httpClient.put<{ data: InvoiceTemplate }>(`/templates/${template.id}`, template);
      return res.data.data;
    }

    // Validate all safe calculation expressions before saving
    for (const calc of template.calculations) {
      const check = validateSafeExpressionSyntax(calc.expressionAst);
      if (!check.valid) {
        throw new ApiError(`Invalid formula "${calc.formulaName}": ${check.error}`, 422, 'INVALID_FORMULA');
      }
    }

    const db = getMockDb();
    const idx = db.templates.findIndex((t) => t.id === template.id);
    const updated: InvoiceTemplate = {
      ...template,
      updatedAt: new Date().toISOString(),
    };

    if (idx >= 0) {
      db.templates[idx] = updated;
      appendMockAudit(db, actor, 'TEMPLATE_UPDATED', 'TEMPLATE', updated.id, `Saved template ${updated.name} (v${updated.versionNumber})`);
    } else {
      db.templates.unshift(updated);
      appendMockAudit(db, actor, 'TEMPLATE_CREATED', 'TEMPLATE', updated.id, `Created template ${updated.name}`);
    }
    saveMockDb(db);
    return updated;
  },

  async publishTemplate(id: string, changeNote: string, actor: UserProfile): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceTemplate }>(`/templates/${id}/publish`, { changeNote });
      return res.data.data;
    }
    const db = getMockDb();
    const tmpl = db.templates.find((t) => t.id === id);
    if (!tmpl) throw new ApiError('Template not found', 404);

    if (tmpl.sections.length === 0 || tmpl.fields.length === 0) {
      throw new ApiError('Template must contain at least one section and field before publishing', 422);
    }
    for (const calc of tmpl.calculations) {
      const check = validateSafeExpressionSyntax(calc.expressionAst);
      if (!check.valid) {
        throw new ApiError(`Formula error in "${calc.formulaName}": ${check.error}`, 422);
      }
    }
    const missingRequiredMap = tmpl.pdfMappings.filter((m) => m.isRequiredMapping && !m.pdfElementId);
    if (missingRequiredMap.length > 0) {
      throw new ApiError('All required PDF element mappings must be assigned before publishing', 422);
    }

    const nextVerNum = tmpl.status === 'DRAFT' && tmpl.versions.length <= 1 ? tmpl.versionNumber : tmpl.versionNumber + 1;
    const newVerId = `tv-${Date.now()}`;
    tmpl.versions.forEach((v) => {
      if (v.status === 'PUBLISHED') v.status = 'SUPERSEDED';
    });
    tmpl.versions.push({
      id: newVerId,
      versionNumber: nextVerNum,
      status: 'PUBLISHED',
      createdByName: actor.name,
      publishedByName: actor.name,
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      changeNote: changeNote || 'Published via Template Builder',
    });
    tmpl.versionNumber = nextVerNum;
    tmpl.activeVersionId = newVerId;
    tmpl.status = 'PUBLISHED';
    tmpl.updatedAt = new Date().toISOString();

    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      eventType: 'TEMPLATE_PUBLISHED',
      title: 'Template Published',
      message: `${tmpl.name} v${nextVerNum} is now available in the gallery.`,
      channel: 'IN_APP',
      isRead: false,
      createdAt: new Date().toISOString(),
      linkTo: '/templates',
    });
    appendMockAudit(db, actor, 'TEMPLATE_PUBLISHED', 'TEMPLATE', tmpl.id, `Published ${tmpl.name} v${nextVerNum}`);
    saveMockDb(db);
    return tmpl;
  },

  async duplicateTemplate(id: string, actor: UserProfile): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceTemplate }>(`/templates/${id}/duplicate`);
      return res.data.data;
    }
    const db = getMockDb();
    const src = db.templates.find((t) => t.id === id);
    if (!src) throw new ApiError('Template not found', 404);
    const copy: InvoiceTemplate = {
      ...JSON.parse(JSON.stringify(src)),
      id: `tmpl-${Date.now()}`,
      code: `${src.code}_COPY_${Math.floor(Math.random() * 90 + 10)}`,
      name: `${src.name} (Copy)`,
      status: 'DRAFT',
      versionNumber: 1,
      activeVersionId: `tv-copy-${Date.now()}`,
      versions: [
        {
          id: `tv-copy-${Date.now()}`,
          versionNumber: 1,
          status: 'DRAFT',
          createdByName: actor.name,
          createdAt: new Date().toISOString(),
          changeNote: `Duplicated from ${src.name} v${src.versionNumber}`,
        },
      ],
      updatedAt: new Date().toISOString(),
      createdByName: actor.name,
    };
    db.templates.unshift(copy);
    appendMockAudit(db, actor, 'TEMPLATE_DUPLICATED', 'TEMPLATE', copy.id, `Duplicated ${src.name} -> ${copy.name}`);
    saveMockDb(db);
    return copy;
  },

  async updateStatus(id: string, status: TemplateStatus, actor: UserProfile): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      if (status === 'ARCHIVED') {
        const res = await httpClient.delete<{ data: InvoiceTemplate }>(`/templates/${id}`);
        return res.data.data;
      }
      const res = await httpClient.post<{ data: InvoiceTemplate }>(`/templates/${id}/publish`, {
        changeNote: 'Re-published from template actions',
      });
      return res.data.data;
    }
    const db = getMockDb();
    const tmpl = db.templates.find((t) => t.id === id);
    if (!tmpl) throw new ApiError('Template not found', 404);
    tmpl.status = status;
    tmpl.updatedAt = new Date().toISOString();
    appendMockAudit(db, actor, `TEMPLATE_${status}`, 'TEMPLATE', tmpl.id, `Changed template ${tmpl.name} status to ${status}`);
    saveMockDb(db);
    return tmpl;
  },

  async restoreVersion(templateId: string, versionId: string, actor: UserProfile): Promise<InvoiceTemplate> {
    if (!env.useMockApi) {
      const res = await httpClient.post<{ data: InvoiceTemplate }>(
        `/templates/${templateId}/versions/${versionId}/restore`
      );
      return res.data.data;
    }
    return this.publishTemplate(templateId, `Restored version ${versionId}`, actor);
  },
};
