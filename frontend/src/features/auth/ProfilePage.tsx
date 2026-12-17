import React, { useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Grid2 as Grid,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useAuth } from '@/contexts/AuthContext';
import { useAppTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { PageContainer } from '@/layouts/PageContainer';
import { ApiError } from '@/services/apiClient';
import { authService } from '@/services/authService';

export const ProfilePage: React.FC = () => {
  const { user, updateCurrentUser, expireSession } = useAuth();
  const { mode, accentColor, setMode, setAccentColor } = useAppTheme();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [mobile, setMobile] = useState(user?.mobileNumber || '');
  const [language, setLanguage] = useState<'en' | 'hi' | 'te'>(user?.preferences.language || 'en');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await authService.updateMyProfile(user.id, {
      name,
      mobileNumber: mobile,
      preferences: { ...user.preferences, themeMode: mode, accentColor, language },
    });
    updateCurrentUser(updated);
    showToast('Profile and preferences saved', 'success');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    try {
      await authService.changePassword(user.id, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to change password', 'error');
    }
  };

  return (
    <PageContainer
      title="My Profile & Preferences"
      subtitle="Manage your personal information, password, appearance, and session settings."
      breadcrumbs={[{ label: 'Profile' }]}
    >
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent component="form" onSubmit={handleSaveProfile}>
              <Typography variant="h6" mb={2}>
                Employee Information
              </Typography>
              <Stack spacing={2}>
                <Stack direction="row" spacing={1}>
                  <Chip label={`ID: ${user.employeeId}`} size="small" />
                  <Chip label={user.roleName} color="primary" size="small" />
                </Stack>
                <TextField label="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
                <TextField label="Email" value={user.email} disabled />
                <TextField label="Mobile Number" value={mobile} onChange={(e) => setMobile(e.target.value)} />
                <TextField
                  select
                  label="Preferred Language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'te')}
                >
                  <MenuItem value="en">English</MenuItem>
                  <MenuItem value="hi">Hindi (हिन्दी)</MenuItem>
                  <MenuItem value="te">Telugu (తెలుగు)</MenuItem>
                </TextField>
                <FormControlLabel
                  control={
                    <Switch checked={mode === 'dark'} onChange={(e) => setMode(e.target.checked ? 'dark' : 'light')} />
                  }
                  label="Dark Mode Appearance"
                />
                <TextField
                  label="Accent Color"
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  sx={{ maxWidth: 180 }}
                />
                <Button type="submit" variant="contained">
                  Save Profile & Preferences
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={3}>
            <Card>
              <CardContent component="form" onSubmit={handleChangePassword}>
                <Typography variant="h6" mb={2}>
                  Change Password
                </Typography>
                <Stack spacing={2}>
                  <TextField
                    label="Current Password"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                  <TextField
                    label="New Password (min 8 chars)"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                  <TextField
                    label="Confirm New Password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="outlined">
                    Update Password
                  </Button>
                </Stack>
              </CardContent>
            </Card>

            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  Session Management
                </Typography>
                <Typography variant="body2" color="text.secondary" mb={2}>
                  Department: {user.department} • Designation: {user.designation}
                </Typography>
                <Button variant="outlined" color="warning" onClick={expireSession}>
                  Simulate Session Expiration
                </Button>
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>
    </PageContainer>
  );
};
