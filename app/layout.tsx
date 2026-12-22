import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/AuthContext';
import { SiteShell } from '@/components/ui/SiteShell';

export const metadata: Metadata = {
  title: 'VayuDrishti (वायुदृष्टि) · Environmental Intelligence & Statutory Compliance',
  description:
    'National air quality incident reporting, explainable CPCB NAAQS regulatory compliance, and corrective action management platform across India.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      style={
        {
          '--font-cormorant': 'Georgia, "Times New Roman", serif',
          '--font-dm-sans': 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        } as React.CSSProperties
      }
    >
      <head>
        <link
          rel="stylesheet"
          href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
          integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
          crossOrigin=""
        />
      </head>
      <body className="min-h-screen bg-[#1b412c] text-stone-100 font-sans antialiased selection:bg-[#d5e9a0] selection:text-[#123024]">
        <AuthProvider>
          <SiteShell>{children}</SiteShell>
        </AuthProvider>
      </body>
    </html>
  );
}
