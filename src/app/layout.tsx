import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tesla Media Hub',
  description:
    'Self-hosted Tesla in-car passenger media hub with Fullscreen Overlay launch and QR companion remote.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#08090c',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-[#08090c] text-[#f4f6fa] antialiased">{children}</body>
    </html>
  );
}
