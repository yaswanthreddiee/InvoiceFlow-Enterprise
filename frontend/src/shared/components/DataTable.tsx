import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  Checkbox,
  InputAdornment,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LoadingSkeleton } from './LoadingSkeleton';

export interface DataTableColumn<T> {
  id: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  minWidth?: number;
}

interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  toolbarExtra?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onRowClick?: (row: T) => void;
  initialRowsPerPage?: number;
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (nextSelectedIds: string[]) => void;
  isRowSelectable?: (row: T) => boolean;
  itemLabelPlural?: string;
}

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  loading = false,
  error = null,
  onRetry,
  searchPlaceholder = 'Search...',
  searchFilter,
  toolbarExtra,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  emptyActionLabel,
  onEmptyAction,
  onRowClick,
  initialRowsPerPage = 10,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  isRowSelectable,
  itemLabelPlural = 'records',
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(initialRowsPerPage);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !searchFilter) return rows;
    return rows.filter((r) => searchFilter(r, q));
  }, [rows, search, searchFilter]);

  const sorted = useMemo(() => {
    if (!sortCol) return filtered;
    const col = columns.find((c) => c.id === sortCol);
    if (!col?.sortValue) return filtered;
    const getter = col.sortValue;
    return [...filtered].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, sortCol, sortDir, columns]);

  const paged = useMemo(
    () => sorted.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [sorted, page, rowsPerPage]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const canSelectRow = (row: T) => (isRowSelectable ? isRowSelectable(row) : true);
  const pageSelectableIds = useMemo(
    () => paged.filter((r) => (isRowSelectable ? isRowSelectable(r) : true)).map((r) => getRowId(r)),
    [paged, isRowSelectable, getRowId]
  );
  const allSelectableIds = useMemo(
    () => sorted.filter((r) => (isRowSelectable ? isRowSelectable(r) : true)).map((r) => getRowId(r)),
    [sorted, isRowSelectable, getRowId]
  );
  const allPageSelected =
    pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedSet.has(id));
  const somePageSelected =
    pageSelectableIds.some((id) => selectedSet.has(id)) && !allPageSelected;
  const allMatchingSelected =
    allSelectableIds.length > 0 && allSelectableIds.every((id) => selectedSet.has(id));

  const handleToggleAllPage = () => {
    if (!onSelectionChange) return;
    if (allPageSelected) {
      const pageSet = new Set(pageSelectableIds);
      onSelectionChange(selectedIds.filter((id) => !pageSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const id of pageSelectableIds) next.add(id);
      onSelectionChange(Array.from(next));
    }
  };

  const handleToggleRow = (id: string) => {
    if (!onSelectionChange) return;
    if (selectedSet.has(id)) {
      onSelectionChange(selectedIds.filter((x) => x !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const handleSort = (colId: string) => {
    if (sortCol === colId) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colId);
      setSortDir('asc');
    }
  };

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;

  return (
    <Card>
      {(searchFilter || toolbarExtra) && (
        <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            alignItems={{ sm: 'center' }}
            justifyContent="space-between"
          >
            {searchFilter ? (
              <TextField
                size="small"
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                sx={{ minWidth: { sm: 280 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                }}
              />
            ) : (
              <Box />
            )}
            {toolbarExtra && <Box>{toolbarExtra}</Box>}
          </Stack>
        </Box>
      )}

      {sorted.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
        />
      ) : (
        <>
          {selectable && sorted.length > paged.length && (allPageSelected || somePageSelected || allMatchingSelected) && (
            <Box
              sx={{
                px: 2,
                py: 1,
                bgcolor: 'action.hover',
                borderBottom: 1,
                borderColor: 'divider',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 1.5,
              }}
            >
              {allMatchingSelected ? (
                <>
                  <Typography variant="caption" color="text.secondary" fontWeight={600}>
                    All {allSelectableIds.length} matching {itemLabelPlural} across all pages are selected.
                  </Typography>
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => onSelectionChange?.([])}
                    sx={{ py: 0, textTransform: 'none' }}
                  >
                    Clear selection
                  </Button>
                </>
              ) : allPageSelected ? (
                <>
                  <Typography variant="caption" color="text.secondary" fontWeight={600}>
                    All {pageSelectableIds.length} {itemLabelPlural} on this page are selected (current page only).
                  </Typography>
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => onSelectionChange?.(allSelectableIds)}
                    sx={{ py: 0, textTransform: 'none' }}
                  >
                    Select all {allSelectableIds.length} matching {itemLabelPlural} across all pages
                  </Button>
                </>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  Select All applies to the current page ({paged.length} of {sorted.length} {itemLabelPlural}).
                </Typography>
              )}
            </Box>
          )}
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {selectable && (
                    <TableCell padding="checkbox" sx={{ width: 44, py: 1.5 }}>
                      <Tooltip
                        title={
                          sorted.length > paged.length
                            ? 'Select all on current page'
                            : 'Select all'
                        }
                      >
                        <Checkbox
                          size="small"
                          indeterminate={somePageSelected}
                          checked={allPageSelected}
                          disabled={pageSelectableIds.length === 0}
                          onChange={handleToggleAllPage}
                          inputProps={{ 'aria-label': `Select all ${itemLabelPlural} on current page` }}
                        />
                      </Tooltip>
                    </TableCell>
                  )}
                  {columns.map((col) => (
                    <TableCell
                      key={col.id}
                      align={col.align ?? 'left'}
                      sx={{ minWidth: col.minWidth, py: 1.5 }}
                    >
                      {col.sortValue ? (
                        <TableSortLabel
                          active={sortCol === col.id}
                          direction={sortCol === col.id ? sortDir : 'asc'}
                          onClick={() => handleSort(col.id)}
                        >
                          {col.label}
                        </TableSortLabel>
                      ) : (
                        col.label
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {paged.map((row) => {
                  const rowId = getRowId(row);
                  const rowChecked = selectedSet.has(rowId);
                  const rowEnabled = canSelectRow(row);
                  return (
                    <TableRow
                      key={rowId}
                      hover
                      selected={selectable && rowChecked}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      sx={{ cursor: onRowClick ? 'pointer' : 'default' }}
                    >
                      {selectable && (
                        <TableCell
                          padding="checkbox"
                          onClick={(e) => e.stopPropagation()}
                          sx={{ py: 1.35 }}
                        >
                          <Checkbox
                            size="small"
                            checked={rowChecked}
                            disabled={!rowEnabled}
                            onChange={() => handleToggleRow(rowId)}
                            inputProps={{ 'aria-label': `Select row ${rowId}` }}
                          />
                        </TableCell>
                      )}
                      {columns.map((col) => (
                        <TableCell
                          key={col.id}
                          align={col.align ?? 'left'}
                          sx={{ py: 1.35, fontVariantNumeric: 'tabular-nums' }}
                        >
                          {col.render(row)}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={sorted.length}
            page={page}
            onPageChange={(_, newPage) => setPage(newPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </>
      )}
    </Card>
  );
}
