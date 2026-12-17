import React, { useState } from 'react';
import { Alert, Button, Link as MuiLink, Stack, TextField } from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { AuthLayout } from '@/layouts/AuthLayout';
import { authService } from '@/services/authService';

const schema = z.object({
  email: z.string().email('Enter a valid company email'),
});

export const ForgotPasswordPage: React.FC = () => {
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string }>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: { email: string }) => {
    const res = await authService.forgotPassword(data.email);
    setSubmittedMsg(res.message);
  };

  return (
    <AuthLayout
      title="Forgot Password"
      subtitle="Enter your registered company email to receive password reset instructions."
    >
      <Stack component="form" onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        {submittedMsg && <Alert severity="success">{submittedMsg}</Alert>}
        <TextField
          label="Company Email"
          fullWidth
          error={Boolean(errors.email)}
          helperText={errors.email?.message}
          {...register('email')}
        />
        <Button type="submit" variant="contained" size="large" disabled={isSubmitting}>
          Send Reset Link
        </Button>
        <Stack direction="row" justifyContent="space-between">
          <MuiLink component={Link} to="/login" variant="body2" underline="hover">
            Back to Sign In
          </MuiLink>
          <MuiLink component={Link} to="/reset-password?token=demo-reset-token" variant="body2" underline="hover">
            Have a reset token?
          </MuiLink>
        </Stack>
      </Stack>
    </AuthLayout>
  );
};
