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
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { env } from '@/config/env';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AuthLayout } from '@/layouts/AuthLayout';
import { ApiError } from '@/services/apiClient';
import { authService } from '@/services/authService';

const loginSchema = z.object({
  email: z.string().email('Enter a valid company email address'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

type LoginForm = z.infer<typeof loginSchema>;

const DEMO_USERS = [
  { id: 'user-admin', role: 'Company Administrator', email: 'admin@apextech.in' },
  { id: 'user-tm', role: 'Template Manager', email: 'templates@apextech.in' },
  { id: 'user-am', role: 'Accounts Manager', email: 'accounts@apextech.in' },
  { id: 'user-emp', role: 'Employee / Operator', email: 'operator@apextech.in' },
];

export const LoginPage: React.FC = () => {
  const { login, loginAsDemoRole } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signupEnabled, setSignupEnabled] = useState<boolean>(
    env.useMockApi || env.publicSignupEnabled
  );
  const fromPath = (location.state as { from?: string } | null)?.from || '/dashboard';

  useEffect(() => {
    authService.getAuthConfig().then((cfg) => {
      setSignupEnabled(cfg.publicSignupEnabled);
    });
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data: LoginForm) => {
    try {
      setErrorMsg(null);
      const loggedIn = await login(data);
      showToast(`Welcome back, ${loggedIn.name}`, 'success');
      navigate(fromPath, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to sign in');
    }
  };

  const handleDemoLogin = async (userId: string) => {
    try {
      setErrorMsg(null);
      const u = await loginAsDemoRole(userId);
      showToast(`Signed in as ${u.roleName} (Mock Demo)`, 'info');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Demo login failed');
    }
  };

  return (
    <AuthLayout
      title="Employee Sign In"
      subtitle={
        signupEnabled
          ? 'Sign in with your account or create a new Employee account.'
          : 'Internal company portal. Contact your Company Administrator for account access.'
      }
    >
      <Stack component="form" onSubmit={handleSubmit(onSubmit)} spacing={2.25} noValidate>
        {errorMsg && <Alert severity="error">{errorMsg}</Alert>}

        <TextField
          label="Company Email"
          type="email"
          fullWidth
          autoComplete="email"
          error={Boolean(errors.email)}
          helperText={errors.email?.message}
          {...register('email')}
        />

        <TextField
          label="Password"
          type="password"
          fullWidth
          autoComplete="current-password"
          error={Boolean(errors.password)}
          helperText={errors.password?.message}
          {...register('password')}
        />

        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <MuiLink component={Link} to="/forgot-password" variant="body2" underline="hover">
            Forgot password?
          </MuiLink>
        </Box>

        <Button type="submit" variant="contained" size="large" fullWidth disabled={isSubmitting}>
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </Button>

        {signupEnabled && (
          <Box
            sx={{
              p: 1.75,
              borderRadius: 1.5,
              bgcolor: (t) =>
                t.palette.mode === 'light' ? '#F8FAFC' : 'rgba(255, 255, 255, 0.04)',
              border: '1px solid',
              borderColor: 'divider',
              textAlign: 'center',
            }}
          >
            <Typography variant="body2" color="text.secondary" mb={1}>
              New to {env.appName}?
            </Typography>
            <Button component={Link} to="/signup" variant="outlined" fullWidth>
              Create New Account (Sign Up)
            </Button>
          </Box>
        )}

        {env.googleOAuthEnabled && (
          <Button variant="outlined" fullWidth disabled>
            Sign in with Google Workspace (Backend OAuth Pending)
          </Button>
        )}

        {env.useMockApi && (
          <>
            <Divider sx={{ my: 1 }}>
              <Typography variant="caption" color="text.secondary">
                MOCK DEMO ROLE SWITCHER (DEV ONLY)
              </Typography>
            </Divider>
            <Alert severity="info" sx={{ py: 0.5 }}>
              Select any role below to preview role-based permissions in mock mode (or enter any email above with password &ge; 4 chars):
            </Alert>
            <Grid container spacing={1}>
              {DEMO_USERS.map((d) => (
                <Grid key={d.id} size={{ xs: 12, sm: 6 }}>
                  <Button
                    variant="outlined"
                    size="small"
                    fullWidth
                    onClick={() => handleDemoLogin(d.id)}
                    sx={{ justifyContent: 'flex-start', textAlign: 'left', py: 1 }}
                  >
                    <Box>
                      <Typography variant="caption" display="block" fontWeight={700}>
                        {d.role}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {d.email}
                      </Typography>
                    </Box>
                  </Button>
                </Grid>
              ))}
            </Grid>
          </>
        )}
      </Stack>
    </AuthLayout>
  );
};
