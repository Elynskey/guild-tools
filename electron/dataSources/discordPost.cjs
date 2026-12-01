// Posts and edits messages in the CRD Discord server -- pure REST calls with the bot
// token, no Gateway connection (that's bot.cjs's job, a separate always-on process that
// only exists on the API proxy, for handling button/modal interactions). This file runs
// in both the Electron app's local fallback (posting straight from DISCORD_BOT_TOKEN in
// .env, same branch-don't-rewrite pattern as everything else in this pipeline) and on
// the proxy, where it's what the shared craft-request/loot/signup routes actually call.
//
// Supersedes the earlier discordNotify.cjs foundation (plain-text-only, never wired to
// anything) -- this version also carries embeds/components so a posted message can
// include the interactive buttons the raid-signups feature needs.

function botHeaders() {
  return { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' };
}

// @everyone and @here never ping, whatever a post's text says. Officers write announcement
// text and it gets posted as-is, so a stray "@everyone" would notify the whole server;
// user and role mentions still work (officers do ping a role deliberately). A caller that
// truly wants different behavior can pass its own allowed_mentions.
const SAFE_ALLOWED_MENTIONS = { parse: ['users', 'roles'] };

function withSafeMentions(body) {
  return { ...body, allowed_mentions: body.allowed_mentions ?? SAFE_ALLOWED_MENTIONS };
}

const MAX_RATE_LIMIT_ATTEMPTS = 4;
const MAX_RATE_LIMIT_WAIT_MS = 10_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assertConfigured() {
  if (!process.env.DISCORD_BOT_TOKEN) {
    throw new Error('Discord posting isn\'t configured (DISCORD_BOT_TOKEN missing).');
  }
}

/**
 * @param {string} channelId
 * @param {{content?: string, embeds?: object[], components?: object[]}} body
 */
async function postMessage(channelId, body) {
  assertConfigured();
  if (!channelId) throw new Error('No Discord channel configured for this post.');
  // A burst of wins after a kill can hit Discord's rate limit (429). Discord rejected the message
  // without posting it, so waiting the time it asks for and sending again cannot double-post.
  // Auto-post never retries a failed batch later, so without this a rate-limited win is lost.
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: 'POST',
      headers: botHeaders(),
      body: JSON.stringify(withSafeMentions(body)),
    });
    if (res.ok) return res.json();
    if (res.status === 429 && attempt < MAX_RATE_LIMIT_ATTEMPTS) {
      const retryAfter = Number((await res.json().catch(() => ({}))).retry_after ?? res.headers.get('retry-after'));
      await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000, MAX_RATE_LIMIT_WAIT_MS));
      continue;
    }
    throw await postFailedError(res, channelId);
  }
}

/** Keeps Discord's own status/code on the error and adds a sentence an officer can act on, since the app shows it as-is. */
async function postFailedError(res, channelId) {
  const detail = await res.json().catch(() => ({}));
  const err = new Error(`Discord message post failed: ${res.status} ${res.statusText}${detail.code ? ` (code ${detail.code})` : ''}`);
  err.status = res.status;
  err.discordCode = detail.code ?? null;
  err.channelId = channelId;
  if (res.status === 403) {
    err.userMessage = "Discord refused the post: the Guild Tools bot doesn't have permission to send messages in that channel. In Discord, edit the channel's permissions and allow the Guild Tools role to View Channel, Send Messages and Embed Links, then try again.";
  } else if (res.status === 404) {
    err.userMessage = "Discord couldn't find that channel -- it may have been deleted. Pick the channel again in Settings, then try again.";
  } else {
    err.userMessage = `Discord didn't accept the post (${res.status} ${res.statusText}). Try again in a minute; if it keeps failing, ask Ethan to check the proxy logs.`;
  }
  return err;
}

/**
 * @param {string} channelId
 * @param {string} messageId
 * @param {{content?: string, embeds?: object[], components?: object[]}} body
 */
async function editMessage(channelId, messageId, body) {
  assertConfigured();
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${messageId}`, {
    method: 'PATCH',
    headers: botHeaders(),
    body: JSON.stringify(withSafeMentions(body)),
  });
  if (!res.ok) throw new Error(`Discord message edit failed: ${res.status} ${res.statusText}`);
  return res.json();
}

// Opens (or reuses) a DM channel with a specific user and sends a message there --
// same two-call REST flow Discord always requires for DMs (there's no "send DM
// directly" endpoint; you get/create the DM channel first, then post to it like any
// other channel). Only works for a user who shares a server with this bot and hasn't
// blocked it -- true for an officer using this app, since the bot is already in every
// server this app cares about.
async function sendDirectMessage(userId, body) {
  assertConfigured();
  if (!userId) throw new Error('No Discord user ID configured to send this to.');
  const channelRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
    method: 'POST',
    headers: botHeaders(),
    body: JSON.stringify({ recipient_id: userId }),
  });
  if (!channelRes.ok) throw new Error(`Discord DM channel open failed: ${channelRes.status} ${channelRes.statusText}`);
  const channel = await channelRes.json();
  return postMessage(channel.id, body);
}

module.exports = { postMessage, editMessage, sendDirectMessage, withSafeMentions, SAFE_ALLOWED_MENTIONS };
