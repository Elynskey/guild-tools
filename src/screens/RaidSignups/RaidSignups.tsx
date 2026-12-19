import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Select } from '../../design-system/Select';
import { Input } from '../../design-system/Input';
import { Button } from '../../design-system/Button';
import { Dialog } from '../../design-system/Dialog';
import { Tabs } from '../../design-system/Tabs';
import { Badge } from '../../design-system/Badge';
import { Toast } from '../../design-system/Toast';
import { useRaidSignups } from './useRaidSignups';
import { backupRank, backupsInOrder } from './backupOrder';
import { channelIdError } from './channelId';
import { specIcon, specIconFallback } from '../../scoring/specIcons';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { RefreshButton } from '../shared/RefreshButton';
import { LoadError } from '../shared/LoadError';
import { RefreshError } from '../shared/RefreshError';
import type { AssignmentTier, RaidRole, TeamType } from '../../electron';

const ROLE_LABEL: Record<RaidRole, string> = { tank: 'Tank', healer: 'Healer', dps: 'DPS' };
const TEAM_LABEL: Record<TeamType, string> = { heroic: 'Heroic Progression', alt: 'Alt Raid' };

/** One square icon per spec (a flex signup like Arms/Fury shows both), matching the same WoW icon set + fallback RosterRow already uses. */
function SpecIcons({ specs, wowClass }: { specs: string[]; wowClass: string }) {
  return (
    <div style={{ display: 'flex', gap: 3, flex: 'none' }}>
      {specs.map((spec) => (
        <img
          key={spec}
          src={specIcon(spec, wowClass)}
          alt={`${spec} ${wowClass}`}
          title={`${spec} ${wowClass}`}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = specIconFallback;
          }}
          style={{ width: 20, height: 20, borderRadius: 2, border: '1px solid var(--border-hairline)', boxShadow: 'var(--shadow-1)', objectFit: 'cover' }}
        />
      ))}
    </div>
  );
}

function CompStat({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 64 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-title-m)', color: 'var(--text-strong)' }}>{value}</div>
      <div style={{ fontSize: 'var(--text-micro)', letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-faint)' }}>{label}</div>
    </div>
  );
}

function CreateDialog({
  onClose,
  onCreate,
  creating,
  createError,
}: {
  onClose: () => void;
  onCreate: (raidName: string, teamType: TeamType, signupText: string, channelId: string) => Promise<boolean>;
  creating: boolean;
  createError: string | null;
}) {
  const [raidName, setRaidName] = useState('');
  const [teamType, setTeamType] = useState<TeamType>('heroic');
  const [signupText, setSignupText] = useState('');
  const [channelId, setChannelId] = useState('');

  // Stays open on failure (createError renders below) so the officer sees what went
  // wrong and can retry -- only closes once the post actually succeeded.
  const channelProblem = channelIdError(channelId);
  const submit = () => {
    void onCreate(raidName.trim(), teamType, signupText.trim(), channelId.trim()).then((ok) => {
      if (ok) onClose();
    });
  };

  return (
    <Dialog
      title="New raid signup"
      eyebrow="Post to Discord"
      onClose={onClose}
      footer={
        <Button variant="primary" disabled={!raidName.trim() || !!channelProblem || creating} onClick={submit}>
          {creating ? 'Posting…' : 'Post to Discord'}
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Input label="Raid name" placeholder="e.g. The Venomous Abyss — Season 1" value={raidName} onChange={(e) => setRaidName(e.target.value)} autoFocus />
        <Select label="Team" value={teamType} onChange={(e) => setTeamType(e.target.value as TeamType)} options={[{ value: 'heroic', label: 'Heroic Progression' }, { value: 'alt', label: 'Alt Raid' }]} />
        <Input
          label="Discord channel (optional)"
          placeholder="Channel ID -- blank uses the raid signups channel from Settings"
          value={channelId}
          onChange={(e) => setChannelId(e.target.value)}
          error={channelProblem ?? undefined}
          hint="Posts this signup, its role buttons and its final roster in that channel. Right-click the channel in Discord (Developer Mode on) and choose Copy Channel ID."
        />
        <Input multiline label="Signup announcement" placeholder="What raiders should know before signing up" value={signupText} onChange={(e) => setSignupText(e.target.value)} />
        {createError && <Toast tone="danger" title="Couldn't post" message={createError} />}
      </div>
    </Dialog>
  );
}

export function RaidSignups() {
  const rs = useRaidSignups();
  const [role, setRole] = useState<RaidRole>('tank');
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 6, backgroundColor: 'rgba(18,16,12,.92)', backdropFilter: 'var(--blur-panel)', borderBottom: '1px solid var(--border-soft)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {/* Crest repeats the title link for pointer users; hidden from keyboard and screen readers so the help button isn't nested in a link. */}
            <Link to="/" tabIndex={-1} aria-hidden="true" style={{ display: 'flex', borderBottom: 'none' }}>
              <Crest size={42} />
            </Link>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.06em', color: 'var(--text-strong)', lineHeight: 1.1 }}>
                <Link to="/" title="Back to Guild Tools" style={{ color: 'inherit', borderBottom: 'none' }}>
                  Raid Signups
                </Link>
                <HelpTooltip text="Post Heroic Progression and Alt Raid signups to Discord for the season, assign primaries and put the backups in call-up order by hand, then post the final roster." />
              </div>
            </div>
          </div>
          <div style={{ flex: 1 }} />
          {rs.posts.length > 0 && (
            <Select
              label="Signup post"
              value={rs.selected?.id ?? ''}
              onChange={(e) => rs.setSelectedId(e.target.value)}
              options={rs.posts.map((p) => ({ value: p.id, label: `${p.raidName} — ${TEAM_LABEL[p.teamType]}` }))}
              style={{ minWidth: 240 }}
            />
          )}
          {rs.available && <RefreshButton onRefresh={rs.refresh} refreshing={rs.loadingPosts} />}
          <Button iconLeft="plus" onClick={() => setShowCreate(true)}>
            New
          </Button>
        </div>
      </header>

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        {rs.loadError && rs.hasData && <RefreshError message="Couldn't refresh raid signups." detail={rs.loadErrorDetail} onRetry={rs.refresh} retrying={rs.loadingPosts} />}
        {!rs.available ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            Raid signups require the desktop app.
          </div>
        ) : rs.loadError && !rs.hasData ? (
          <LoadError message={rs.loadError} detail={rs.loadErrorDetail} onRetry={rs.refresh} retrying={rs.loadingPosts} />
        ) : rs.loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
        ) : !rs.selected ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            No signup posts yet -- click "New" to post one to Discord.
          </div>
        ) : (
          <>
            <div className="crd-card" style={{ padding: '20px 24px', marginBottom: 20 }}>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                {TEAM_LABEL[rs.selected.teamType]}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, color: 'var(--text-strong)', marginBottom: 6 }}>{rs.selected.raidName}</div>
              {rs.selected.signupText && <p style={{ margin: '0 0 8px', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', lineHeight: 1.6 }}>{rs.selected.signupText}</p>}
              {!rs.selected.discordMessageId && (
                <p style={{ margin: 0, fontSize: 'var(--text-micro)', color: 'var(--text-danger)' }}>
                  Not posted to Discord -- set a raid-signups channel in Settings, then create a new post.
                </p>
              )}
              {rs.selected.finalizedAt && <Badge tone="success">Roster posted {new Date(rs.selected.finalizedAt).toLocaleString()}</Badge>}
            </div>

            {rs.compSummary && (
              <div className="crd-card" style={{ padding: '18px 24px', marginBottom: 20 }}>
                <div className="crd-eyebrow" style={{ marginBottom: 14 }}>Raid composition — primary assignments</div>
                <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 16 }}>
                  <CompStat label="Tanks" value={rs.compSummary.tanks} />
                  <CompStat label="Healers" value={rs.compSummary.healers} />
                  <CompStat label="Melee" value={rs.compSummary.melee} />
                  <CompStat label="Ranged" value={rs.compSummary.ranged} />
                  {rs.compSummary.ambiguous.length > 0 && (
                    <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)', maxWidth: 260, paddingTop: 4 }}>
                      Can't tell melee from ranged (no spec recorded, or picked specs that don't agree): {rs.compSummary.ambiguous.join(', ')}
                    </div>
                  )}
                  {rs.compSummary.tanks + rs.compSummary.healers + rs.compSummary.dps === 0 && (
                    <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)', paddingTop: 4 }}>Assign someone Primary in a role below to see this fill in.</div>
                  )}
                </div>
                {rs.buffCoverage && rs.buffCoverage.length > 0 && (
                  <>
                    <div className="crd-eyebrow" style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                      Raid buffs
                      <HelpTooltip text="Coverage across everyone assigned Primary in any role -- a class can fill a gap even from a non-Primary-DPS role." />
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {rs.buffCoverage.map(({ tag, covered }) => (
                        <Badge key={tag} tone={covered ? 'success' : 'danger'}>
                          {covered ? '✓' : '✕'} {tag}
                        </Badge>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            <Tabs
              tabs={rs.roles.map((r) => ({ value: r, label: ROLE_LABEL[r], count: rs.selected!.signups.filter((s) => s.role === r).length }))}
              value={role}
              onChange={(v) => setRole(v as RaidRole)}
            />

            <div className="crd-card" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
              {rs.selected.signups.filter((s) => s.role === role).length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 'var(--text-body-s)' }}>No {ROLE_LABEL[role].toLowerCase()} signups yet.</div>
              ) : (
                rs.selected.signups
                  .filter((s) => s.role === role)
                  .map((s) => {
                    const raider = rs.matchRoster(s.characterName);
                    const utility = rs.utilityFor(rs.selected!, role, s.characterName);
                    const assignment = rs.selected!.assignments[role].find((a) => a.discordUserId === s.discordUserId);
                    return (
                      <div key={s.discordUserId} style={{ display: 'grid', gridTemplateColumns: '1fr 140px 1fr 200px', gap: 14, padding: '12px 20px', borderTop: '1px solid var(--border-hairline)', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 'var(--text-body-m)', fontWeight: 600, color: 'var(--text-strong)' }}>{s.characterName}</div>
                          <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>@{s.discordUsername}</div>
                        </div>
                        <div style={{ fontSize: 'var(--text-body-s)', color: raider ? 'var(--text-body)' : 'var(--text-faint)' }}>
                          {raider ? `${raider.perf}% perf` : 'Not on roster'}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {rs.classFor(s) && (
                            <>
                              {rs.specsFor(s)?.length ? <SpecIcons specs={rs.specsFor(s)!} wowClass={rs.classFor(s)!} /> : null}
                              <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
                                {rs.specsFor(s)?.length ? `${rs.specsFor(s)!.join('/')} ${rs.classFor(s)}` : rs.classFor(s)}
                              </span>
                            </>
                          )}
                          {utility.map((tag) => (
                            <Badge key={tag} tone="gold">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {(['primary', 'backup'] as AssignmentTier[]).map((tier) => (
                            <Button
                              key={tier}
                              variant={assignment?.tier === tier ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() => rs.setAssignment(role, s.discordUserId, assignment?.tier === tier ? null : tier)}
                            >
                              {tier === 'primary' ? 'Primary' : assignment?.tier === 'backup' ? `Backup #${backupRank(rs.selected!.assignments[role], s.discordUserId)}` : 'Backup'}
                            </Button>
                          ))}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            {backupsInOrder(rs.selected.assignments[role]).length > 0 && (
              <div className="crd-card" style={{ marginTop: 16, padding: '16px 20px' }}>
                <div className="crd-eyebrow" style={{ marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {ROLE_LABEL[role]} backup order
                  <HelpTooltip text="The season's call-up order. When a primary can't make it, ask the first backup first, then the next. Someone newly marked Backup goes to the end of the line." />
                </div>
                <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)', marginBottom: 10 }}>First in the list is asked first. Use the arrows to reorder.</div>
                {backupsInOrder(rs.selected.assignments[role]).map((a, i, all) => {
                  const signup = rs.selected!.signups.find((x) => x.discordUserId === a.discordUserId);
                  return (
                    <div key={a.discordUserId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: i === 0 ? 'none' : '1px solid var(--border-hairline)' }}>
                      <div style={{ width: 28, fontFamily: 'var(--font-mono)', color: 'var(--text-gold)' }}>#{i + 1}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-strong)' }}>{signup?.characterName ?? a.discordUserId}</span>
                        {signup && rs.classFor(signup) && <span style={{ marginLeft: 8, fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>{rs.specsFor(signup)?.length ? `${rs.specsFor(signup)!.join('/')} ${rs.classFor(signup)}` : rs.classFor(signup)}</span>}
                      </div>
                      <Button variant="secondary" size="sm" iconLeft="chevron-up" disabled={i === 0} aria-label={`Move ${signup?.characterName ?? 'backup'} earlier`} title="Move earlier" onClick={() => rs.moveBackup(role, a.discordUserId, 'up')} />
                      <Button variant="secondary" size="sm" iconLeft="chevron-down" disabled={i === all.length - 1} aria-label={`Move ${signup?.characterName ?? 'backup'} later`} title="Move later" onClick={() => rs.moveBackup(role, a.discordUserId, 'down')} />
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
              <Button onClick={rs.finalize} disabled={rs.finalizing || !!rs.selected.finalizedAt} iconLeft="send">
                {rs.finalizing ? 'Posting…' : rs.selected.finalizedAt ? 'Roster already posted' : 'Post final roster to Discord'}
              </Button>
              {rs.finalizeError && <Toast tone="danger" title="Couldn't post the final roster" message={rs.finalizeError} />}
              {rs.assignmentError && <Toast tone="danger" title="Couldn't save assignment" message={rs.assignmentError} />}
            </div>
          </>
        )}
      </div>

      {showCreate && <CreateDialog onClose={() => setShowCreate(false)} creating={rs.creating} createError={rs.createError} onCreate={rs.create} />}
    </div>
  );
}
