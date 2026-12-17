import React from 'react';
import { Box, Breadcrumbs, Link as MuiLink, Stack, Typography } from '@mui/material';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import { Link } from 'react-router-dom';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface PageContainerProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const PageContainer: React.FC<PageContainerProps> = ({
  title,
  subtitle,
  breadcrumbs,
  actions,
  children,
}) => {
  return (
    <Box>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <Breadcrumbs
          separator={<NavigateNextIcon fontSize="small" />}
          aria-label="breadcrumb"
          className="no-print"
          sx={{ mb: 1.5, '& .MuiBreadcrumbs-ol': { fontSize: '0.825rem' }, '@media print': { display: 'none' } }}
        >
          <MuiLink component={Link} underline="hover" color="inherit" to="/dashboard">
            Home
          </MuiLink>
          {breadcrumbs.map((b, idx) =>
            b.to && idx < breadcrumbs.length - 1 ? (
              <MuiLink key={b.label} component={Link} underline="hover" color="inherit" to={b.to}>
                {b.label}
              </MuiLink>
            ) : (
              <Typography key={b.label} color="text.primary" fontSize="0.825rem" fontWeight={500}>
                {b.label}
              </Typography>
            )
          )}
        </Breadcrumbs>
      )}

      <Stack
        className="no-print"
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ sm: 'center' }}
        spacing={2}
        mb={3}
        sx={{ '@media print': { display: 'none' } }}
      >
        <Box>
          <Typography variant="h5">{title}</Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary" mt={0.25}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {actions}
          </Stack>
        )}
      </Stack>

      {children}
    </Box>
  );
};
