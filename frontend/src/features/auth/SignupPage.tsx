import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Divider,
  Grid2 as Grid,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { env } from '@/config/env';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AuthLayout } from '@/layouts/AuthLayout';
import { ApiError } from '@/services/apiClient';
import { authService } from '@/services/authService';

const signupSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
    email: z.string().trim().email('Enter a valid email address'),
    mobileNumber: z.string().trim().max(20).optional(),
    department: z.string().trim().max(100).optional(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type SignupForm = z.infer<typeof signupSchema>;

export const SignupPage: React.FC = () => {
  const { register: signupUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signupEnabled, setSignupEnabled] = useState<boolean>(
    env.useMockApi || env.publicSignupEnabled
  );

  useEffect(() => {
    authService.getAuthConfig().then((cfg) => {
      setSignupEnabled(cfg.publicSignupEnabled);
    });
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      name: '',
      email: '',
      mobileNumber: '',
      department: 'Operations',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (data: SignupForm) => {
    try {
      setErrorMsg(null);
      const created = await signupUser({
        name: data.name,
        email: data.email,
        password: data.password,
        mobileNumber: data.mobileNumber || undefined,
        department: data.department || undefined,
      });
      showToast(`Account created! Welcome, ${created.name}`, 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to create account');
    }
  };

  return (
    <AuthLayout
      title="Create Account (Sign Up)"
      subtitle="Register a new Employee / Invoice Operator account. Higher administrative roles are assigned by your Company Administrator."
    >
      {!signupEnabled ? (
        <Stack spacing={2.5}>
          <Alert severity="warning">
            Public self-registration is currently disabled by your Company Administrator.
          </Alert>
          <Button component={Link} to="/login" variant="contained" fullWidth>
            Back to Sign In
          </Button>
        </Stack>
      ) : (
        <Stack component="form" onSubmit={handleSubmit(onSubmit)} spacing={2} noValidate>
          {errorMsg && <Alert severity="error">{errorMsg}</Alert>}

          <TextField
            label="Full Name"
            fullWidth
            required
            autoComplete="name"
            error={Boolean(errors.name)}
            helperText={errors.name?.message}
            {...register('name')}
          />

          <TextField
            label="Email Address"
            type="email"
            fullWidth
            required
            autoComplete="email"
            error={Boolean(errors.email)}
            helperText={errors.email?.message}
            {...register('email')}
          />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="Phone Number (Optional)"
                fullWidth
                autoComplete="tel"
                error={Boolean(errors.mobileNumber)}
                helperText={errors.mobileNumber?.message}
                {...register('mobileNumber')}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="Department (Optional)"
                fullWidth
                error={Boolean(errors.department)}
                helperText={errors.department?.message}
                {...register('department')}
              />
            </Grid>
          </Grid>

          <TextField
            label="Password"
            type="password"
            fullWidth
            required
            autoComplete="new-password"
            error={Boolean(errors.password)}
            helperText={errors.password?.message || 'Minimum 8 characters'}
            {...register('password')}
          />

          <TextField
            label="Confirm Password"
            type="password"
            fullWidth
            required
            autoComplete="new-password"
            error={Boolean(errors.confirmPassword)}
            helperText={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <Button type="submit" variant="contained" size="large" fullWidth disabled={isSubmitting}>
            {isSubmitting ? 'Creating Account...' : 'Create Account'}
          </Button>

          <Divider />
          <Box sx={{ textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              Already have an account?{' '}
              <MuiLink component={Link} to="/login" fontWeight={600} underline="hover">
                Sign In
              </MuiLink>
            </Typography>
          </Box>
        </Stack>
      )}
    </AuthLayout>
  );
};
