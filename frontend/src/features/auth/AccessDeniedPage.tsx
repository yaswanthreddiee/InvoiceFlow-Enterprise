import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '@/layouts/AuthLayout';

export const AccessDeniedPage: React.FC = () => {
  const navigate = useNavigate();
  return (
    <AuthLayout title="403 — Access Denied" subtitle="You do not have permission to view this resource.">
      <Stack alignItems="center" spacing={2} py={2}>
        <LockOutlinedIcon color="error" sx={{ fontSize: 48 }} />
        <Typography variant="body2" color="text.secondary" textAlign="center">
          Your current role does not include the required permissions for this module. Contact your Company Administrator if you need elevated access.
        </Typography>
        <Button variant="contained" onClick={() => navigate('/dashboard')}>
          Return to Dashboard
        </Button>
      </Stack>
    </AuthLayout>
  );
};
