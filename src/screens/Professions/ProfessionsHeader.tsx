import { PageIntro } from '../../shared/PageIntro';
import { Tabs } from '../../design-system/Tabs';
import { RefreshButton } from '../shared/RefreshButton';
import { isGatheringProfession } from '../../professions/professionCatalog';
import type { MemberProfessions } from '../../professions/types';
import type { ProfessionsTab } from './Professions';

interface ProfessionsHeaderProps {
  members: MemberProfessions[];
  freshness: string;
  freshnessJustSynced: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  tab: ProfessionsTab;
  onTabChange: (tab: ProfessionsTab) => void;
  openRequestCount: number;
}

function StatCell({ value, label, gold = false, last = false }: { value: number; label: string; gold?: boolean; last?: boolean }) {
  return (
    <div style={{ padding: '8px 16px', display: 'flex', flexDirection: 'column-reverse', gap: 1, borderRight: last ? 'none' : '1px solid var(--border)' }}>
      <dt style={{ fontSize: 'var(--text-label)', color: 'var(--text-secondary)' }}>{label}</dt>
      <dd style={{ margin: 0, fontFamily: 'var(--font-mono)', fontSize: 19, color: gold ? 'var(--text-gold)' : 'var(--text-strong)', lineHeight: 1 }}>{value}</dd>
    </div>
  );
}

export function ProfessionsHeader({ members, freshness, freshnessJustSynced, refreshing, onRefresh, tab, onTabChange, openRequestCount }: ProfessionsHeaderProps) {
  const characterCount = members.reduce((n, m) => n + m.characters.length, 0);
  const crafterCount = members.reduce((n, m) => n + m.characters.filter((c) => c.professions.some((p) => !isGatheringProfession(p.profession))).length, 0);

  return (
    <PageIntro
      title="Professions"
      description="Who can craft what, skill and recipe knowledge across the guild, and open crafting requests."
      actions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-label)', color: 'var(--text-muted)' }}>
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: 'var(--ok)' }} />
            <span>{freshnessJustSynced ? 'Synced just now · Blizzard API' : freshness}</span>
          </div>
          <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
        </div>
      }
    >
      <dl style={{ display: 'inline-flex', margin: '0 0 var(--space-4)', border: '1px solid var(--border)', borderRadius: 5, background: 'var(--surface)' }}>
        <StatCell value={members.length} label="Active members" />
        <StatCell value={characterCount} label="Characters" />
        <StatCell value={crafterCount} label="Crafters" gold last />
      </dl>
      <Tabs
        tabs={[
          { value: 'directory', label: 'Member directory', count: members.length },
          { value: 'coverage', label: 'Coverage & reports' },
          { value: 'requests', label: 'Crafting requests', count: openRequestCount },
        ]}
        value={tab}
        onChange={(v) => onTabChange(v as ProfessionsTab)}
      />
    </PageIntro>
  );
}
