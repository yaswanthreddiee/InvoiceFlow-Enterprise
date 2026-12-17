import React from 'react';
import { Card, CardContent, Skeleton, Stack } from '@mui/material';

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <Card>
    <CardContent>
      <Stack spacing={1.5}>
        <Skeleton variant="rectangular" height={36} sx={{ borderRadius: 1 }} />
        {Array.from({ length: rows }).map((_, idx) => (
          <Skeleton key={idx} variant="rectangular" height={42} sx={{ borderRadius: 1 }} />
        ))}
      </Stack>
    </CardContent>
  </Card>
);
