import React from 'react';
import { Box, Card, CardContent, Chip, Container, Stack, Typography } from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import { env } from '@/config/env';

export const AuthLayout: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        py: 4,
        px: 2,
        background: (t) =>
          t.palette.mode === 'light'
            ? 'linear-gradient(135deg, #EEF2FF 0%, #F8FAFC 55%, #ECFEFF 100%)'
            : 'linear-gradient(135deg, #0B1120 0%, #111827 100%)',
      }}
    >
      <Container maxWidth="sm">
        <Stack alignItems="center" spacing={1.5} mb={3}>
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: 2.5,
              bgcolor: 'primary.main',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ReceiptLongIcon fontSize="medium" />
          </Box>
          <Typography variant="h5" textAlign="center">
            {env.appName}
          </Typography>
          <Typography variant="body2" color="text.secondary" textAlign="center">
            Dynamic Invoice Generator & Business Management System
          </Typography>
          {env.useMockApi && (
            <Chip
              size="small"
              color="warning"
              variant="outlined"
              label="Frontend Mock Mode (No Backend Connected Yet)"
            />
          )}
        </Stack>
        <Card sx={{ boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)' }}>
          <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
            <Typography variant="h6" gutterBottom>
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="body2" color="text.secondary" mb={3}>
                {subtitle}
              </Typography>
            )}
            {children}
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
};
