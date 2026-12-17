import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import PublishIcon from '@mui/icons-material/Publish';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { CURRENCIES, TEMPLATE_CATEGORIES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { companyService } from '@/services/companyService';
import { customerService } from '@/services/customerService';
import { productService } from '@/services/productService';
import { templateService } from '@/services/templateService';
import { DynamicFormRenderer } from '@/shared/components/DynamicFormRenderer';
import { InvoiceDocumentPreview } from '@/shared/components/InvoiceDocumentPreview';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type {
  ExtendedFieldType,
  FormulaType,
  InvoiceTemplate,
  PaperSize,
  PdfBlockStyleVariant,
  PdfLayoutBlock,
  RepeaterColumnConfig,
  RoundingMode,
  TemplateCalculationConfig,
  TemplateCategoryCode,
  TemplateFieldConfig,
  TemplateSectionConfig,
  VisibilityCondition,
} from '@/types';
import { calculateInvoicePreview, validateSafeExpressionSyntax } from '@/utils/safeFormulaEvaluator';

const FIELD_TYPES: Array<{ value: ExtendedFieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'textarea', label: 'Text Area' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'radio', label: 'Radio Button' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'address', label: 'Address' },
  { value: 'gstin', label: 'GSTIN' },
  { value: 'pan', label: 'PAN' },
  { value: 'file', label: 'File Upload' },
  { value: 'image', label: 'Image Upload' },
  { value: 'product_selector', label: 'Product Selector' },
  { value: 'customer_selector', label: 'Customer Selector' },
  { value: 'calculated', label: 'Calculated (Read-Only)' },
  { value: 'hidden', label: 'Hidden System Field' },
];

const DEFAULT_REPEATER_COLUMNS: RepeaterColumnConfig[] = [
  { key: 'productId', label: 'Product / Service', type: 'product_lookup', visible: true, showInPdf: false },
  { key: 'itemName', label: 'Description', type: 'text', required: true, visible: true, showInPdf: true },
  { key: 'hsnSac', label: 'HSN/SAC', type: 'text', required: true, visible: true, showInPdf: true },
  { key: 'quantity', label: 'Quantity', type: 'number', required: true, visible: true, showInPdf: true, defaultValue: 1 },
  { key: 'unit', label: 'Unit', type: 'text', visible: true, showInPdf: true, defaultValue: 'NOS' },
  { key: 'unitPrice', label: 'Rate', type: 'number', required: true, visible: true, showInPdf: true },
  { key: 'discountValue', label: 'Discount', type: 'number', visible: true, showInPdf: true, defaultValue: 0 },
  { key: 'gstRate', label: 'GST %', type: 'dropdown', visible: true, showInPdf: true, options: ['0', '5', '12', '18', '28'], defaultValue: 18 },
  { key: 'taxableAmount', label: 'Taxable Value', type: 'calculated', visible: true, showInPdf: true },
  { key: 'lineTotal', label: 'Line Total', type: 'calculated', visible: true, showInPdf: true },
];

function createBlankTemplate(authorName: string): InvoiceTemplate {
  const secMain: TemplateSectionConfig = {
    id: `sec-${Date.now()}-1`,
    sectionKey: 'general_details',
    title: 'General Invoice Details',
    sectionType: 'STANDARD',
    displayOrder: 1,
    columns: 2,
    isCollapsible: false,
  };
  const secItems: TemplateSectionConfig = {
    id: `sec-${Date.now()}-2`,
    sectionKey: 'line_items',
    title: 'Products & Services',
    sectionType: 'REPEATER',
    displayOrder: 2,
    columns: 1,
    isCollapsible: false,
  };
  return {
    id: `tmpl-${Date.now()}`,
    code: `CUSTOM_${Math.floor(Math.random() * 900 + 100)}`,
    name: 'Untitled Custom Invoice Template',
    description: 'Configured dynamically without code changes.',
    category: 'GST_TAX_INVOICE',
    status: 'DRAFT',
    activeVersionId: `tv-${Date.now()}`,
    versionNumber: 1,
    supportsGst: true,
    defaultCurrency: 'INR',
    paperSize: 'A4',
    orientation: 'portrait',
    accentColor: '#155EEF',
    sections: [secMain, secItems],
    fields: [
      {
        id: `fld-${Date.now()}-1`,
        sectionId: secMain.id,
        fieldKey: 'reference_number',
        label: 'Reference / PO Number',
        fieldType: 'text',
        placeholder: 'Optional PO reference',
        isRequired: false,
        isReadOnly: false,
        includeInPdf: true,
        includeInCalc: false,
        displayOrder: 1,
        colSpan: 6,
      },
      {
        id: `fld-${Date.now()}-2`,
        sectionId: secItems.id,
        fieldKey: 'items',
        label: 'Line Items',
        fieldType: 'repeater',
        isRequired: true,
        isReadOnly: false,
        includeInPdf: true,
        includeInCalc: true,
        displayOrder: 1,
        colSpan: 12,
        repeaterColumns: DEFAULT_REPEATER_COLUMNS,
      },
    ],
    calculations: [
      {
        id: `calc-${Date.now()}-1`,
        calcKey: 'grand_total_rule',
        formulaName: 'Grand Total with GST',
        formulaType: 'GST_ENGINE',
        outputFieldKey: 'grandTotal',
        inputFieldKeys: ['taxableAmount', 'totalTaxAmount', 'additionalCharges'],
        expressionAst: 'ROUND(taxableAmount + totalTaxAmount + additionalCharges, 0)',
        executionOrder: 1,
        decimalPrecision: 2,
        roundingMode: 'HALF_UP',
        isVisible: true,
      },
    ],
    pdfBlocks: [
      { id: 'blk_logo', type: 'COMPANY_LOGO', label: 'Company Logo', visible: true, order: 1, zone: 'HEADER', alignment: 'left', widthPercent: 25 },
      { id: 'blk_company', type: 'COMPANY_DETAILS', label: 'Company Details', visible: true, order: 2, zone: 'HEADER', alignment: 'left', widthPercent: 45 },
      { id: 'blk_title', type: 'INVOICE_TITLE', label: 'Invoice Title', visible: true, order: 3, zone: 'HEADER', alignment: 'right', widthPercent: 30, customText: 'TAX INVOICE' },
      { id: 'blk_customer', type: 'CUSTOMER_DETAILS', label: 'Customer Details', visible: true, order: 4, zone: 'BODY', alignment: 'left', widthPercent: 60 },
      { id: 'blk_meta', type: 'INVOICE_METADATA', label: 'Invoice Metadata', visible: true, order: 5, zone: 'BODY', alignment: 'right', widthPercent: 40 },
      { id: 'blk_table', type: 'PRODUCT_TABLE', label: 'Product Table', visible: true, order: 6, zone: 'BODY', alignment: 'left', widthPercent: 100 },
      { id: 'blk_tax', type: 'TAX_SUMMARY', label: 'Tax Summary', visible: true, order: 7, zone: 'BODY', alignment: 'right', widthPercent: 50 },
      { id: 'blk_pay', type: 'PAYMENT_DETAILS', label: 'Payment Details', visible: true, order: 8, zone: 'BODY', alignment: 'left', widthPercent: 50 },
      { id: 'blk_terms', type: 'TERMS_AND_CONDITIONS', label: 'Terms & Conditions', visible: true, order: 9, zone: 'FOOTER', alignment: 'left', widthPercent: 65 },
      { id: 'blk_sig', type: 'SIGNATURE_AREA', label: 'Signature Area', visible: true, order: 10, zone: 'FOOTER', alignment: 'right', widthPercent: 35 },
      { id: 'blk_footer', type: 'FOOTER', label: 'Footer', visible: true, order: 11, zone: 'FOOTER', alignment: 'center', widthPercent: 100, customText: 'Thank you for your business.' },
    ],
    pdfMappings: [
      { id: 'm1', sourceKey: 'company.companyName', pdfElementId: 'blk_company', label: 'Company Info', isRequiredMapping: true },
      { id: 'm2', sourceKey: 'customer.name', pdfElementId: 'blk_customer', label: 'Customer Info', isRequiredMapping: true },
      { id: 'm3', sourceKey: 'system.invoiceNumber', pdfElementId: 'blk_meta', label: 'Invoice Number', isRequiredMapping: true },
      { id: 'm4', sourceKey: 'calc.grandTotal', pdfElementId: 'blk_tax', label: 'Grand Total', isRequiredMapping: true },
    ],
    versions: [
      { id: `tv-${Date.now()}`, versionNumber: 1, status: 'DRAFT', createdByName: authorName, createdAt: new Date().toISOString() },
    ],
    updatedAt: new Date().toISOString(),
    createdByName: authorName,
  };
}

export const TemplateBuilderPage: React.FC = () => {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState<InvoiceTemplate | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'FORM' | 'PDF'>('FORM');
  const [saving, setSaving] = useState(false);

  const { data: loadedTemplate } = useQuery({
    queryKey: ['template', id],
    queryFn: () => templateService.getTemplateById(id!),
    enabled: !isNew,
  });

  const { data: company } = useQuery({ queryKey: ['company'], queryFn: companyService.getCompanyProfile });
  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: customerService.listCustomers,
    enabled: hasPermission('customers:read'),
  });
  const { data: products = [] } = useQuery({
    queryKey: ['products', user?.id],
    queryFn: () => productService.listProducts(user!),
    enabled: Boolean(user) && hasPermission('products:read'),
  });

  useEffect(() => {
    if (isNew && !draft && user) {
      const fresh = createBlankTemplate(user.name);
      setDraft(fresh);
      setSelectedFieldId(fresh.fields[0]?.id || null);
    } else if (!isNew && loadedTemplate && !draft) {
      const cloned: InvoiceTemplate = JSON.parse(JSON.stringify(loadedTemplate));
      setDraft(cloned);
      setSelectedFieldId(cloned.fields[0]?.id || null);
    }
  }, [isNew, loadedTemplate, draft, user]);

  const samplePreviewCalc = useMemo(
    () =>
      calculateInvoicePreview({
        companyStateCode: company?.stateCode || '29',
        placeOfSupplyCode: '29',
        currencyCode: draft?.defaultCurrency || 'INR',
        isReverseCharge: false,
        supportsGst: draft?.supportsGst ?? true,
        invoiceDiscountType: 'NONE',
        invoiceDiscountValue: 0,
        additionalCharges: 0,
        roundingMode: 'HALF_UP',
        items: [
          {
            id: 'preview-item-1',
            itemName: 'Sample Configurable Item',
            hsnSac: '998314',
            quantity: 2,
            unit: 'NOS',
            unitPrice: 5000,
            discountType: 'NONE',
            discountValue: 0,
            gstRate: 18,
            taxTreatment: 'TAXABLE',
            isTaxInclusive: false,
          },
        ],
      }),
    [company?.stateCode, draft?.defaultCurrency, draft?.supportsGst]
  );

  if (!draft) {
    return (
      <PageContainer title="Loading Template Builder...">
        <Typography>Preparing builder workspace...</Typography>
      </PageContainer>
    );
  }

  const selectedField = draft.fields.find((f) => f.id === selectedFieldId) ?? null;

  const updateField = (fieldId: string, patch: Partial<TemplateFieldConfig>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            fields: prev.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
          }
        : prev
    );
  };

  const addSection = () => {
    const newSec: TemplateSectionConfig = {
      id: `sec-${Date.now()}`,
      sectionKey: `section_${draft.sections.length + 1}`,
      title: `Custom Section ${draft.sections.length + 1}`,
      sectionType: 'STANDARD',
      displayOrder: draft.sections.length + 1,
      columns: 2,
      isCollapsible: false,
    };
    setDraft({ ...draft, sections: [...draft.sections, newSec] });
  };

  const addFieldToSection = (sectionId: string) => {
    const secFields = draft.fields.filter((f) => f.sectionId === sectionId);
    const newField: TemplateFieldConfig = {
      id: `fld-${Date.now()}`,
      sectionId,
      fieldKey: `custom_field_${draft.fields.length + 1}`,
      label: `New Field ${draft.fields.length + 1}`,
      fieldType: 'text',
      placeholder: '',
      isRequired: false,
      isReadOnly: false,
      includeInPdf: true,
      includeInCalc: false,
      displayOrder: secFields.length + 1,
      colSpan: 6,
    };
    setDraft({ ...draft, fields: [...draft.fields, newField] });
    setSelectedFieldId(newField.id);
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const sorted = [...draft.sections].sort((a, b) => a.displayOrder - b.displayOrder);
    const target = index + dir;
    if (target < 0 || target >= sorted.length) return;
    [sorted[index], sorted[target]] = [sorted[target], sorted[index]];
    setDraft({
      ...draft,
      sections: sorted.map((s, idx) => ({ ...s, displayOrder: idx + 1 })),
    });
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const sorted = [...draft.pdfBlocks].sort((a, b) => a.order - b.order);
    const target = index + dir;
    if (target < 0 || target >= sorted.length) return;
    [sorted[index], sorted[target]] = [sorted[target], sorted[index]];
    setDraft({
      ...draft,
      pdfBlocks: sorted.map((b, idx) => ({ ...b, order: idx + 1 })),
    });
  };

  const addCalculation = () => {
    const nextCalc: TemplateCalculationConfig = {
      id: `calc-${Date.now()}`,
      calcKey: `calc_${draft.calculations.length + 1}`,
      formulaName: 'Custom Charge Formula',
      formulaType: 'ARITHMETIC',
      outputFieldKey: 'custom_output',
      inputFieldKeys: ['taxableAmount'],
      expressionAst: 'ROUND(taxableAmount * 0.02, 2)',
      executionOrder: draft.calculations.length + 1,
      decimalPrecision: 2,
      roundingMode: 'HALF_UP',
      isVisible: true,
    };
    setDraft({ ...draft, calculations: [...draft.calculations, nextCalc] });
  };

  const handleSaveDraft = async () => {
    if (!user) return;
    try {
      setSaving(true);
      const saved = await templateService.saveTemplate(draft, user, isNew);
      setDraft(saved);
      await queryClient.invalidateQueries({ queryKey: ['templates'] });
      showToast('Template draft saved', 'success');
      if (isNew) navigate(`/templates/${saved.id}/edit`, { replace: true });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to save template', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!user) return;
    try {
      setSaving(true);
      const saved = await templateService.saveTemplate(draft, user, isNew);
      const published = await templateService.publishTemplate(saved.id, 'Published via Template Builder', user);
      setDraft(published);
      await queryClient.invalidateQueries({ queryKey: ['templates'] });
      showToast(`Published ${published.name} v${published.versionNumber}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Publish failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const repeaterField = draft.fields.find((f) => f.fieldType === 'repeater');
  const repeaterColumns = repeaterField?.repeaterColumns ?? DEFAULT_REPEATER_COLUMNS;

  return (
    <PageContainer
      title={`Template Builder — ${draft.name}`}
      subtitle="No-code configuration for template metadata, dynamic fields, conditional rules, repeater rows, safe calculations, and PDF layout."
      breadcrumbs={[{ label: 'Templates', to: '/templates' }, { label: 'Builder' }]}
      actions={
        <Stack direction="row" spacing={1} alignItems="center">
          <StatusBadge status={draft.status} size="medium" />
          <Chip label={`v${draft.versionNumber}`} size="small" />
          <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/templates')}>
            Cancel
          </Button>
          <Button
            variant="outlined"
            startIcon={<SaveOutlinedIcon />}
            disabled={saving}
            onClick={handleSaveDraft}
          >
            Save Draft
          </Button>
          {hasPermission('templates:publish') && (
            <Button
              variant="contained"
              startIcon={<PublishIcon />}
              disabled={saving}
              onClick={handlePublish}
            >
              Publish Template
            </Button>
          )}
        </Stack>
      }
    >
      <Card sx={{ mb: 3 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}
        >
          <Tab label="1. Template & PDF Layout" />
          <Tab label="2. Sections & Field Builder" />
          <Tab label="3. Conditional Logic & Repeater" />
          <Tab label="4. Calculations & Safe Formulas" />
          <Tab label="5. Live Form & PDF Preview" />
        </Tabs>

        <CardContent>
          {/* TAB 0: TEMPLATE METADATA & PDF LAYOUT */}
          {tab === 0 && (
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 5 }}>
                <Typography variant="h6" mb={2}>
                  Template Configuration
                </Typography>
                <Stack spacing={2}>
                  <TextField
                    label="Template Name"
                    size="small"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                  <TextField
                    label="Template Code"
                    size="small"
                    value={draft.code}
                    onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                  />
                  <TextField
                    label="Description"
                    size="small"
                    multiline
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                  <TextField
                    select
                    label="Category"
                    size="small"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as TemplateCategoryCode })}
                  >
                    {TEMPLATE_CATEGORIES.map((c) => (
                      <MenuItem key={c.code} value={c.code}>
                        {c.label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Stack direction="row" spacing={2}>
                    <TextField
                      select
                      fullWidth
                      label="Default Currency"
                      size="small"
                      value={draft.defaultCurrency}
                      onChange={(e) => setDraft({ ...draft, defaultCurrency: e.target.value })}
                    >
                      {CURRENCIES.map((c) => (
                        <MenuItem key={c.code} value={c.code}>
                          {c.code}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      select
                      fullWidth
                      label="Paper Size"
                      size="small"
                      value={draft.paperSize}
                      onChange={(e) => setDraft({ ...draft, paperSize: e.target.value as PaperSize })}
                    >
                      <MenuItem value="A4">A4</MenuItem>
                      <MenuItem value="A5">A5</MenuItem>
                      <MenuItem value="LETTER">Letter</MenuItem>
                      <MenuItem value="CUSTOM">Custom</MenuItem>
                    </TextField>
                  </Stack>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <FormControlLabel
                      control={
                        <Switch
                          checked={draft.supportsGst}
                          onChange={(e) => setDraft({ ...draft, supportsGst: e.target.checked })}
                        />
                      }
                      label="Indian GST Enabled"
                    />
                    <TextField
                      label="Brand Accent"
                      type="color"
                      size="small"
                      value={draft.accentColor}
                      onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                      sx={{ width: 140 }}
                    />
                  </Stack>
                </Stack>
              </Grid>

              <Grid size={{ xs: 12, md: 7 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <Typography variant="h6">
                    Visual PDF Layout Block Configurator
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={() => {
                      const newBlock: PdfLayoutBlock = {
                        id: `blk_panel_${Date.now()}`,
                        type: 'DYNAMIC_PANEL',
                        label: 'Dynamic Info Panel',
                        visible: true,
                        order: draft.pdfBlocks.length + 1,
                        zone: 'BODY',
                        alignment: 'left',
                        widthPercent: 50,
                        styleVariant: 'PANEL_MUTED',
                        customText: 'BOOKING & ITINERARY SUMMARY:',
                        mappedFieldKeys: draft.fields
                          .filter((f) => f.includeInPdf && f.fieldType !== 'repeater')
                          .map((f) => f.fieldKey),
                      };
                      setDraft({ ...draft, pdfBlocks: [...draft.pdfBlocks, newBlock] });
                    }}
                  >
                    Add Dynamic Panel
                  </Button>
                </Stack>
                <Typography variant="body2" color="text.secondary" mb={2}>
                  Toggle, reorder, style, and map PDF regions (Logo, Company Details, Title, Customer, Dynamic Panels, Metadata, Product Table, Tax Summary, Payment/QR, Terms, Signature, Footer).
                </Typography>
                <Stack spacing={1}>
                  {[...draft.pdfBlocks]
                    .sort((a, b) => a.order - b.order)
                    .map((blk, idx) => (
                      <Card key={blk.id} variant="outlined" sx={{ p: 1.25 }}>
                        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={1} flexWrap="wrap" useFlexGap>
                          <Checkbox
                            size="small"
                            checked={blk.visible}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                pdfBlocks: draft.pdfBlocks.map((b) =>
                                  b.id === blk.id ? { ...b, visible: e.target.checked } : b
                                ),
                              })
                            }
                          />
                          <Box sx={{ flex: 1, minWidth: 130 }}>
                            <Typography variant="body2" fontWeight={600}>
                              {blk.label}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {blk.type} • {blk.id}
                            </Typography>
                          </Box>
                          <TextField
                            select
                            size="small"
                            label="Zone"
                            value={blk.zone}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                pdfBlocks: draft.pdfBlocks.map((b) =>
                                  b.id === blk.id ? { ...b, zone: e.target.value as PdfLayoutBlock['zone'] } : b
                                ),
                              })
                            }
                            sx={{ width: 100 }}
                          >
                            <MenuItem value="HEADER">Header</MenuItem>
                            <MenuItem value="BODY">Body</MenuItem>
                            <MenuItem value="FOOTER">Footer</MenuItem>
                          </TextField>
                          <TextField
                            select
                            size="small"
                            label="Style"
                            value={blk.styleVariant || 'DEFAULT'}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                pdfBlocks: draft.pdfBlocks.map((b) =>
                                  b.id === blk.id ? { ...b, styleVariant: e.target.value as PdfBlockStyleVariant } : b
                                ),
                              })
                            }
                            sx={{ width: 135 }}
                          >
                            <MenuItem value="DEFAULT">Standard</MenuItem>
                            <MenuItem value="PILL_BADGE">Accent Pill Badge</MenuItem>
                            <MenuItem value="PANEL_MUTED">Light Grey Panel</MenuItem>
                            <MenuItem value="PANEL_ACCENT">Accent Tint Panel</MenuItem>
                          </TextField>
                          {(blk.type === 'INVOICE_TITLE' ||
                            blk.type === 'FOOTER' ||
                            blk.type === 'DYNAMIC_PANEL' ||
                            blk.type === 'CUSTOMER_DETAILS' ||
                            blk.type === 'PAYMENT_DETAILS' ||
                            blk.type === 'TAX_SUMMARY' ||
                            blk.type === 'TERMS_AND_CONDITIONS' ||
                            blk.type === 'SIGNATURE_AREA') && (
                            <TextField
                              size="small"
                              label="Heading / Text"
                              value={blk.customText || ''}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  pdfBlocks: draft.pdfBlocks.map((b) =>
                                    b.id === blk.id ? { ...b, customText: e.target.value } : b
                                  ),
                                })
                              }
                              sx={{ minWidth: 165 }}
                            />
                          )}
                          <TextField
                            select
                            size="small"
                            label="Align"
                            value={blk.alignment}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                pdfBlocks: draft.pdfBlocks.map((b) =>
                                  b.id === blk.id ? { ...b, alignment: e.target.value as PdfLayoutBlock['alignment'] } : b
                                ),
                              })
                            }
                            sx={{ width: 92 }}
                          >
                            <MenuItem value="left">Left</MenuItem>
                            <MenuItem value="center">Center</MenuItem>
                            <MenuItem value="right">Right</MenuItem>
                          </TextField>
                          <Stack direction="row">
                            <IconButton size="small" onClick={() => moveBlock(idx, -1)} aria-label="Move block up">
                              <ArrowUpwardIcon fontSize="small" />
                            </IconButton>
                            <IconButton size="small" onClick={() => moveBlock(idx, 1)} aria-label="Move block down">
                              <ArrowDownwardIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        </Stack>
                        {blk.type === 'DYNAMIC_PANEL' && (
                          <Box sx={{ mt: 1, pt: 1, borderTop: 1, borderColor: 'divider' }}>
                            <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
                              Mapped Fields Displayed in Panel:
                            </Typography>
                            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                              {draft.fields
                                .filter((f) => f.fieldType !== 'repeater' && f.fieldType !== 'hidden')
                                .map((f) => {
                                  const selected = (blk.mappedFieldKeys ?? []).includes(f.fieldKey);
                                  return (
                                    <Chip
                                      key={f.fieldKey}
                                      size="small"
                                      label={f.label}
                                      color={selected ? 'primary' : 'default'}
                                      variant={selected ? 'filled' : 'outlined'}
                                      onClick={() => {
                                        const cur = blk.mappedFieldKeys ?? [];
                                        const next = selected
                                          ? cur.filter((k) => k !== f.fieldKey)
                                          : [...cur, f.fieldKey];
                                        setDraft({
                                          ...draft,
                                          pdfBlocks: draft.pdfBlocks.map((b) =>
                                            b.id === blk.id ? { ...b, mappedFieldKeys: next } : b
                                          ),
                                        });
                                      }}
                                    />
                                  );
                                })}
                            </Stack>
                          </Box>
                        )}
                      </Card>
                    ))}
                </Stack>

                <Typography variant="h6" mt={3} mb={1}>
                  PDF Element Mappings
                </Typography>
                <Stack spacing={1}>
                  {draft.pdfMappings.map((mp, idx) => (
                    <Stack key={mp.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                      <TextField
                        size="small"
                        label="Mapping Label"
                        value={mp.label}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, label: e.target.value } : m
                            ),
                          })
                        }
                      />
                      <TextField
                        size="small"
                        label="Source Key"
                        value={mp.sourceKey}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, sourceKey: e.target.value } : m
                            ),
                          })
                        }
                      />
                      <TextField
                        select
                        size="small"
                        label="PDF Block"
                        value={mp.pdfElementId}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, pdfElementId: e.target.value } : m
                            ),
                          })
                        }
                        sx={{ minWidth: 160 }}
                      >
                        {draft.pdfBlocks.map((b) => (
                          <MenuItem key={b.id} value={b.id}>{b.label}</MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  ))}
                </Stack>
              </Grid>
            </Grid>
          )}

          {/* TAB 1: SECTIONS & FIELD BUILDER */}
          {tab === 1 && (
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 7 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                  <Typography variant="h6">Sections & Fields</Typography>
                  <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={addSection}>
                    Add Section
                  </Button>
                </Stack>
                <Stack spacing={2}>
                  {[...draft.sections]
                    .sort((a, b) => a.displayOrder - b.displayOrder)
                    .map((sec, sIdx) => {
                      const secFields = draft.fields
                        .filter((f) => f.sectionId === sec.id)
                        .sort((a, b) => a.displayOrder - b.displayOrder);
                      return (
                        <Card key={sec.id} variant="outlined">
                          <CardContent>
                            <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                              <TextField
                                size="small"
                                label="Section Title"
                                value={sec.title}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    sections: draft.sections.map((s) =>
                                      s.id === sec.id ? { ...s, title: e.target.value } : s
                                    ),
                                  })
                                }
                                sx={{ flex: 1 }}
                              />
                              <TextField
                                select
                                size="small"
                                label="Cols"
                                value={sec.columns}
                                disabled={sec.sectionType === 'REPEATER'}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    sections: draft.sections.map((s) =>
                                      s.id === sec.id ? { ...s, columns: Number(e.target.value) as 1 | 2 | 3 } : s
                                    ),
                                  })
                                }
                                sx={{ width: 85 }}
                              >
                                <MenuItem value={1}>1</MenuItem>
                                <MenuItem value={2}>2</MenuItem>
                                <MenuItem value={3}>3</MenuItem>
                              </TextField>
                              <IconButton size="small" onClick={() => moveSection(sIdx, -1)} aria-label="Move section up">
                                <ArrowUpwardIcon fontSize="small" />
                              </IconButton>
                              <IconButton size="small" onClick={() => moveSection(sIdx, 1)} aria-label="Move section down">
                                <ArrowDownwardIcon fontSize="small" />
                              </IconButton>
                              {sec.sectionType === 'STANDARD' && (
                                <Button size="small" startIcon={<AddIcon />} onClick={() => addFieldToSection(sec.id)}>
                                  Field
                                </Button>
                              )}
                            </Stack>
                            <Divider sx={{ mb: 1.5 }} />
                            <Stack spacing={1}>
                              {secFields.map((fld) => (
                                <Box
                                  key={fld.id}
                                  onClick={() => setSelectedFieldId(fld.id)}
                                  sx={{
                                    p: 1.25,
                                    borderRadius: 1.5,
                                    border: 1,
                                    borderColor: selectedFieldId === fld.id ? 'primary.main' : 'divider',
                                    bgcolor: selectedFieldId === fld.id ? 'action.selected' : 'transparent',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                  }}
                                >
                                  <Box>
                                    <Typography variant="body2" fontWeight={600}>
                                      {fld.label} {fld.isRequired && '*'}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      key: <code>{fld.fieldKey}</code> • type: {fld.fieldType}
                                    </Typography>
                                  </Box>
                                  {fld.fieldType !== 'repeater' && (
                                    <IconButton
                                      size="small"
                                      color="error"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDraft({
                                          ...draft,
                                          fields: draft.fields.filter((f) => f.id !== fld.id),
                                        });
                                      }}
                                      aria-label="Delete field"
                                    >
                                      <DeleteOutlineIcon fontSize="small" />
                                    </IconButton>
                                  )}
                                </Box>
                              ))}
                            </Stack>
                          </CardContent>
                        </Card>
                      );
                    })}
                </Stack>
              </Grid>

              {/* Field Properties Inspector */}
              <Grid size={{ xs: 12, md: 5 }}>
                <Card variant="outlined" sx={{ position: { md: 'sticky' }, top: { md: 84 } }}>
                  <CardContent>
                    <Typography variant="h6" mb={2}>
                      Field Inspector
                    </Typography>
                    {!selectedField ? (
                      <Typography variant="body2" color="text.secondary">
                        Select a field on the left to configure its type, key, validation rules, and options.
                      </Typography>
                    ) : (
                      <Stack spacing={2}>
                        <TextField
                          label="Field Label"
                          size="small"
                          value={selectedField.label}
                          onChange={(e) => updateField(selectedField.id, { label: e.target.value })}
                        />
                        <TextField
                          label="Unique Field Key"
                          size="small"
                          value={selectedField.fieldKey}
                          disabled={selectedField.fieldType === 'repeater'}
                          onChange={(e) =>
                            updateField(selectedField.id, {
                              fieldKey: e.target.value.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase(),
                            })
                          }
                        />
                        {selectedField.fieldType !== 'repeater' && (
                          <TextField
                            select
                            label="Field Type"
                            size="small"
                            value={selectedField.fieldType}
                            onChange={(e) =>
                              updateField(selectedField.id, { fieldType: e.target.value as ExtendedFieldType })
                            }
                          >
                            {FIELD_TYPES.map((ft) => (
                              <MenuItem key={ft.value} value={ft.value}>
                                {ft.label}
                              </MenuItem>
                            ))}
                          </TextField>
                        )}
                        <TextField
                          label="Placeholder"
                          size="small"
                          value={selectedField.placeholder || ''}
                          onChange={(e) => updateField(selectedField.id, { placeholder: e.target.value })}
                        />
                        <TextField
                          label="Default Value"
                          size="small"
                          value={selectedField.defaultValue === undefined ? '' : String(selectedField.defaultValue)}
                          onChange={(e) => updateField(selectedField.id, { defaultValue: e.target.value })}
                        />
                        {(selectedField.fieldType === 'dropdown' || selectedField.fieldType === 'radio') && (
                          <TextField
                            label="Options (comma-separated)"
                            size="small"
                            helperText="Example: Business, Individual"
                            value={(selectedField.options || []).map((o) => o.label).join(', ')}
                            onChange={(e) => {
                              const opts = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                                .map((s) => ({ label: s, value: s.toUpperCase().replace(/\s+/g, '_') }));
                              updateField(selectedField.id, { options: opts });
                            }}
                          />
                        )}
                        {selectedField.fieldType === 'number' && (
                          <Stack direction="row" spacing={1}>
                            <TextField
                              label="Min Value"
                              type="number"
                              size="small"
                              value={selectedField.validationRules?.min ?? ''}
                              onChange={(e) =>
                                updateField(selectedField.id, {
                                  validationRules: {
                                    ...selectedField.validationRules,
                                    min: e.target.value === '' ? undefined : Number(e.target.value),
                                  },
                                })
                              }
                            />
                            <TextField
                              label="Max Value"
                              type="number"
                              size="small"
                              value={selectedField.validationRules?.max ?? ''}
                              onChange={(e) =>
                                updateField(selectedField.id, {
                                  validationRules: {
                                    ...selectedField.validationRules,
                                    max: e.target.value === '' ? undefined : Number(e.target.value),
                                  },
                                })
                              }
                            />
                          </Stack>
                        )}
                        <Stack direction="row" flexWrap="wrap" gap={1}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={selectedField.isRequired}
                                onChange={(e) => updateField(selectedField.id, { isRequired: e.target.checked })}
                              />
                            }
                            label="Required"
                          />
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={selectedField.includeInPdf}
                                onChange={(e) => updateField(selectedField.id, { includeInPdf: e.target.checked })}
                              />
                            }
                            label="Include in PDF"
                          />
                        </Stack>
                      </Stack>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          )}

          {/* TAB 2: CONDITIONAL LOGIC & REPEATER */}
          {tab === 2 && (
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="h6" mb={1}>
                  Conditional Field Visibility Rules
                </Typography>
                <Typography variant="body2" color="text.secondary" mb={2}>
                  Show or hide a field dynamically based on another field's value (e.g., show Buyer GSTIN when Customer Type = BUSINESS).
                </Typography>
                <Stack spacing={2}>
                  {draft.fields
                    .filter((f) => f.fieldType !== 'repeater')
                    .map((f) => {
                      const cond = f.visibilityRule?.conditions[0];
                      return (
                        <Card key={f.id} variant="outlined" sx={{ p: 1.5 }}>
                          <Typography variant="subtitle2" mb={1}>
                            Target Field: {f.label} (<code>{f.fieldKey}</code>)
                          </Typography>
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                            <TextField
                              select
                              size="small"
                              label="When Field"
                              value={cond?.field || ''}
                              onChange={(e) => {
                                const srcKey = e.target.value;
                                if (!srcKey) {
                                  updateField(f.id, { visibilityRule: undefined });
                                } else {
                                  updateField(f.id, {
                                    visibilityRule: {
                                      operator: 'AND',
                                      conditions: [
                                        {
                                          field: srcKey,
                                          op: cond?.op || 'eq',
                                          value: cond?.value ?? '',
                                        },
                                      ],
                                    },
                                  });
                                }
                              }}
                              sx={{ minWidth: 160 }}
                            >
                              <MenuItem value="">Always Visible</MenuItem>
                              {draft.fields
                                .filter((other) => other.id !== f.id && other.fieldType !== 'repeater')
                                .map((other) => (
                                  <MenuItem key={other.id} value={other.fieldKey}>
                                    {other.label}
                                  </MenuItem>
                                ))}
                            </TextField>

                            {cond && (
                              <>
                                <TextField
                                  select
                                  size="small"
                                  label="Operator"
                                  value={cond.op}
                                  onChange={(e) =>
                                    updateField(f.id, {
                                      visibilityRule: {
                                        operator: 'AND',
                                        conditions: [{ ...cond, op: e.target.value as VisibilityCondition['op'] }],
                                      },
                                    })
                                  }
                                  sx={{ width: 130 }}
                                >
                                  <MenuItem value="eq">Equals</MenuItem>
                                  <MenuItem value="neq">Not Equals</MenuItem>
                                  <MenuItem value="isNotEmpty">Is Filled</MenuItem>
                                </TextField>
                                <TextField
                                  size="small"
                                  label="Value (e.g. true / BUSINESS)"
                                  value={String(cond.value ?? '')}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const parsed = raw === 'true' ? true : raw === 'false' ? false : raw;
                                    updateField(f.id, {
                                      visibilityRule: {
                                        operator: 'AND',
                                        conditions: [{ ...cond, value: parsed }],
                                      },
                                    });
                                  }}
                                />
                              </>
                            )}
                          </Stack>
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} mt={1}>
                            <TextField
                              select
                              size="small"
                              label="Conditionally Required When"
                              value={f.requiredRule?.conditions[0]?.field || ''}
                              onChange={(e) => {
                                const srcKey = e.target.value;
                                if (!srcKey) {
                                  updateField(f.id, { requiredRule: undefined });
                                } else {
                                  updateField(f.id, {
                                    requiredRule: {
                                      operator: 'AND',
                                      conditions: [{ field: srcKey, op: 'eq', value: f.requiredRule?.conditions[0]?.value ?? true }],
                                    },
                                  });
                                }
                              }}
                              sx={{ minWidth: 200 }}
                            >
                              <MenuItem value="">Static Required Setting Only</MenuItem>
                              {draft.fields
                                .filter((other) => other.id !== f.id && other.fieldType !== 'repeater')
                                .map((other) => (
                                  <MenuItem key={other.id} value={other.fieldKey}>
                                    {other.label}
                                  </MenuItem>
                                ))}
                            </TextField>
                            {f.requiredRule?.conditions[0] && (
                              <TextField
                                size="small"
                                label="Required Value"
                                value={String(f.requiredRule.conditions[0].value ?? '')}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const parsed = raw === 'true' ? true : raw === 'false' ? false : raw;
                                  updateField(f.id, {
                                    requiredRule: {
                                      operator: 'AND',
                                      conditions: [{ field: f.requiredRule!.conditions[0].field, op: 'eq', value: parsed }],
                                    },
                                  });
                                }}
                              />
                            )}
                          </Stack>
                        </Card>
                      );
                    })}
                </Stack>
              </Grid>

              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="h6" mb={1}>
                  Repeating Product Row Columns
                </Typography>
                <Typography variant="body2" color="text.secondary" mb={2}>
                  Configure which line-item columns appear in the repeatable product table for this template.
                </Typography>
                <Stack spacing={1}>
                  {repeaterColumns.map((col, idx) => (
                    <Card key={col.key} variant="outlined" sx={{ p: 1.25 }}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Checkbox
                          size="small"
                          checked={col.visible}
                          onChange={(e) => {
                            if (!repeaterField) return;
                            const nextCols = repeaterColumns.map((c, i) =>
                              i === idx ? { ...c, visible: e.target.checked } : c
                            );
                            updateField(repeaterField.id, { repeaterColumns: nextCols });
                          }}
                        />
                        <Typography variant="caption">Form</Typography>
                        <Checkbox
                          size="small"
                          checked={col.showInPdf !== false}
                          onChange={(e) => {
                            if (!repeaterField) return;
                            const nextCols = repeaterColumns.map((c, i) =>
                              i === idx ? { ...c, showInPdf: e.target.checked } : c
                            );
                            updateField(repeaterField.id, { repeaterColumns: nextCols });
                          }}
                        />
                        <Typography variant="caption">PDF</Typography>
                        <TextField
                          size="small"
                          label="Column Header"
                          value={col.label}
                          onChange={(e) => {
                            if (!repeaterField) return;
                            const nextCols = repeaterColumns.map((c, i) =>
                              i === idx ? { ...c, label: e.target.value } : c
                            );
                            updateField(repeaterField.id, { repeaterColumns: nextCols });
                          }}
                          sx={{ flex: 1 }}
                        />
                        <Chip size="small" label={col.type} />
                      </Stack>
                    </Card>
                  ))}
                </Stack>

                <Typography variant="h6" mt={3} mb={1}>
                  PDF Element Mappings
                </Typography>
                <Stack spacing={1}>
                  {draft.pdfMappings.map((mp, idx) => (
                    <Stack key={mp.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                      <TextField
                        size="small"
                        label="Mapping Label"
                        value={mp.label}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, label: e.target.value } : m
                            ),
                          })
                        }
                      />
                      <TextField
                        size="small"
                        label="Source Key"
                        value={mp.sourceKey}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, sourceKey: e.target.value } : m
                            ),
                          })
                        }
                      />
                      <TextField
                        select
                        size="small"
                        label="PDF Block"
                        value={mp.pdfElementId}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pdfMappings: draft.pdfMappings.map((m, i) =>
                              i === idx ? { ...m, pdfElementId: e.target.value } : m
                            ),
                          })
                        }
                        sx={{ minWidth: 160 }}
                      >
                        {draft.pdfBlocks.map((b) => (
                          <MenuItem key={b.id} value={b.id}>{b.label}</MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  ))}
                </Stack>
              </Grid>
            </Grid>
          )}

          {/* TAB 3: SAFE CALCULATIONS */}
          {tab === 3 && (
            <Box>
              <Alert severity="info" sx={{ mb: 2 }}>
                Security Rule: Formulas use the safe arithmetic DSL (<code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>, <code>SUM</code>, <code>MIN</code>, <code>MAX</code>, <code>ROUND</code>, <code>IF</code>) evaluated via Decimal arithmetic—never arbitrary JavaScript.
              </Alert>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6">Configured Calculation Rules</Typography>
                <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={addCalculation}>
                  Add Formula Rule
                </Button>
              </Stack>
              <Stack spacing={2}>
                {draft.calculations.map((calc, idx) => {
                  const syntaxCheck = validateSafeExpressionSyntax(calc.expressionAst);
                  return (
                    <Card key={calc.id} variant="outlined" sx={{ p: 2 }}>
                      <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 12, sm: 3 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="Formula Name"
                            value={calc.formulaName}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                calculations: draft.calculations.map((c, i) =>
                                  i === idx ? { ...c, formulaName: e.target.value } : c
                                ),
                              })
                            }
                          />
                        </Grid>
                        <Grid size={{ xs: 6, sm: 2 }}>
                          <TextField
                            select
                            fullWidth
                            size="small"
                            label="Type"
                            value={calc.formulaType}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                calculations: draft.calculations.map((c, i) =>
                                  i === idx ? { ...c, formulaType: e.target.value as FormulaType } : c
                                ),
                              })
                            }
                          >
                            <MenuItem value="ARITHMETIC">Arithmetic</MenuItem>
                            <MenuItem value="SUM_REPEATER">Sum Repeater</MenuItem>
                            <MenuItem value="GST_ENGINE">GST Engine</MenuItem>
                            <MenuItem value="CONDITIONAL">Conditional</MenuItem>
                          </TextField>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 2 }}>
                          <TextField
                            select
                            fullWidth
                            size="small"
                            label="Rounding"
                            value={calc.roundingMode}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                calculations: draft.calculations.map((c, i) =>
                                  i === idx ? { ...c, roundingMode: e.target.value as RoundingMode } : c
                                ),
                              })
                            }
                          >
                            <MenuItem value="HALF_UP">Half Up</MenuItem>
                            <MenuItem value="CEIL">Ceil</MenuItem>
                            <MenuItem value="FLOOR">Floor</MenuItem>
                            <MenuItem value="NONE">None</MenuItem>
                          </TextField>
                        </Grid>
                        <Grid size={{ xs: 10, sm: 4 }}>
                          <TextField
                            fullWidth
                            size="small"
                            label="Safe Expression"
                            value={calc.expressionAst}
                            error={!syntaxCheck.valid}
                            helperText={syntaxCheck.valid ? `Output: ${calc.outputFieldKey}` : syntaxCheck.error}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                calculations: draft.calculations.map((c, i) =>
                                  i === idx ? { ...c, expressionAst: e.target.value } : c
                                ),
                              })
                            }
                          />
                        </Grid>
                        <Grid size={{ xs: 2, sm: 1 }}>
                          <IconButton
                            color="error"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                calculations: draft.calculations.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Delete formula"
                          >
                            <DeleteOutlineIcon />
                          </IconButton>
                        </Grid>
                      </Grid>
                    </Card>
                  );
                })}
              </Stack>
            </Box>
          )}

          {/* TAB 4: LIVE PREVIEW */}
          {tab === 4 && company && (
            <Box>
              <Stack direction="row" spacing={1} mb={2}>
                <Button
                  variant={previewTab === 'FORM' ? 'contained' : 'outlined'}
                  onClick={() => setPreviewTab('FORM')}
                >
                  Interactive Form Preview
                </Button>
                <Button
                  variant={previewTab === 'PDF' ? 'contained' : 'outlined'}
                  onClick={() => setPreviewTab('PDF')}
                >
                  PDF Layout Preview
                </Button>
              </Stack>
              {previewTab === 'FORM' ? (
                <DynamicFormRenderer
                  template={draft}
                  company={company}
                  customers={customers}
                  products={products}
                  previewOnly
                  onSaveDraft={async () => {
                    throw new Error('Preview only');
                  }}
                  onFinalize={async () => {}}
                />
              ) : (
                <Box sx={{ bgcolor: '#F1F5F9', p: 2, borderRadius: 2 }}>
                  <InvoiceDocumentPreview
                    template={draft}
                    company={company}
                    customer={customers[0]}
                    invoiceNumber="INV/2026-27/PREVIEW"
                    invoiceDate={new Date().toISOString().slice(0, 10)}
                    dueDate={new Date().toISOString().slice(0, 10)}
                    placeOfSupplyCode="29"
                    currencyCode={draft.defaultCurrency}
                    isReverseCharge={false}
                    dynamicFieldValues={{}}
                    items={samplePreviewCalc.items}
                    breakdown={samplePreviewCalc.breakdown}
                    zoom={0.85}
                  />
                </Box>
              )}
            </Box>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
};
