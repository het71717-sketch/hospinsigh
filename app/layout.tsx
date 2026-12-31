import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/toaster';
import { PwaManager } from '@/components/pwa-manager';
import { AuthProvider } from '@/lib/auth-context';

export const dynamic = 'force-dynamic';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Avron Insights — Every Patient. Every Voice. Better Care.',
  description: 'Hospital patient feedback, voice dictation and analytics platform for Avron Hospital.',
  openGraph: {
    title: 'Avron Insights',
    description: 'Every Patient. Every Voice. Better Care.',
    images: [{ url: '/branding/Avron_Insights_Healthcare_Tech_Logo.png' }],
  },
  manifest: '/manifest.webmanifest',
  themeColor: '#00AEEF',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'Avron Insights',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <AuthProvider>
            {children}
            <PwaManager />
            <Toaster />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
