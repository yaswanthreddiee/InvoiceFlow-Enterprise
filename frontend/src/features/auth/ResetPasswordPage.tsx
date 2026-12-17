import React, { useState } from 'react';
import { Alert, Button, Link as MuiLink, Stack, TextField } from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '@/layouts/AuthLayout';
import { ApiError } from '@/services/apiClient';
import { authService } from '@/services/authService';

const schema = z
  .object({
    token: z.string().min(4, 'Reset token is required'),
    newPassword: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetForm = z.infer<typeof schema>;

export const ResetPasswordPage: React.FC = () => {
  const [params] = useSearchParams();
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({
    resolver: zodResolver(schema),
    defaultValues: { token: params.get('token') || '' },
  });

  const onSubmit = async (data: ResetForm) => {
    try {
      const res = await authService.resetPassword(data.token, data.newPassword);
      setStatusMsg({ type: 'success', text: res.message });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err instanceof ApiError ? err.message : 'Reset failed' });
    }
  };

  return (
    <AuthLayout title="Reset Password" subtitle="Set a new strong password for your employee account.">
      <Stack component="form" onSubmit={handleSubmit(onSubmit)} spacing={2.25}>
        {statusMsg && <Alert severity={statusMsg.type}>{statusMsg.text}</Alert>}
        <TextField label="Reset Token" fullWidth error={Boolean(errors.token)} helperText={errors.token?.message} {...register('token')} />
        <TextField label="New Password" type="password" fullWidth error={Boolean(errors.newPassword)} helperText={errors.newPassword?.message} {...register('newPassword')} />
        <TextField label="Confirm New Password" type="password" fullWidth error={Boolean(errors.confirmPassword)} helperText={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" variant="contained" size="large" disabled={isSubmitting}>
          Update Password
        </Button>
        <MuiLink component={Link} to="/login" variant="body2" underline="hover">
          Return to Sign In
        </MuiLink>
      </Stack>
    </AuthLayout>
  );
};
