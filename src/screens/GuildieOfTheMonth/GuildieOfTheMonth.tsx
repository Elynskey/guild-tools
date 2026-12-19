import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Select } from '../../design-system/Select';
import { Input } from '../../design-system/Input';
import { Button } from '../../design-system/Button';
import { Dialog } from '../../design-system/Dialog';
import { Badge } from '../../design-system/Badge';
import { Toast } from '../../design-system/Toast';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { RefreshButton } from '../shared/RefreshButton';
import { LoadError } from '../shared/LoadError';
import { RefreshError } from '../shared/RefreshError';
import { useGuildieOfTheMonth } from './useGuildieOfTheMonth';
import { useAuth } from '../../shared/useAuth';

function formatMonth(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function CreateDialog({
  onClose,
  onCreate,
  creating,
  createError,
}: {
  onClose: () => void;
  onCreate: (introText: string) => Promise<boolean>;
  creating: boolean;
  createError: string | null;
}) {
  const [introText, setIntroText] = useState('');

  // Stays open on failure (createError renders below) so the officer sees what went
  // wrong and can retry -- only closes once the post actually succeeded.
  const submit = () => {
    void onCreate(introText.trim()).then((ok) => {
      if (ok) onClose();
    });
  };

  return (
    <Dialog
      title="Open this month's vote"
      eyebrow="Post to Discord"
      onClose={onClose}
      footer={
        <Button variant="primary" disabled={!introText.trim() || creating} onClick={submit}>
          {creating ? 'Posting…' : 'Post to Discord'}
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Input
          multiline
          label="Voting announcement"
          placeholder="Write the post exactly as it should appear in Discord -- it'll go out with a Vote button underneath."
          value={introText}
          onChange={(e) => setIntroText(e.target.value)}
          autoFocus
        />
        {createError && <Toast tone="danger" title="Couldn't post" message={createError} />}
      </div>
    </Dialog>
  );
}

export function GuildieOfTheMonth() {
  const g = useGuildieOfTheMonth();
  const auth = useAuth();
  const [showCreate, setShowCreate] = useState(false);
  const [announceText, setAnnounceText] = useState('');
  const [reminderText, setReminderText] = useState('');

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
                  Guildie of the Month
                </Link>
                <HelpTooltip text="Open this month's vote, watch the tally live, and announce the winner to Discord." />
              </div>
            </div>
          </div>
          <div style={{ flex: 1 }} />
          {g.posts.length > 0 && (
            <Select
              label="Month"
              value={g.selected?.id ?? ''}
              onChange={(e) => g.setSelectedId(e.target.value)}
              options={g.posts.map((p) => ({ value: p.id, label: formatMonth(p.month) }))}
              style={{ minWidth: 200 }}
            />
          )}
          {g.available && <RefreshButton onRefresh={g.refresh} refreshing={g.loadingPosts} />}
          <Button iconLeft="plus" onClick={() => setShowCreate(true)}>
            New
          </Button>
        </div>
      </header>

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        {g.loadError && g.hasData && <RefreshError message="Couldn't refresh Guildie of the Month votes." detail={g.loadErrorDetail} onRetry={g.refresh} retrying={g.loadingPosts} />}
        {!g.available ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            Guildie of the Month requires the desktop app.
          </div>
        ) : g.loadError && !g.hasData ? (
          <LoadError message={g.loadError} detail={g.loadErrorDetail} onRetry={g.refresh} retrying={g.loadingPosts} />
        ) : g.loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
        ) : !g.selected ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            No vote open yet -- click "New" to post one to Discord.
          </div>
        ) : (
          <>
            <div className="crd-card" style={{ padding: '20px 24px', marginBottom: 20 }}>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                {formatMonth(g.selected.month)}
              </div>
              <p style={{ margin: '0 0 8px', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{g.selected.introText}</p>
              {!g.selected.discordMessageId && (
                <p style={{ margin: 0, fontSize: 'var(--text-micro)', color: 'var(--text-danger)' }}>
                  {g.selected.discordChannelId
                    ? 'Not posted to Discord -- create a new post; if it fails, the error explains why.'
                    : 'Not posted to Discord -- set a Guildie of the Month channel in Settings, then create a new post.'}
                </p>
              )}
              {g.selected.closedAt && g.selected.winnerUsername && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Badge tone="success">Winner: {g.selected.winnerUsername}</Badge>
                  {g.selected.winnerTieBrokeAmong && (
                    <p style={{ margin: 0, fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>
                      Tied with {g.selected.winnerTieBrokeAmong.filter((t) => t.id !== g.selected!.winnerId).map((t) => t.username).join(', ')} --{' '}
                      {g.selected.winnerChosenBy ? `${g.selected.winnerChosenBy.split('#')[0]} chose ${g.selected.winnerUsername}.` : `${g.selected.winnerUsername} was picked at random.`}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="crd-card" style={{ marginBottom: 20, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)', fontWeight: 600, color: 'var(--text-strong)' }}>
                Tally
              </div>
              {g.selectedTally.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 'var(--text-body-s)' }}>No votes yet.</div>
              ) : (
                g.selectedTally.map((t) => (
                  <div key={t.nomineeId} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 20px', borderTop: '1px solid var(--border-hairline)' }}>
                    <span style={{ fontSize: 'var(--text-body-m)', color: 'var(--text-strong)' }}>{t.nomineeUsername}</span>
                    <span style={{ fontSize: 'var(--text-body-m)', color: 'var(--text-muted)' }}>{t.count}</span>
                  </div>
                ))
              )}
            </div>

            <div className="crd-card" style={{ marginBottom: 20, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)', fontWeight: 600, color: 'var(--text-strong)' }}>
                Who voted for who
              </div>
              {g.selected.votes.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 'var(--text-body-s)' }}>No votes yet.</div>
              ) : (
                g.selected.votes.map((v) => (
                  <div key={v.voterId} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 20px', borderTop: '1px solid var(--border-hairline)' }}>
                    <span style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-body)' }}>{v.voterUsername}</span>
                    <span style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-faint)' }}>voted for</span>
                    <span style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-strong)' }}>{v.nomineeUsername}</span>
                  </div>
                ))
              )}
            </div>

            {!g.selected.closedAt && !g.selected.tieBreakPending && (
              <div className="crd-card" style={{ marginBottom: 20, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="crd-eyebrow" style={{ color: 'var(--text-gold)' }}>
                  Remind voters
                </div>
                <Input
                  multiline
                  label="Write a reminder -- it'll post exactly as written"
                  placeholder="Don't forget to vote for Guildie of the Month! Click Vote on the post above."
                  value={reminderText}
                  onChange={(e) => setReminderText(e.target.value)}
                />
                <Button
                  variant="secondary"
                  onClick={() => {
                    g.sendReminder(reminderText.trim());
                    setReminderText('');
                  }}
                  disabled={!reminderText.trim() || g.reminding}
                  iconLeft="bell"
                >
                  {g.reminding ? 'Posting…' : 'Post reminder to Discord'}
                </Button>
                {g.remindError && <Toast tone="danger" title="Couldn't post reminder" message={g.remindError} />}
              </div>
            )}

            {g.selected.tieBreakPending ? (
              <div className="crd-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14, borderColor: 'rgba(192,144,47,.5)' }}>
                <div className="crd-eyebrow" style={{ color: 'var(--text-gold)' }}>
                  It's a tie -- an officer decides
                </div>
                <p style={{ margin: 0, fontSize: 'var(--text-body-s)', color: 'var(--text-body)', lineHeight: 1.6 }}>
                  Voting is closed and {g.selected.tiedNominees?.length ?? 0} nominees tied for first with {g.selectedTally[0]?.count ?? 0} vote{g.selectedTally[0]?.count === 1 ? '' : 's'} each. Pick who is Guildie of the Month.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {(g.selected.tiedNominees ?? []).map((n) => (
                    <Button key={n.id} onClick={() => g.chooseTieWinner(n.id)} disabled={g.choosingTie} iconLeft="check">
                      {g.choosingTie ? 'Saving…' : `Choose ${n.username}`}
                    </Button>
                  ))}
                </div>
                {g.tieError && <Toast tone="danger" title="Couldn't lock in the winner" message={g.tieError} />}
              </div>
            ) : !g.selected.closedAt ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Button onClick={g.closeVoting} disabled={g.closing || g.selected.votes.length === 0} iconLeft="check">
                    {g.closing ? 'Closing…' : 'Close voting'}
                  </Button>
                  <HelpTooltip text="Locks in the winner from the current tally. If two or more nominees tie for first, voting still closes and an officer chooses the winner from those who tied." />
                </div>
                {g.closeError && <Toast tone="danger" title="Couldn't close voting" message={g.closeError} />}
              </div>
            ) : !g.selected.winnerAnnounceMessageId ? (
              <div className="crd-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="crd-eyebrow" style={{ color: 'var(--text-gold)' }}>
                  Winner announcement
                </div>
                <Input
                  multiline
                  label="Write it yourself -- it'll post exactly as written"
                  placeholder={`MAKE SOME NOISE FOR ${g.selected.winnerUsername?.toUpperCase()} -- OUR GUILDIE OF THE MONTH!`}
                  value={announceText}
                  onChange={(e) => setAnnounceText(e.target.value)}
                />
                <Button
                  onClick={() => {
                    g.announceWinner(announceText.trim());
                    setAnnounceText('');
                  }}
                  disabled={!announceText.trim() || g.announcing}
                  iconLeft="send"
                >
                  {g.announcing ? 'Posting…' : 'Post to Discord'}
                </Button>
                {g.announceError && <Toast tone="danger" title="Couldn't post announcement" message={g.announceError} />}
              </div>
            ) : (
              <Badge tone="success">Announced to Discord</Badge>
            )}
          </>
        )}
      </div>

      {showCreate && <CreateDialog onClose={() => setShowCreate(false)} creating={g.creating} createError={g.createError} onCreate={(introText) => g.create(auth.displayName, introText)} />}
    </div>
  );
}
