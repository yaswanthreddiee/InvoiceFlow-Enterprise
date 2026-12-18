import React, { useEffect, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid2 as Grid,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CURRENCIES, INDIAN_STATES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useAppTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { companyService } from '@/services/companyService';
import { LoadingSkeleton } from '@/shared/components/LoadingSkeleton';
import type { CompanyProfile, RoundingMode } from '@/types';

export const CompanySettingsPage: React.FC = () => {
  const { user } = useAuth();
  const { setAccentColor } = useAppTheme();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(0);
  const [form, setForm] = useState<CompanyProfile | null>(null);

  const { data: company, isLoading } = useQuery({
    queryKey: ['company'],
    queryFn: companyService.getCompanyProfile,
  });

  useEffect(() => {
    if (company && !form) setForm(JSON.parse(JSON.stringify(company)));
  }, [company, form]);

  if (isLoading || !form) {
    return (
      <PageContainer title="Company Profile & Settings">
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Logo image must be under 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm({ ...form, logoDataUrl: String(reader.result) });
    };
    reader.readAsDataURL(file);
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Signature image must be under 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm({ ...form, signatureDataUrl: String(reader.result) });
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    if (form.gstin.trim() && !gstinRegex.test(form.gstin.trim())) {
      showToast('Invalid 15-character company GSTIN', 'error');
      return;
    }
    if (form.pan.trim() && !panRegex.test(form.pan.trim())) {
      showToast('Invalid 10-character company PAN', 'error');
      return;
    }
    const saved = await companyService.updateCompanyProfile(form, user);
    setAccentColor(saved.invoiceDefaults.accentColor);
    await queryClient.invalidateQueries({ queryKey: ['company'] });
    showToast('Company profile and settings saved', 'success');
  };

  return (
    <PageContainer
      title="Company Profile & Application Settings"
      subtitle="Central single-company details, GSTIN, bank/UPI particulars, invoice numbering, and financial year rules."
      breadcrumbs={[{ label: 'Administration' }, { label: 'Company & Settings' }]}
      actions={
        <Stack direction="row" spacing={1}>
          <Button onClick={() => company && setForm(JSON.parse(JSON.stringify(company)))}>
            Reset Changes
          </Button>
          <Button type="submit" form="company-settings-form" variant="contained" startIcon={<SaveOutlinedIcon />}>
            Save Settings
          </Button>
        </Stack>
      }
    >
      <Card component="form" id="company-settings-form" onSubmit={handleSave}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
          <Tab label="Company & Logo" />
          <Tab label="Address, GSTIN & Bank" />
          <Tab label="Invoice Numbering & FY" />
          <Tab label="Regional & App Defaults" />
        </Tabs>

        <CardContent>
          {tab === 0 && (
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 4 }}>
                <Stack spacing={2} alignItems="center" p={2} border={1} borderColor="divider" borderRadius={2}>
                  <Avatar
                    src={form.logoDataUrl}
                    variant="rounded"
                    sx={{ width: 96, height: 96, bgcolor: 'primary.main', fontSize: '2rem' }}
                  >
                    {form.companyName.slice(0, 2).toUpperCase()}
                  </Avatar>
                  <Stack direction="row" spacing={1} flexWrap="wrap" justifyContent="center">
                    <Button variant="outlined" size="small" component="label" startIcon={<UploadFileIcon />}>
                      Upload Logo
                      <input hidden type="file" accept="image/*" onChange={handleLogoUpload} />
                    </Button>
                    {form.logoDataUrl && (
                      <Button size="small" color="inherit" onClick={() => setForm({ ...form, logoDataUrl: '' })}>
                        Use Fallback Icon
                      </Button>
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" textAlign="center">
                    Auto-populates on all invoice templates (falls back to company building icon when cleared).
                  </Typography>
                  <Box sx={{ width: '100%', pt: 1, borderTop: 1, borderColor: 'divider', textAlign: 'center' }}>
                    <Typography variant="caption" fontWeight={600} display="block" mb={1}>
                      Digital Seal / Signature Image
                    </Typography>
                    {form.signatureDataUrl && (
                      <Box component="img" src={form.signatureDataUrl} alt="Digital Signature" sx={{ maxHeight: 44, mb: 1, display: 'block', mx: 'auto' }} />
                    )}
                    <Stack direction="row" spacing={1} justifyContent="center">
                      <Button variant="outlined" size="small" component="label" startIcon={<UploadFileIcon />}>
                        Upload Signature
                        <input hidden type="file" accept="image/*" onChange={handleSignatureUpload} />
                      </Button>
                      {form.signatureDataUrl && (
                        <Button size="small" color="inherit" onClick={() => setForm({ ...form, signatureDataUrl: '' })}>
                          Clear
                        </Button>
                      )}
                    </Stack>
                  </Box>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, md: 8 }}>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" required label="Display Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" required label="Registered Legal Name" value={form.registeredName} onChange={(e) => setForm({ ...form, registeredName: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" label="Contact Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" type="email" label="Billing Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" label="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth size="small" label="Authorized Signatory Name" value={form.signatoryName} onChange={(e) => setForm({ ...form, signatoryName: e.target.value })} />
                  </Grid>
                </Grid>
              </Grid>
            </Grid>
          )}

          {tab === 1 && (
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="GSTIN (15-Char)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="PAN" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" required multiline rows={2} label="Registered Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Registered State"
                  value={form.stateCode}
                  onChange={(e) => {
                    const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                    setForm({ ...form, stateCode: e.target.value, stateName: st?.name || form.stateName });
                  }}
                >
                  {INDIAN_STATES.map((s) => (
                    <MenuItem key={s.code} value={s.code}>{s.code} — {s.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" required label="PIN Code" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="Bank Name" value={form.bankDetails.bankName} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, bankName: e.target.value } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="Beneficiary / Account Holder Name" value={form.bankDetails.accountName} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, accountName: e.target.value } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="IFSC Code" value={form.bankDetails.ifsc} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, ifsc: e.target.value.toUpperCase() } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="Bank Branch" value={form.bankDetails.branch} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, branch: e.target.value } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="Masked Account Number" value={form.bankDetails.accountNumberMasked} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, accountNumberMasked: e.target.value } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="UPI ID (for Invoice Payment QR)" value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="Default SAC Code (Optional, e.g. 998552)" value={form.invoiceDefaults.defaultSacCode || ''} onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, defaultSacCode: e.target.value } })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="SAC Category Label (Optional, e.g. (Tour Operator))" value={form.invoiceDefaults.sacCategoryLabel || ''} onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, sacCategoryLabel: e.target.value } })} />
              </Grid>
            </Grid>
          )}

          {tab === 2 && (
            <Stack spacing={3}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
                  Global Default Invoice Numbering
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <TextField fullWidth size="small" label="Prefix" value={form.numberingConfig.prefix} onChange={(e) => setForm({ ...form, numberingConfig: { ...form.numberingConfig, prefix: e.target.value } })} />
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <TextField fullWidth size="small" label="Suffix" value={form.numberingConfig.suffix} onChange={(e) => setForm({ ...form, numberingConfig: { ...form.numberingConfig, suffix: e.target.value } })} />
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <TextField fullWidth size="small" type="number" label="Digit Count" value={form.numberingConfig.digitCount} onChange={(e) => setForm({ ...form, numberingConfig: { ...form.numberingConfig, digitCount: Number(e.target.value) || 4 } })} />
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <TextField fullWidth size="small" type="number" label="Next Number" value={form.numberingConfig.nextNumber} onChange={(e) => setForm({ ...form, numberingConfig: { ...form.numberingConfig, nextNumber: Number(e.target.value) || 1 } })} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Reset Rule"
                      value={form.numberingConfig.resetRule}
                      onChange={(e) => setForm({ ...form, numberingConfig: { ...form.numberingConfig, resetRule: e.target.value as CompanyProfile['numberingConfig']['resetRule'] } })}
                    >
                      <MenuItem value="FINANCIAL_YEAR">Financial Year (Apr–Mar)</MenuItem>
                      <MenuItem value="CALENDAR_YEAR">Calendar Year (Jan–Dec)</MenuItem>
                      <MenuItem value="MONTHLY">Monthly</MenuItem>
                      <MenuItem value="NEVER">Never Reset</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1.5 }}>
                      <Typography variant="caption" color="text.secondary">Sample Next Number</Typography>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {form.numberingConfig.prefix}2026-27/{String(form.numberingConfig.nextNumber).padStart(form.numberingConfig.digitCount, '0')}{form.numberingConfig.suffix}
                      </Typography>
                    </Box>
                  </Grid>
                </Grid>
              </Box>

              <Divider />

              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={0.5}>
                  Tour Operator GST Tax Invoice Numbering (TOUR_OPERATOR_GST_V1)
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                  Uses fixed base prefix <strong>INV-VIS-876</strong> concatenated with a mandatory 3-character Custom Invoice Code (A–Z, 0–9) entered when finalizing the invoice. Saved drafts do not consume invoice numbers.
                </Typography>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Fixed Base Prefix"
                      value="INV-VIS-876"
                      InputProps={{ readOnly: true }}
                      helperText="Locked constant prefix (cannot be edited)"
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Custom Invoice Code Format"
                      value="3 Characters (A–Z, 0–9)"
                      InputProps={{ readOnly: true }}
                      helperText="Entered per invoice in Custom Invoice Code (3 Characters)"
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Box sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1.5 }}>
                      <Typography variant="caption" color="text.secondary">
                        Sample Generated Numbers
                      </Typography>
                      <Typography variant="subtitle2" fontWeight={700}>
                        INV-VIS-876ABC • INV-VIS-876001 • INV-VIS-876X7P
                      </Typography>
                    </Box>
                  </Grid>
                </Grid>
              </Box>
            </Stack>
          )}

          {tab === 3 && (
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Default Currency"
                  value={form.invoiceDefaults.defaultCurrency}
                  onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, defaultCurrency: e.target.value } })}
                >
                  {CURRENCIES.map((c) => <MenuItem key={c.code} value={c.code}>{c.label}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Rounding Mode"
                  value={form.invoiceDefaults.roundingMode}
                  onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, roundingMode: e.target.value as RoundingMode } })}
                >
                  <MenuItem value="HALF_UP">Nearest Rupee (Half Up)</MenuItem>
                  <MenuItem value="CEIL">Round Up (Ceil)</MenuItem>
                  <MenuItem value="FLOOR">Round Down (Floor)</MenuItem>
                  <MenuItem value="NONE">Exact Paise (No Rounding)</MenuItem>
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="color"
                  label="Primary Brand Accent"
                  value={form.invoiceDefaults.accentColor}
                  onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, accentColor: e.target.value } })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  size="small"
                  multiline
                  rows={2}
                  label="Default Payment Terms"
                  value={form.invoiceDefaults.defaultPaymentTerms}
                  onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, defaultPaymentTerms: e.target.value } })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Default PDF Footer"
                  value={form.invoiceDefaults.defaultFooter}
                  onChange={(e) => setForm({ ...form, invoiceDefaults: { ...form.invoiceDefaults, defaultFooter: e.target.value } })}
                />
              </Grid>
            </Grid>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
};
