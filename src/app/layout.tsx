import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import './globals.css';
import { ICON } from './tabIcon';

export const metadata: Metadata = {
  title: 'GoKart Bangladesh',
  description: 'Race the GoKart Courtside track in Dhaka in your browser: three or six laps, six karts and three levels of hurdles.',
  icons: { icon: ICON },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffc80b' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
