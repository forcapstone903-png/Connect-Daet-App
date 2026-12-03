import { Plus_Jakarta_Sans } from 'next/font/google'
import './globals.css'
import CookieConsent from '@/components/CookieConsent'
import PushNotificationPrompt from '@/components/PushNotificationPrompt'
import SiteVisitTracker from '@/components/SiteVisitTracker'
import AlertToast from '@/components/AlertToast'
import SafetyAlertBanner from '@/components/SafetyAlertBanner'
import UserSettingsProvider from '@/components/UserSettingsProvider'
import { InlineScript } from '@/app/(subsystems)/info/components/InlineScript'
import { THEME_BOOTSTRAP_SCRIPT } from '@/lib/themeBootstrap'

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta-sans',
  display: 'swap',
})

export const metadata = {
  title: 'Connect Daet',
  description: 'Connect with local artisans and tour operators in Daet, Camarines Norte, Philippines.',
  manifest: '/manifest.webmanifest',
  keywords: ['Daet', 'Camarines Norte', 'tourism', 'community', 'travel', 'Philippines'],
  icons: {
    icon: '/icon-connect-daet-512.png',
    apple: '/icon-connect-daet-192.png',
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-visual',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={plusJakartaSans.variable}>
        {/* Inline (not next/script) so the browser runs it synchronously while
            parsing the HTML, before the first paint, so saved preferences
            never flash. See InlineScript for why the tag is inert on the
            client copy. */}
        <InlineScript html={THEME_BOOTSTRAP_SCRIPT} />
        <UserSettingsProvider>
          <main>{children}</main>
        </UserSettingsProvider>
        <CookieConsent />
        <SiteVisitTracker />
        <PushNotificationPrompt />
        <SafetyAlertBanner />
        <AlertToast />
      </body>
    </html>
  )
}
