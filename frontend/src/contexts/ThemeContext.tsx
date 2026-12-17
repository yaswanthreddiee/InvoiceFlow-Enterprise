import React, { createContext, useContext, useMemo, useState } from 'react';
import { createTheme, CssBaseline, ThemeProvider as MuiThemeProvider } from '@mui/material';

interface ThemeContextValue {
  mode: 'light' | 'dark';
  accentColor: string;
  toggleMode: () => void;
  setMode: (mode: 'light' | 'dark') => void;
  setAccentColor: (color: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const THEME_STORAGE_KEY = 'invoiceflow_theme_prefs_v1';

export const AppThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved) return (JSON.parse(saved).mode as 'light' | 'dark') || 'light';
    } catch {
      // ignore
    }
    return 'light';
  });

  const [accentColor, setAccentState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved) return (JSON.parse(saved).accentColor as string) || '#155EEF';
    } catch {
      // ignore
    }
    return '#155EEF';
  });

  const persist = (nextMode: 'light' | 'dark', nextAccent: string) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ mode: nextMode, accentColor: nextAccent }));
    } catch {
      // ignore
    }
  };

  const setMode = (next: 'light' | 'dark') => {
    setModeState(next);
    persist(next, accentColor);
  };

  const toggleMode = () => {
    const next = mode === 'light' ? 'dark' : 'light';
    setMode(next);
  };

  const setAccentColor = (color: string) => {
    setAccentState(color);
    persist(mode, color);
  };

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode,
          primary: { main: accentColor },
          secondary: { main: '#0F766E' },
          background:
            mode === 'light'
              ? { default: '#F8FAFC', paper: '#FFFFFF' }
              : { default: '#0B1120', paper: '#111827' },
        },
        typography: {
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          h4: { fontWeight: 700, letterSpacing: '-0.02em' },
          h5: { fontWeight: 700, letterSpacing: '-0.015em' },
          h6: { fontWeight: 600 },
          button: { textTransform: 'none', fontWeight: 600 },
        },
        shape: { borderRadius: 10 },
        components: {
          MuiCard: {
            defaultProps: { elevation: 0 },
            styleOverrides: {
              root: ({ theme: t }) => ({
                border: `1px solid ${t.palette.divider}`,
              }),
            },
          },
          MuiPaper: {
            defaultProps: { elevation: 0 },
          },
          MuiTableCell: {
            styleOverrides: {
              head: ({ theme: t }) => ({
                fontWeight: 600,
                backgroundColor: t.palette.mode === 'light' ? '#F1F5F9' : '#1E293B',
              }),
            },
          },
        },
      }),
    [mode, accentColor]
  );

  return (
    <ThemeContext.Provider value={{ mode, accentColor, toggleMode, setMode, setAccentColor }}>
      <MuiThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </MuiThemeProvider>
    </ThemeContext.Provider>
  );
};

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return ctx;
}
