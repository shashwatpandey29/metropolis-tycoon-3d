import type { Metadata, Viewport } from 'next';
import { Cinzel, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-serif',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#091210',
};

export const metadata: Metadata = {
  title: 'METROPOLIS TYCOON 3D — Multiplayer Collector Tabletop',
  description:
    'Real-time authoritative online multiplayer 3D Monopoly tabletop for friends on desktop and mobile.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Metropolis 3D',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cinzel.variable} ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased selection:bg-amber-500/35 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
