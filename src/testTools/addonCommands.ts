/**
 * The test addon's slash commands, for the cheat-sheet on the Loot Logger Monitor. The addon's own
 * `/gtloottest help` is the source of truth; addonCommands.test.ts fails if a command here is missing from
 * scripts/test-addon/test-extras.lua (or the other way round), so the two can't drift apart.
 */
export interface AddonCommand {
  /** What you type after /gtloottest. */
  command: string;
  /** What it does, in a sentence. */
  does: string;
  /** When to reach for it. */
  when: string;
}

export const ADDON_COMMANDS: AddonCommand[] = [
  { command: 'help', does: 'Lists every test command in chat.', when: 'Any time you forget one.' },
  { command: 'checklist', does: 'Shows or hides the on-screen checklist of what is still to be tested. It ticks itself where it can; click the (click) rows yourself.', when: 'Start of a session. Add "text" to print it in chat, or "reset" to clear the ticks.' },
  { command: 'selftest', does: 'Pushes a fake Need win through the real capture code and says PASS or FAIL, and why.', when: 'After logging in and after a /reload: proves capture works in the zone you are standing in.' },
  { command: 'debug', does: 'Zone, difficulty, group size, how the game says loot is handed out (a reading, not proof of whether rolls happen), chat and combat logging state. Saved to the addon data file.', when: 'Entering any new kind of content, or when nothing gets captured.' },
  { command: 'raid', does: "Captures everyone in the raid or party you're in right now (name, class, assigned role, online), and saves it for Guild Tools. It also does this by itself a few seconds after anyone joins or leaves. /reload afterwards so the app sees it.", when: "With your group formed, before splitting it into M+ groups: pick \"Your raid group\" in M+ Comp." },
  { command: 'roster', does: "Exports the whole guild roster: every member's name and realm, rank, level, class, public note, whether they're online, and how long since they were last online (never the officer note). /reload afterwards so the app sees it.", when: 'Before an import on the Guild Roster screen ("Import from addon"), so public notes and last-online dates are fresh.' },
  { command: 'capture', does: "Saves what this game client says about itself: the build and interface number, where you are and how the game names it, every difficulty id it knows, your saved raid lockouts, the loot method, the Encounter Journal's raids with their bosses (and loot for the newest tier and the three Forever raids), which game functions exist, and your guild and group. Add a label, like /gtloottest capture outside a raid. /reload afterwards so it is written to disk.", when: 'On a new game version or new content (World of Warcraft: Forever), before and after a raid opens, so the real names, ids and lockout rules can be read instead of guessed.' },
  { command: 'character', does: "Saves this character's own gear (each item with its item level, enchant and gems), level, race and guild under its whole name. Only the character you are logged in as can be read this way. /reload afterwards so it is written to disk.", when: 'On World of Warcraft: Forever, where the official character lookup does not work yet: run it on each character you want to be looked up, then use scripts/forever-lookup.cjs.' },
  { command: 'raidgear', does: "Inspects everyone in your party or raid who is within about 28 yards, one at a time, and saves their gear, level and class under their whole name. It also says who it could not read and why: offline, out of range, cannot be inspected, or no response. You are read directly. /reload afterwards so it is written to disk.", when: 'On World of Warcraft: Forever with the group gathered, at the start of a raid or dungeon run, so the lookup has the whole group\'s gear without each person running the addon. Whether Forever answers inspects the way retail does is not confirmed yet.' },
  { command: 'calendar', does: "Reads the next 14 days of in-game calendar events and everyone's sign-up status, and saves it for Guild Tools (it also does this quietly a few seconds after login). /reload afterwards so the app sees it.", when: "Before building M+ groups for an event: M+ Comp's Event picker uses it." },
  { command: 'drops', does: "Asks the game's own loot history (the source of drop IDs) what it knows, and saves the answer.", when: 'When wins are captured but carry no drop ID.' },
  { command: 'lootlines', does: 'The raw loot text the game handed the addon, and whether each line would be captured. Add a number for more lines.', when: 'After a drop the Monitor did not show: it says whether the game sent it at all.' },
  { command: 'sync', does: 'Reloads the UI now, which is what makes WoW write your loot to disk so Guild Tools sees it. A "Loot ready: click to sync" button appears by itself after loot, when it is quiet and you are out of combat. /gtloottest syncoff hides that button.', when: 'After a boss, between pulls. One click instead of typing /reload.' },
  { command: 'synctest', does: 'Pretends another officer just synced the loot you have pending, so you can see your sync button close without a second officer running the addon.', when: 'To check the "button closes for everyone else" behaviour on your own.' },
  { command: 'flushtest', does: 'Tries four ways to make WoW write the chat log file without a reload (logging off and on, the /chatlog command, a longer pause), 20 seconds apart, and saves the exact time of each step.', when: 'While we look for a way to capture loot live. Tell me when it finishes; I watch the file from outside.' },
  { command: 'last', does: 'The last Need wins the addon captured, and where each came from (zone, dungeon or raid, difficulty).', when: 'Right after a roll, to see what was recorded.' },
  { command: 'logmark', does: 'Sends a marker with SendAddonMessageLogged. In the first real test it did NOT appear in WoWChatLog.txt, so treat it as an experiment, not a way to prove logging.', when: 'Rarely.' },
  { command: 'track', does: 'Sets what is tracked: "all" (every kind of content, the default here) or "strict" (the real addon\'s rules).', when: 'Comparing what the real addon would have recorded.' },
  { command: 'check', does: 'Ticks a manual checklist item by name: app_sync, once or legacy.', when: 'If you would rather type than click.' },
];
