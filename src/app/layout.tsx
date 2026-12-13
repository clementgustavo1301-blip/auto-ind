import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Inter } from 'next/font/google';
import './globals.css';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';

const geist = Geist({
  variable: '--font-geist',
  subsets: ['latin'],
});

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#0a3d2a',
};

export const metadata: Metadata = {
  title: 'LeadCore · Portal de Prospecção B2B & IA SDR',
  description:
    'Plataforma de prospecção B2B, disparos humanizados no WhatsApp e qualificação inteligente com IA SDR.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'LeadCore',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geist.variable} ${inter.variable} ${geistMono.variable} h-full antialiased overflow-x-hidden`}
    >
      <body className="portal-shell min-h-full flex flex-col overflow-x-hidden">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:px-4 focus:py-2 focus:rounded-[8px] focus:bg-[#0a3d2a] focus:text-white focus:text-xs focus:font-semibold"
        >
          Pular para o conteúdo principal
        </a>
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
