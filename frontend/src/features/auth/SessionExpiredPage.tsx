import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '@/layouts/AuthLayout';

export const SessionExpiredPage: React.FC = () => {
  const navigate = useNavigate();
  return (
    <AuthLayout title="Session Expired" subtitle="For security, your session has timed out.">
      <Stack alignItems="center" spacing={2} py={2}>
        <AccessTimeIcon color="warning" sx={{ fontSize: 48 }} />
        <Typography variant="body2" color="text.secondary" textAlign="center">
          Please sign in again to continue generating or managing invoices.
        </Typography>
        <Button variant="contained" onClick={() => navigate('/login')}>
          Sign In Again
        </Button>
      </Stack>
    </AuthLayout>
  );
};
