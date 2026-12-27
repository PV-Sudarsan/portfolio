import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { site } from '@/content/site';
import './globals.css';
import './film.css';
import './flat.css';
import './paper.css';

const display = localFont({ src: './fonts/Anybody.woff2', variable: '--font-display', weight: '100 900', declarations: [{ prop: 'font-stretch', value: '50% 150%' }], display: 'swap', adjustFontFallback: false, fallback: ['Impact', 'Haettenschweiler', 'Arial Narrow', 'sans-serif'] });
const body = localFont({ src: './fonts/AnekLatin.woff2', variable: '--font-body', weight: '100 800', declarations: [{ prop: 'font-stretch', value: '75% 125%' }], display: 'swap', fallback: ['system-ui', 'sans-serif'] });

const title = `${site.name}, ${site.role}`;

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: title, template: `%s | ${site.name}` },
  description: site.description,
  authors: [{ name: site.name }],
  alternates: { canonical: '/' },
  openGraph: { title, description: site.description, type: 'website', url: '/', images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'Sudarsan in front of giant steel letters spelling the name, under a violet eclipse' }] },
  twitter: { card: 'summary_large_image', title, description: site.description, images: ['/og.jpg'] },
};

export const viewport: Viewport = { themeColor: '#05030B', colorScheme: 'dark', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/**
 * Runs before anything is drawn. `js` lets entrances start hidden; if the rest
 * of the scripts have not taken over after 8 seconds it goes away again, and
 * the page shows everything as it does without scripts.
 */
const START = "(function(c){c.add('js');setTimeout(function(){c.contains('is-waiting')||c.contains('is-entered')||c.remove('js')},8e3)})(document.documentElement.classList)";

const person = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: site.name,
  jobTitle: site.role,
  url: site.url,
  email: `mailto:${site.contact.email}`,
  sameAs: [site.contact.linkedin],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // the server sends the flat page, so the site also works without JavaScript
    <html lang="en" className={`flat ${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: START }} />
      </head>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(person).replace(/</g, '\\u003c') }} />
        {children}
      </body>
    </html>
  );
}
