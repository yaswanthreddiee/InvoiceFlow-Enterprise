import React, { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  FormControlLabel,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GST_RATES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { productService } from '@/services/productService';
import { DataTable, type DataTableColumn } from '@/shared/components/DataTable';
import { StatusBadge } from '@/shared/components/StatusBadge';
import type { Product, TaxTreatment } from '@/types';
import { formatCurrency } from '@/utils/formatters';

export const ProductsPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const canWrite = hasPermission('products:write');
  const canReadCost = hasPermission('products:read_cost');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [detailTarget, setDetailTarget] = useState<Product | null>(null);

  const [formState, setFormState] = useState({
    sku: '',
    name: '',
    description: '',
    hsnSac: '',
    category: 'Software Licenses',
    unit: 'NOS',
    sellingPrice: 0,
    costPrice: 0,
    gstRate: 18,
    taxPreference: 'TAXABLE' as TaxTreatment,
    defaultDiscountPercent: 0,
    isActive: true,
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['products', user?.id],
    queryFn: () => productService.listProducts(user!),
    enabled: Boolean(user),
  });

  const openAdd = () => {
    setEditing(null);
    setFormState({
      sku: `SKU-${products.length + 101}`,
      name: '',
      description: '',
      hsnSac: '',
      category: 'Software Licenses',
      unit: 'NOS',
      sellingPrice: 0,
      costPrice: 0,
      gstRate: 18,
      taxPreference: 'TAXABLE',
      defaultDiscountPercent: 0,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setFormState({
      sku: p.sku,
      name: p.name,
      description: p.description,
      hsnSac: p.hsnSac,
      category: p.category,
      unit: p.unit,
      sellingPrice: p.sellingPrice,
      costPrice: p.costPrice ?? 0,
      gstRate: p.gstRate,
      taxPreference: p.taxPreference,
      defaultDiscountPercent: p.defaultDiscountPercent,
      isActive: p.isActive,
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await productService.saveProduct({ id: editing?.id, ...formState }, user);
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      setDialogOpen(false);
      showToast(editing ? 'Product updated' : 'Product added', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to save product', 'error');
    }
  };

  const columns: DataTableColumn<Product>[] = [
    { id: 'sku', label: 'SKU', sortValue: (r) => r.sku, render: (r) => r.sku },
    {
      id: 'name',
      label: 'Product / Service',
      sortValue: (r) => r.name,
      render: (r) => (
        <Box>
          <Typography variant="body2" fontWeight={600}>{r.name}</Typography>
          <Typography variant="caption" color="text.secondary">{r.category}</Typography>
        </Box>
      ),
    },
    { id: 'hsn', label: 'HSN/SAC', render: (r) => r.hsnSac },
    { id: 'unit', label: 'Unit', render: (r) => r.unit },
    { id: 'price', label: 'Selling Price', align: 'right', sortValue: (r) => r.sellingPrice, render: (r) => formatCurrency(r.sellingPrice) },
    ...(canReadCost
      ? [
          {
            id: 'cost',
            label: 'Cost Price (Restricted)',
            align: 'right' as const,
            render: (r: Product) => (r.costPrice !== undefined ? formatCurrency(r.costPrice) : '—'),
          },
        ]
      : []),
    { id: 'gst', label: 'GST %', align: 'right', render: (r) => `${r.gstRate}% (${r.taxPreference})` },
    { id: 'status', label: 'Status', render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
          <IconButton size="small" onClick={() => setDetailTarget(r)} aria-label="View product details">
            <VisibilityOutlinedIcon fontSize="small" />
          </IconButton>
          {canWrite && (
            <IconButton size="small" onClick={() => openEdit(r)} aria-label="Edit product">
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
      ),
    },
  ];

  return (
    <PageContainer
      title="Products & Services"
      subtitle="Manage catalog items, HSN/SAC codes, GST rates, and units. Cost prices are restricted by role."
      breadcrumbs={[{ label: 'Products & Services' }]}
      actions={
        canWrite && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>
            Add Product / Service
          </Button>
        )
      }
    >
      <DataTable
        rows={products}
        columns={columns}
        getRowId={(r) => r.id}
        loading={isLoading}
        searchPlaceholder="Search SKU, product name, HSN/SAC..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q) || r.hsnSac.includes(q)
        }
        onRowClick={(r) => setDetailTarget(r)}
      />

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing ? 'Edit Product / Service' : 'Add Product / Service'}</DialogTitle>
        <DialogContent>
          <Box component="form" id="product-form" onSubmit={handleSave}>
          <Grid container spacing={2} pt={1}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField fullWidth size="small" required label="SKU" value={formState.sku} onChange={(e) => setFormState({ ...formState, sku: e.target.value.toUpperCase() })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField fullWidth size="small" required label="Product / Service Name" value={formState.name} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField fullWidth size="small" multiline rows={2} label="Description" value={formState.description} onChange={(e) => setFormState({ ...formState, description: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField fullWidth size="small" required label="HSN / SAC" value={formState.hsnSac} onChange={(e) => setFormState({ ...formState, hsnSac: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField fullWidth size="small" label="Category" value={formState.category} onChange={(e) => setFormState({ ...formState, category: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField fullWidth size="small" required label="Unit (NOS, HRS, LIC)" value={formState.unit} onChange={(e) => setFormState({ ...formState, unit: e.target.value.toUpperCase() })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField fullWidth size="small" required type="number" label="Selling Price (₹)" value={formState.sellingPrice} onChange={(e) => setFormState({ ...formState, sellingPrice: Number(e.target.value) || 0 })} />
            </Grid>
            {canReadCost && (
              <Grid size={{ xs: 6, sm: 4 }}>
                <TextField fullWidth size="small" type="number" label="Restricted Cost Price (₹)" value={formState.costPrice} onChange={(e) => setFormState({ ...formState, costPrice: Number(e.target.value) || 0 })} />
              </Grid>
            )}
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select fullWidth size="small" label="GST Rate (%)" value={formState.gstRate} onChange={(e) => setFormState({ ...formState, gstRate: Number(e.target.value) })}>
                {GST_RATES.map((r) => (
                  <MenuItem key={r} value={r}>{r}%</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField select fullWidth size="small" label="Tax Treatment" value={formState.taxPreference} onChange={(e) => setFormState({ ...formState, taxPreference: e.target.value as TaxTreatment })}>
                <MenuItem value="TAXABLE">Taxable</MenuItem>
                <MenuItem value="EXEMPT">Exempt</MenuItem>
                <MenuItem value="NIL_RATED">Nil Rated</MenuItem>
                <MenuItem value="NON_GST">Non-GST</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <FormControlLabel
                control={<Switch checked={formState.isActive} onChange={(e) => setFormState({ ...formState, isActive: e.target.checked })} />}
                label="Active in Catalog"
              />
            </Grid>
          </Grid>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button type="submit" form="product-form" variant="contained">Save Product</Button>
        </DialogActions>
      </Dialog>

      <Drawer anchor="right" open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)}>
        <Box sx={{ width: { xs: 320, sm: 400 }, p: 3 }}>
          <Typography variant="h6">{detailTarget?.name}</Typography>
          <Typography variant="caption" color="text.secondary">{detailTarget?.sku} • HSN/SAC {detailTarget?.hsnSac}</Typography>
          <Stack spacing={1.5} mt={2}>
            <Typography variant="body2">{detailTarget?.description}</Typography>
            <Typography variant="body2"><strong>Selling Price:</strong> {formatCurrency(detailTarget?.sellingPrice ?? 0)} / {detailTarget?.unit}</Typography>
            {canReadCost && detailTarget?.costPrice !== undefined && (
              <Typography variant="body2"><strong>Cost Price (Restricted):</strong> {formatCurrency(detailTarget.costPrice)}</Typography>
            )}
            <Typography variant="body2"><strong>Tax:</strong> {detailTarget?.gstRate}% ({detailTarget?.taxPreference})</Typography>
          </Stack>
        </Box>
      </Drawer>
    </PageContainer>
  );
};
