import React, { useEffect, useMemo, useState } from 'react';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import DesignServicesOutlinedIcon from '@mui/icons-material/DesignServicesOutlined';
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import NoteAltOutlinedIcon from '@mui/icons-material/NoteAltOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { env } from '@/config/env';
import { useAuth } from '@/contexts/AuthContext';
import { useAppTheme } from '@/contexts/ThemeContext';
import { customerService } from '@/services/customerService';
import { invoiceService } from '@/services/invoiceService';
import { notificationService } from '@/services/reportService';
import { templateService } from '@/services/templateService';
import type { PermissionCode } from '@/types';
import { formatDateTime } from '@/utils/formatters';

const DRAWER_WIDTH = 260;

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  permissions: PermissionCode[];
  section: 'CORE' | 'OPERATIONS' | 'ADMIN';
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/dashboard', icon: <DashboardOutlinedIcon />, permissions: [], section: 'CORE' },
  { label: 'Create Invoice', to: '/invoices/new', icon: <AddIcon />, permissions: ['invoices:write_draft'], section: 'CORE' },
  { label: 'Invoices', to: '/invoices', icon: <ReceiptLongOutlinedIcon />, permissions: ['invoices:read_all', 'invoices:read_own'], section: 'CORE' },
  { label: 'Template Gallery', to: '/templates', icon: <DesignServicesOutlinedIcon />, permissions: ['templates:read_published', 'templates:write'], section: 'CORE' },
  { label: 'Credit & Debit Notes', to: '/invoices/notes', icon: <NoteAltOutlinedIcon />, permissions: ['notes:read'], section: 'OPERATIONS' },
  { label: 'Customers', to: '/customers', icon: <PeopleOutlineIcon />, permissions: ['customers:read'], section: 'OPERATIONS' },
  { label: 'Products & Services', to: '/products', icon: <Inventory2OutlinedIcon />, permissions: ['products:read'], section: 'OPERATIONS' },
  { label: 'Payments', to: '/payments', icon: <PaymentsOutlinedIcon />, permissions: ['payments:read'], section: 'OPERATIONS' },
  { label: 'Reports & Analytics', to: '/reports', icon: <BarChartOutlinedIcon />, permissions: ['reports:financial'], section: 'OPERATIONS' },
  { label: 'Employees', to: '/admin/employees', icon: <ManageAccountsOutlinedIcon />, permissions: ['employees:read'], section: 'ADMIN' },
  { label: 'Roles & Permissions', to: '/admin/roles', icon: <SecurityOutlinedIcon />, permissions: ['roles:manage'], section: 'ADMIN' },
  { label: 'Company & Settings', to: '/admin/company', icon: <BusinessOutlinedIcon />, permissions: ['company:manage', 'settings:manage'], section: 'ADMIN' },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: <HistoryOutlinedIcon />, permissions: ['audit:read'], section: 'ADMIN' },
];

export const AppShell: React.FC = () => {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuAnchor, setUserMenuAnchor] = useState<HTMLElement | null>(null);
  const [notifAnchor, setNotifAnchor] = useState<HTMLElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { user, logout, hasAnyPermission, hasPermission } = useAuth();
  const { mode, toggleMode } = useAppTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: notificationService.listNotifications,
    enabled: Boolean(user),
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => hasAnyPermission(item.permissions)),
    [hasAnyPermission]
  );

  // Ctrl+K Global Search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { data: quickInvoices = [] } = useQuery({
    queryKey: ['quick-search', 'invoices', user?.id],
    queryFn: () => invoiceService.listInvoices(user!),
    enabled: Boolean(user && searchOpen && hasAnyPermission(['invoices:read_all', 'invoices:read_own'])),
  });

  const { data: quickCustomers = [] } = useQuery({
    queryKey: ['quick-search', 'customers'],
    queryFn: customerService.listCustomers,
    enabled: Boolean(user && searchOpen && hasPermission('customers:read')),
  });

  const { data: quickTemplates = [] } = useQuery({
    queryKey: ['quick-search', 'templates'],
    queryFn: () => templateService.listTemplates(hasPermission('templates:write')),
    enabled: Boolean(user && searchOpen && hasAnyPermission(['templates:read_published', 'templates:write'])),
  });

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ kind: string; label: string; sub: string; to: string }> = [];

    quickInvoices
      .filter(
        (i) =>
          (i.invoiceNumber || 'draft').toLowerCase().includes(q) ||
          i.customerName.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((i) =>
        results.push({
          kind: 'Invoice',
          label: i.invoiceNumber || `Draft (${i.id.slice(-4)})`,
          sub: `${i.customerName} • ₹${i.breakdown.grandTotal}`,
          to: `/invoices/${i.id}/preview`,
        })
      );

    quickCustomers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.gstin || '').toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((c) =>
        results.push({ kind: 'Customer', label: c.name, sub: c.gstin || c.email, to: '/customers' })
      );

    quickTemplates
      .filter((t) => t.name.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((t) =>
        results.push({ kind: 'Template', label: t.name, sub: t.status, to: '/templates' })
      );

    return results;
  }, [searchQuery, quickInvoices, quickCustomers, quickTemplates]);

  const handleMarkRead = async (id: string, linkTo?: string) => {
    await notificationService.markAsRead(id);
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    setNotifAnchor(null);
    if (linkTo) navigate(linkTo);
  };

  const renderSection = (section: NavItem['section'], title: string) => {
    const items = visibleNav.filter((i) => i.section === section);
    if (items.length === 0) return null;
    return (
      <Box key={section} sx={{ mb: 1.5 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ px: 2, py: 0.75, display: 'block', fontWeight: 700, letterSpacing: '0.06em' }}
        >
          {title}
        </Typography>
        <List disablePadding>
          {items.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== '/dashboard' && item.to !== '/invoices/new' && location.pathname.startsWith(`${item.to}/`) && !location.pathname.startsWith('/invoices/new') && !location.pathname.startsWith('/invoices/notes'));
            return (
              <ListItemButton
                key={item.to}
                selected={active}
                onClick={() => {
                  navigate(item.to);
                  if (!isDesktop) setMobileOpen(false);
                }}
                sx={{
                  mx: 1,
                  mb: 0.25,
                  borderRadius: 2,
                  '&.Mui-selected': {
                    bgcolor: 'primary.main',
                    color: '#fff',
                    '& .MuiListItemIcon-root': { color: '#fff' },
                    '&:hover': { bgcolor: 'primary.dark' },
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 38 }}>{item.icon}</ListItemIcon>
                <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: 500 }} />
              </ListItemButton>
            );
          })}
        </List>
      </Box>
    );
  };

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ px: 2.25, py: 2, minHeight: 64 }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: 2,
            bgcolor: 'primary.main',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ReceiptLongOutlinedIcon fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap fontWeight={700}>
            {env.appName}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap display="block">
            Single-Company Suite
          </Typography>
        </Box>
      </Stack>
      <Divider />
      <Box sx={{ flex: 1, overflowY: 'auto', py: 1.5 }}>
        {renderSection('CORE', 'WORKSPACE')}
        {renderSection('OPERATIONS', 'OPERATIONS')}
        {renderSection('ADMIN', 'ADMINISTRATION')}
      </Box>
      <Divider />
      <Box sx={{ p: 2 }}>
        <Chip
          size="small"
          label={user?.roleName || ''}
          color="primary"
          variant="outlined"
          sx={{ width: '100%', fontWeight: 600 }}
        />
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          width: { lg: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { lg: `${DRAWER_WIDTH}px` },
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          '@media print': { display: 'none' },
        }}
      >
        <Toolbar sx={{ gap: 1.5 }}>
          {!isDesktop && (
            <IconButton edge="start" onClick={() => setMobileOpen(true)} aria-label="Open navigation menu">
              <MenuIcon />
            </IconButton>
          )}

          <Box
            onClick={() => setSearchOpen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && setSearchOpen(true)}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              px: 1.5,
              py: 0.75,
              borderRadius: 2,
              border: 1,
              borderColor: 'divider',
              cursor: 'pointer',
              minWidth: { xs: 140, sm: 260 },
              color: 'text.secondary',
              '&:hover': { borderColor: 'primary.main' },
            }}
          >
            <SearchIcon fontSize="small" />
            <Typography variant="body2" sx={{ flex: 1 }} noWrap>
              Quick search...
            </Typography>
            <Chip label="Ctrl+K" size="small" sx={{ height: 20, fontSize: '0.7rem', display: { xs: 'none', sm: 'inline-flex' } }} />
          </Box>

          <Box sx={{ flex: 1 }} />

          {env.useMockApi && (
            <Chip
              size="small"
              color="warning"
              variant="outlined"
              label="Mock API Mode"
              sx={{ display: { xs: 'none', md: 'inline-flex' } }}
            />
          )}

          <Tooltip title={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
            <IconButton onClick={toggleMode} aria-label="Toggle color theme">
              {mode === 'light' ? <DarkModeOutlinedIcon /> : <LightModeOutlinedIcon />}
            </IconButton>
          </Tooltip>

          <Tooltip title="Notifications">
            <IconButton onClick={(e) => setNotifAnchor(e.currentTarget)} aria-label="Notifications">
              <Badge badgeContent={unreadCount} color="error">
                <NotificationsOutlinedIcon />
              </Badge>
            </IconButton>
          </Tooltip>

          <IconButton
            onClick={(e) => setUserMenuAnchor(e.currentTarget)}
            size="small"
            aria-label="User account menu"
          >
            <Avatar sx={{ width: 34, height: 34, bgcolor: 'primary.main', fontSize: '0.875rem' }}>
              {user?.name?.charAt(0).toUpperCase()}
            </Avatar>
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* Sidebar */}
      <Box
        component="nav"
        sx={{
          width: { lg: DRAWER_WIDTH },
          flexShrink: { lg: 0 },
          '@media print': { display: 'none' },
        }}
      >
        {isDesktop ? (
          <Drawer
            variant="permanent"
            open
            sx={{
              '& .MuiDrawer-paper': {
                width: DRAWER_WIDTH,
                boxSizing: 'border-box',
                borderRight: 1,
                borderColor: 'divider',
              },
            }}
          >
            {drawerContent}
          </Drawer>
        ) : (
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{ '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' } }}
          >
            {drawerContent}
          </Drawer>
        )}
      </Box>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: { xs: 2, sm: 3 },
          width: { lg: `calc(100% - ${DRAWER_WIDTH}px)` },
          mt: '64px',
          '@media print': { mt: 0, p: 0, width: '100%' },
        }}
      >
        <Outlet />
      </Box>

      {/* Notifications Popover */}
      <Popover
        open={Boolean(notifAnchor)}
        anchorEl={notifAnchor}
        onClose={() => setNotifAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ width: 340, maxHeight: 420, overflowY: 'auto' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 2, pb: 1 }}>
            <Typography variant="subtitle2">Notifications ({unreadCount} unread)</Typography>
            <Typography
              variant="caption"
              color="primary"
              sx={{ cursor: 'pointer', fontWeight: 600 }}
              onClick={() => {
                setNotifAnchor(null);
                navigate('/notifications');
              }}
            >
              View All
            </Typography>
          </Stack>
          <Divider />
          <List dense>
            {notifications.slice(0, 5).map((n) => (
              <ListItemButton
                key={n.id}
                onClick={() => handleMarkRead(n.id, n.linkTo)}
                sx={{ bgcolor: n.isRead ? 'transparent' : 'action.hover' }}
              >
                <ListItemText
                  primary={n.title}
                  secondary={`${n.message} • ${formatDateTime(n.createdAt)}`}
                  primaryTypographyProps={{ fontWeight: n.isRead ? 500 : 700, fontSize: '0.85rem' }}
                  secondaryTypographyProps={{ fontSize: '0.75rem' }}
                />
              </ListItemButton>
            ))}
          </List>
        </Box>
      </Popover>

      {/* User Menu */}
      <Menu
        anchorEl={userMenuAnchor}
        open={Boolean(userMenuAnchor)}
        onClose={() => setUserMenuAnchor(null)}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="subtitle2">{user?.name}</Typography>
          <Typography variant="caption" color="text.secondary">
            {user?.email} • {user?.employeeId}
          </Typography>
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setUserMenuAnchor(null);
            navigate('/settings/profile');
          }}
        >
          <ListItemIcon><PersonOutlineIcon fontSize="small" /></ListItemIcon>
          Profile & Preferences
        </MenuItem>
        <MenuItem
          onClick={() => {
            setUserMenuAnchor(null);
            navigate('/notifications');
          }}
        >
          <ListItemIcon><NotificationsOutlinedIcon fontSize="small" /></ListItemIcon>
          Notifications
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={async () => {
            setUserMenuAnchor(null);
            await logout();
            navigate('/login');
          }}
        >
          <ListItemIcon><LogoutIcon fontSize="small" color="error" /></ListItemIcon>
          Sign Out
        </MenuItem>
      </Menu>

      {/* Global Quick Search Modal */}
      <Dialog open={searchOpen} onClose={() => setSearchOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ pb: 1 }}>Quick Search</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            placeholder="Search invoice numbers, customers, GSTIN, or templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon />
                </InputAdornment>
              ),
            }}
          />
          <List sx={{ mt: 1 }}>
            {searchResults.map((res, idx) => (
              <ListItemButton
                key={idx}
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                  navigate(res.to);
                }}
              >
                <ListItemText primary={res.label} secondary={`${res.kind} • ${res.sub}`} />
              </ListItemButton>
            ))}
            {searchQuery.trim() && searchResults.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                No matching records found for your role scope.
              </Typography>
            )}
          </List>
        </DialogContent>
      </Dialog>
    </Box>
  );
};
