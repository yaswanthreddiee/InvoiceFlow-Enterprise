import React, { useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Grid2 as Grid,
  List,
  ListItem,
  ListItemText,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { authService } from '@/services/authService';
import { notificationService } from '@/services/reportService';
import { formatDateTime } from '@/utils/formatters';

export const NotificationsPage: React.FC = () => {
  const { user, updateCurrentUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [prefs, setPrefs] = useState(
    user?.preferences.notifications ?? { inApp: true, email: true, sms: false, whatsapp: false }
  );

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: notificationService.listNotifications,
  });

  const handleMarkAll = async () => {
    await notificationService.markAllRead();
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    showToast('All notifications marked as read', 'info');
  };

  const handleSavePrefs = async () => {
    if (!user) return;
    const updated = await authService.updateMyProfile(user.id, {
      preferences: { ...user.preferences, notifications: prefs },
    });
    updateCurrentUser(updated);
    showToast('Notification channel preferences saved', 'success');
  };

  return (
    <PageContainer
      title="Notifications & Communication Preferences"
      subtitle="Stay informed on issued invoices, received payments, overdue reminders, and published templates."
      breadcrumbs={[{ label: 'Notifications' }]}
      actions={
        <Button variant="outlined" startIcon={<DoneAllIcon />} onClick={handleMarkAll}>
          Mark All Read
        </Button>
      }
    >
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={2}>Notification Center</Typography>
              <List disablePadding>
                {notifications.map((n) => (
                  <ListItem
                    key={n.id}
                    divider
                    sx={{ bgcolor: n.isRead ? 'transparent' : 'action.hover', borderRadius: 1, cursor: n.linkTo ? 'pointer' : 'default' }}
                    onClick={async () => {
                      await notificationService.markAsRead(n.id);
                      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
                      if (n.linkTo) navigate(n.linkTo);
                    }}
                  >
                    <ListItemText
                      primary={
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2">{n.title}</Typography>
                          {!n.isRead && <Chip label="New" color="primary" size="small" />}
                        </Stack>
                      }
                      secondary={`${n.message} • ${formatDateTime(n.createdAt)}`}
                    />
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={1.5}>Channel Preferences</Typography>
              <Stack spacing={1}>
                <FormControlLabel control={<Switch checked={prefs.inApp} onChange={(e) => setPrefs({ ...prefs, inApp: e.target.checked })} />} label="In-App Notifications" />
                <FormControlLabel control={<Switch checked={prefs.email} onChange={(e) => setPrefs({ ...prefs, email: e.target.checked })} />} label="Email Alerts" />
                <FormControlLabel control={<Switch checked={prefs.sms} onChange={(e) => setPrefs({ ...prefs, sms: e.target.checked })} />} label="Optional SMS Alerts" />
                <FormControlLabel control={<Switch checked={prefs.whatsapp} onChange={(e) => setPrefs({ ...prefs, whatsapp: e.target.checked })} />} label="Optional WhatsApp Alerts" />
                <Button variant="contained" onClick={handleSavePrefs} sx={{ mt: 1 }}>
                  Save Preferences
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </PageContainer>
  );
};
