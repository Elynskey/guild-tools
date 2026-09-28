import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Icon } from '../../design-system/Icon';
import { useTestMode } from '../../shared/useTestMode';
import { DeveloperTag } from '../../testTools/DeveloperBanner';

interface NavCardDef {
  to: string;
  icon: string;
  title: string;
  description: string;
  /** Only shown in the Guild Tools (Test) build. */
  testOnly?: boolean;
}

const CARDS: NavCardDef[] = [
  {
    to: '/raider-status',
    icon: 'swords',
    title: 'Raider Status',
    description: 'Per-raider performance, gear, and trend — Green/Yellow/Red/Ineligible at a glance for officer triage.',
  },
  {
    to: '/professions',
    icon: 'hammer',
    title: 'Professions',
    description: 'Who can craft what, skill and recipe knowledge across the guild, and open crafting requests.',
  },
  {
    to: '/pull-feedback',
    icon: 'scroll-text',
    title: 'Pull Feedback',
    description: 'Any past raid night, pull by pull — wipe or kill, deaths, and mechanics that need the most work.',
  },
  {
    to: '/loot-history',
    icon: 'gem',
    title: 'Loot History',
    description: 'Who won what on Need rolls, which boss it dropped from, and where it ended up if it got traded.',
  },
  {
    to: '/loot-report',
    icon: 'bar-chart-3',
    title: 'Season Loot Report',
    description: 'Every Need win this tier, per raider -- who\'s behind, who\'s kept what, and when they last won something.',
  },
  {
    to: '/mythic-plus',
    icon: 'key-round',
    title: 'M+ Keys',
    description: 'Raider.IO score and recent Mythic+ runs, per raider.',
  },
  {
    to: '/raid-signups',
    icon: 'users',
    title: 'Raid Signups',
    description: 'Post Heroic Progression and Alt Raid signups to Discord, assign primary/backup by hand.',
  },
  {
    to: '/gotm',
    icon: 'trophy',
    title: 'Guildie of the Month',
    description: 'Open this month\'s vote, watch the tally live, and announce the winner to Discord.',
  },
  {
    to: '/analytics',
    icon: 'activity',
    title: 'Analytics',
    description: 'Every screen visit and key action, filterable and timestamped -- plus which app version each officer is currently running.',
    testOnly: true,
  },
  {
    to: '/test-tools/mplus-comp',
    icon: 'key-round',
    title: 'M+ Comp',
    description: "Suggested Mythic+ groups from who's available, plus which guild groups are timing keys together and which aren't.",
    testOnly: true,
  },
  {
    to: '/test-tools/guild-roster',
    icon: 'users',
    title: 'Guild Roster',
    description: 'Everyone in the guild from Blizzard, with joins, leaves and rank changes. Mains are never hidden; only inactive alts are.',
    testOnly: true,
  },
  {
    to: '/test-tools/loot-monitor',
    icon: 'radar',
    title: 'Loot Logger Monitor',
    description: 'Watches the whole loot pipeline while you play: boss killed, loot rolled, win logged, saved, stored, posted -- and which hand-off broke if one did.',
    testOnly: true,
  },
  {
    to: '/settings',
    icon: 'settings',
    title: 'Settings',
    description: 'Discord channel IDs for loot and raid-signup posts.',
  },
];

interface LandingProps {
  displayName: string | null;
  signOut: () => void;
}

export function Landing({ displayName, signOut }: LandingProps) {
  const testMode = useTestMode();
  const cards = CARDS.filter((c) => !c.testOnly);
  const testCards = testMode ? CARDS.filter((c) => c.testOnly) : [];
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--surface-page)',
        fontFamily: 'var(--font-ui)',
        color: 'var(--text-body)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        gap: 40,
      }}
    >
      {displayName && (
        <div style={{ position: 'fixed', top: 16, right: 20, fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>
          {displayName}{' '}
          <button
            type="button"
            onClick={signOut}
            style={{ background: 'none', border: 0, padding: 0, marginLeft: 6, cursor: 'pointer', color: 'var(--text-gold)', font: 'inherit' }}
          >
            Sign out
          </button>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <Crest size={64} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--text-display-m)',
              fontWeight: 600,
              letterSpacing: '.06em',
              color: 'var(--text-strong)',
            }}
          >
            Guild Tools
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20, width: '100%', maxWidth: 760 }}>
        {cards.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="crd-card crd-card--interactive"
            style={{ display: 'block', padding: 24, textDecoration: 'none', border: '1px solid var(--border-hairline)' }}
          >
            <Icon name={card.icon} size={28} style={{ color: 'var(--gold-300)' }} />
            <div
              style={{
                marginTop: 14,
                fontFamily: 'var(--font-display)',
                fontSize: 'var(--text-title-l)',
                fontWeight: 600,
                letterSpacing: '.04em',
                color: 'var(--text-strong)',
              }}
            >
              {card.title}
            </div>
            <div style={{ marginTop: 6, fontSize: 'var(--text-body-s)', lineHeight: 1.5, color: 'var(--text-muted)' }}>{card.description}</div>
          </Link>
        ))}
      </div>

      {testCards.length > 0 && (
        <div style={{ width: '100%', maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <DeveloperTag />
            Test tools · only in Guild Tools (Test)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
            {testCards.map((card) => (
              <Link key={card.to} to={card.to} className="crd-card crd-card--interactive" style={{ display: 'block', padding: 24, textDecoration: 'none', border: '1px dashed var(--border-hairline)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Icon name={card.icon} size={28} style={{ color: 'var(--gold-300)' }} />
                  <DeveloperTag />
                </div>
                <div style={{ marginTop: 14, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.04em', color: 'var(--text-strong)' }}>{card.title}</div>
                <div style={{ marginTop: 6, fontSize: 'var(--text-body-s)', lineHeight: 1.5, color: 'var(--text-muted)' }}>{card.description}</div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
