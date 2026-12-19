import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { Landing } from './screens/Landing/Landing';
import { TestOnly } from './testTools/TestOnly';
import { UpdateBanner } from './shared/UpdateBanner';
import { VersionTag } from './shared/VersionTag';
import { TestModeBanner } from './shared/TestModeBanner';
import { FeedbackButton } from './shared/FeedbackButton';
import { ReleaseNotesDialog } from './shared/ReleaseNotesDialog';
import { AnalyticsTracker } from './shared/AnalyticsTracker';
import { LoginScreen } from './shared/LoginScreen';
import { useAuth } from './shared/useAuth';

// Every screen but Landing loads on first visit, so opening the app only parses Landing and the
// shared shell. Test-only tools sit behind TestOnly, which doesn't render them in a normal install,
// so their chunks are never fetched there. Screens use named exports, hence the .then().
const RaiderStatus = lazy(() => import('./screens/RaiderStatus/RaiderStatus').then((m) => ({ default: m.RaiderStatus })));
const Professions = lazy(() => import('./screens/Professions/Professions').then((m) => ({ default: m.Professions })));
const PullFeedback = lazy(() => import('./screens/PullFeedback/PullFeedback').then((m) => ({ default: m.PullFeedback })));
const LootHistory = lazy(() => import('./screens/LootHistory/LootHistory').then((m) => ({ default: m.LootHistory })));
const SeasonLootReport = lazy(() => import('./screens/SeasonLootReport/SeasonLootReport').then((m) => ({ default: m.SeasonLootReport })));
const MythicPlus = lazy(() => import('./screens/MythicPlus/MythicPlus').then((m) => ({ default: m.MythicPlus })));
const Settings = lazy(() => import('./screens/Settings/Settings').then((m) => ({ default: m.Settings })));
const RaidSignups = lazy(() => import('./screens/RaidSignups/RaidSignups').then((m) => ({ default: m.RaidSignups })));
const GuildieOfTheMonth = lazy(() => import('./screens/GuildieOfTheMonth/GuildieOfTheMonth').then((m) => ({ default: m.GuildieOfTheMonth })));
const Analytics = lazy(() => import('./screens/Analytics/Analytics').then((m) => ({ default: m.Analytics })));
const MythicPlusComp = lazy(() => import('./screens/MythicPlus/MythicPlusComp').then((m) => ({ default: m.MythicPlusComp })));
const LootMonitor = lazy(() => import('./testTools/LootMonitor').then((m) => ({ default: m.LootMonitor })));

/** Shown for the moment a screen's code is loading. Same page colour, so there's no flash. */
function ScreenLoading() {
  return (
    <div role="status" style={{ minHeight: '100vh', background: 'var(--surface-page)', color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: 'var(--text-body-s)', padding: 48, textAlign: 'center' }}>
      Loading…
    </div>
  );
}

/** Each route gets its own boundary, so a screen loading never blanks the banners above it. */
function Screen({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ScreenLoading />}>{children}</Suspense>;
}

// HashRouter, not BrowserRouter: the Electron production build loads index.html
// via file://, which has no server to resolve path-based routes — hash routing
// works identically in the Vite dev server, the browser build, and Electron.
export function App() {
  const auth = useAuth();
  const launched = useRef(false);

  // Fires once per session, the moment sign-in resolves -- doubles as the "who's
  // running what version" check-in alongside every screen_view (see AnalyticsTracker).
  useEffect(() => {
    if (auth.authenticated && !launched.current) {
      launched.current = true;
      void window.electronAPI?.trackEvent('app_launch', 'Landing');
    }
  }, [auth.authenticated]);

  if (auth.checking) return null; // one tick to read the existing session, no flash of the login screen
  if (!auth.authenticated) {
    return <LoginScreen signIn={auth.signInBattleNet} signingIn={auth.signingIn} error={auth.error} />;
  }

  return (
    <HashRouter>
      <AnalyticsTracker />
      <TestModeBanner />
      <UpdateBanner />
      <VersionTag />
      <ReleaseNotesDialog />
      <FeedbackButton displayName={auth.displayName} />
      <Routes>
        <Route path="/" element={<Landing displayName={auth.displayName} signOut={auth.signOut} />} />
        <Route path="/raider-status" element={<Screen><RaiderStatus /></Screen>} />
        <Route path="/professions" element={<Screen><Professions /></Screen>} />
        <Route path="/pull-feedback" element={<Screen><PullFeedback /></Screen>} />
        <Route path="/loot-history" element={<Screen><LootHistory /></Screen>} />
        <Route path="/loot-report" element={<Screen><SeasonLootReport /></Screen>} />
        <Route path="/mythic-plus" element={<Screen><MythicPlus /></Screen>} />
        <Route path="/settings" element={<Screen><Settings /></Screen>} />
        <Route path="/raid-signups" element={<Screen><RaidSignups /></Screen>} />
        <Route path="/gotm" element={<Screen><GuildieOfTheMonth /></Screen>} />
        <Route path="/analytics" element={<TestOnly><Screen><Analytics /></Screen></TestOnly>} />
        <Route path="/test-tools/mplus-comp" element={<TestOnly><Screen><MythicPlusComp /></Screen></TestOnly>} />
        <Route path="/test-tools/loot-monitor" element={<TestOnly><Screen><LootMonitor /></Screen></TestOnly>} />
      </Routes>
    </HashRouter>
  );
}
