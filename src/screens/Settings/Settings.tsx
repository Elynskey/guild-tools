import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Input } from '../../design-system/Input';
import { Button } from '../../design-system/Button';
import { Toast } from '../../design-system/Toast';
import { Icon } from '../../design-system/Icon';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { Switch } from '../../design-system/Switch';
import { BossIcon } from '../../raid/BossIcon';
import { TIER_BOSS_NAMES } from '../../raid/bossIcons';
import { useSettings } from './useSettings';
import { LoadError } from '../shared/LoadError';

export function Settings() {
  const { settings, loading, loadError, loadErrorDetail, retry, retrying, saving, savedAt, saveError, save, available } = useSettings();
  const [draft, setDraft] = useState(settings);
  const [dirty, setDirty] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(settings);
  }, [settings, dirty]);

  useEffect(() => {
    // No invite link just hides the invite section.
    if (window.electronAPI) void window.electronAPI.getDiscordInviteUrl().then(setInviteUrl).catch(() => {});
  }, []);

  const copyInvite = () => {
    if (!inviteUrl || !window.electronAPI) return;
    void window.electronAPI.copyToClipboard(inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const field = (key: 'raidSignupsChannelId' | 'lootLogChannelId' | 'gotmChannelId' | 'testRaidSignupsChannelId' | 'testGotmChannelId' | 'testLootLogChannelId', value: string) => {
    setDraft({ ...draft, [key]: value });
    setDirty(true);
  };

  const setAutoPostLoot = (value: boolean) => {
    setDraft({ ...draft, autoPostLoot: value });
    setDirty(true);
  };

  const setGateField = (key: 'rio' | 'ilvl', value: string) => {
    const num = Number(value);
    setDraft({ ...draft, gates: { ...draft.gates, [key]: Number.isFinite(num) ? num : draft.gates[key] } });
    setDirty(true);
  };

  const setMinDps = (value: string) => {
    const num = Number(value);
    setDraft({ ...draft, minDps: Number.isFinite(num) ? num : draft.minDps });
    setDirty(true);
  };

  const toggleBossExclusion = (boss: string) => {
    const excluded = draft.excludedBossesFromDps.includes(boss) ? draft.excludedBossesFromDps.filter((b) => b !== boss) : [...draft.excludedBossesFromDps, boss];
    setDraft({ ...draft, excludedBossesFromDps: excluded });
    setDirty(true);
  };

  const submit = () => {
    save(draft).then((ok) => {
      if (ok) setDirty(false);
    });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 6, backgroundColor: 'rgba(18,16,12,.92)', backdropFilter: 'var(--blur-panel)', borderBottom: '1px solid var(--border-soft)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {/* Crest repeats the title link for pointer users; hidden from keyboard and screen readers so the help button isn't nested in a link. */}
            <Link to="/" tabIndex={-1} aria-hidden="true" style={{ display: 'flex', borderBottom: 'none' }}>
              <Crest size={42} />
            </Link>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.06em', color: 'var(--text-strong)', lineHeight: 1.1 }}>
                <Link to="/" title="Back to Guild Tools" style={{ color: 'inherit', borderBottom: 'none' }}>
                  Settings
                </Link>
                <HelpTooltip text="Discord channel IDs, this tier's gates and DPS bar, and the Discord bot invite -- everything an officer configures without needing a code change and a new release." />
              </div>
            </div>
          </div>
        </div>
      </header>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: 32 }}>
        {!available ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            Settings require the desktop app -- nothing to configure in a browser preview.
          </div>
        ) : loadError ? (
          <LoadError message={loadError} detail={loadErrorDetail} onRetry={retry} retrying={retrying} />
        ) : loading ? null : (
          <div className="crd-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                Discord channel IDs
              </div>
              <p style={{ margin: 0, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                Right-click a channel in Discord (Developer Mode on) and "Copy Channel ID." Everything else the bot
                needs lives server-side.
              </p>
            </div>

            <Input
              label="Default raid signups channel"
              placeholder="Channel ID"
              value={draft.raidSignupsChannelId}
              onChange={(e) => field('raidSignupsChannelId', e.target.value)}
            />
            <Input
              label="Loot log channel"
              placeholder="Channel ID"
              value={draft.lootLogChannelId}
              onChange={(e) => field('lootLogChannelId', e.target.value)}
            />
            <Input
              label="Guildie of the Month channel"
              placeholder="Channel ID"
              value={draft.gotmChannelId}
              onChange={(e) => field('gotmChannelId', e.target.value)}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <Switch checked={draft.autoPostLoot} onChange={setAutoPostLoot} aria-label="Auto-post new wins to Discord" />
                <span style={{ fontWeight: 600, color: 'var(--text-strong)', fontSize: 'var(--text-body-s)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  Auto-post new wins to Discord
                  <HelpTooltip text="Posts each Need win to the loot channel on its own, one message per boss headed by the difficulty. Never posts wins it can't tie to this tier's boss and a Normal/Heroic kill, wins older than 6 hours, or the same win twice." />
                </span>
              </div>
              <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)', lineHeight: 1.5 }}>
                On by default and shared by every officer. A win posts within about 10 seconds of the roll while at least one officer's PC is running chat logging and combat logging (the combat log tells Guild Tools which boss you killed
                and the difficulty); otherwise it posts after the addon syncs (a /reload in game). Nothing posts until a loot log channel is set above. The "Post to Discord" button on Loot History works either way.
              </div>
            </div>

            <Button onClick={submit} disabled={saving || !dirty} iconLeft="check">
              {saving ? 'Saving…' : 'Save'}
            </Button>

            {!dirty && savedAt !== null && <Toast tone="success" title="Saved" />}
            {saveError && <Toast tone="danger" title="Couldn't save" message={saveError} />}
          </div>
        )}

        {available && !loading && (
          <div className="crd-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 18, marginTop: 20 }}>
            <div>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                Test-mode Discord channels
              </div>
              <p style={{ margin: 0, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                Only used by a "Guild Tools (Test)" install -- a normal install ignores these completely. Point at a
                staging server (e.g. CRD-TEST) so demos and testing never touch the real channels above.
              </p>
            </div>

            <Input
              label="Test raid signups channel"
              placeholder="Channel ID"
              value={draft.testRaidSignupsChannelId}
              onChange={(e) => field('testRaidSignupsChannelId', e.target.value)}
            />
            <Input
              label="Test Guildie of the Month channel"
              placeholder="Channel ID"
              value={draft.testGotmChannelId}
              onChange={(e) => field('testGotmChannelId', e.target.value)}
            />
            <Input
              label="Test loot log channel"
              placeholder="Channel ID"
              hint="Where a test build's loot posts go. A test build's loot log is also completely separate from the real one."
              value={draft.testLootLogChannelId}
              onChange={(e) => field('testLootLogChannelId', e.target.value)}
            />

            <Button onClick={submit} disabled={saving || !dirty} iconLeft="check">
              {saving ? 'Saving…' : 'Save'}
            </Button>

            {!dirty && savedAt !== null && <Toast tone="success" title="Saved" />}
            {saveError && <Toast tone="danger" title="Couldn't save" message={saveError} />}
          </div>
        )}

        {available && !loading && (
          <div className="crd-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 18, marginTop: 20 }}>
            <div>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                Raid info
              </div>
              <p style={{ margin: 0, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                This tier's minimum requirements -- used to gate the roster and score DPS on Raider Status. Update these here
                instead of needing a code change and a new release every time they move.
              </p>
            </div>

            <Input label="Raider.IO gate" type="number" value={String(draft.gates.rio)} onChange={(e) => setGateField('rio', e.target.value)} />
            <Input label="Item level gate" type="number" value={String(draft.gates.ilvl)} onChange={(e) => setGateField('ilvl', e.target.value)} />
            <Input label="Minimum DPS" type="number" value={String(draft.minDps)} onChange={(e) => setMinDps(e.target.value)} hint="Damage per second a DPS raider needs to clear 100% on the DPS check. Measured over the fight time they were alive -- time after a death is not counted against them, and a battle rez brings them back. This is lower than the 'active DPS' Guild Tools shows beside it on Pull Feedback (which also skips idle gaps), and close to what Warcraft Logs shows for someone who lived." />

            <Button onClick={submit} disabled={saving || !dirty} iconLeft="check">
              {saving ? 'Saving…' : 'Save'}
            </Button>

            {!dirty && savedAt !== null && <Toast tone="success" title="Saved" />}
            {saveError && <Toast tone="danger" title="Couldn't save" message={saveError} />}
          </div>
        )}

        {available && !loading && (
          <div className="crd-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 14, marginTop: 20 }}>
            <div>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                DPS check exclusions
              </div>
              <p style={{ margin: 0, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                Uncheck a boss to drop its kills from the DPS check tier-wide -- for a fight where raw damage isn't a fair
                measure. Deaths, gear, and healer/tank percentile are unaffected either way.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {TIER_BOSS_NAMES.map((boss) => {
                const included = !draft.excludedBossesFromDps.includes(boss);
                return (
                  // Same crd-choice/crd-choice__box classes Checkbox.tsx itself renders --
                  // built by hand here instead of using that component directly since it
                  // only supports a plain string label, not the boss icon alongside it.
                  <span
                    key={boss}
                    className="crd-choice"
                    role="checkbox"
                    aria-checked={included}
                    tabIndex={0}
                    onClick={() => toggleBossExclusion(boss)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        toggleBossExclusion(boss);
                      }
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}
                  >
                    <span className="crd-choice__box crd-choice__box--check" data-checked={included}>
                      {included && <Icon name="check" size={13} />}
                    </span>
                    <BossIcon boss={boss} size={20} />
                    {boss}
                  </span>
                );
              })}
            </div>

            <Button onClick={submit} disabled={saving || !dirty} iconLeft="check">
              {saving ? 'Saving…' : 'Save'}
            </Button>

            {!dirty && savedAt !== null && <Toast tone="success" title="Saved" />}
            {saveError && <Toast tone="danger" title="Couldn't save" message={saveError} />}
          </div>
        )}

        {available && !loading && inviteUrl && (
          <div className="crd-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 14, marginTop: 20 }}>
            <div>
              <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 4 }}>
                Discord bot
              </div>
              <p style={{ margin: 0, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                Adding the bot to the server needs "Manage Server" permission -- usually the GM. Send them this link.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Button variant="secondary" onClick={copyInvite} iconLeft={copied ? 'check' : 'copy'}>
                {copied ? 'Copied' : 'Copy invite link'}
              </Button>
              <Button variant="secondary" onClick={() => window.electronAPI?.openDiscordInvite()} iconLeft="external-link">
                Open
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
