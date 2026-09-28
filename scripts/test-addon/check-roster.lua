-- The TEST addon's guild roster export (/gtloottest roster) in a mocked WoW client: every member with rank,
-- class, public note and last-online; never the officer note; the cached roster when no update event comes.
local printed = {}
local function noop() end

local frames = {}
local frameMethods = {}
frameMethods.__index = function(t, k)
  return function() return t end
end
function CreateFrame()
  local f = setmetatable({ scripts = {}, shown = false, events = {} }, frameMethods)
  f.SetScript = function(self, name, fn) self.scripts[name] = fn end
  f.GetScript = function(self, name) return self.scripts[name] end
  f.Show = function(self) self.shown = true end
  f.Hide = function(self) self.shown = false end
  f.IsShown = function(self) return self.shown == true end
  f.RegisterEvent = function(self, ev) self.events[ev] = true end
  frames[#frames + 1] = f
  return f
end
UIParent = {}
DEFAULT_CHAT_FRAME = { AddMessage = function(_, m) printed[#printed + 1] = m end }
StaticPopupDialogs = {}
StaticPopup_Show = noop
GetTime = function() return 0 end
date = os.date
time = os.time
UnitName = function() return "Tester" end
UnitFullName = function() return "Tester", "ArgentDawn" end
GetUnitName = function() return "Tester-ArgentDawn" end
GetRealmName = function() return "Argent Dawn" end
IsInRaid = function() return false end
IsInGroup = function() return true end
C_Timer = { After = function(_, fn) fn() end }
C_LootHistory = nil
C_ToyBox = nil
Enum = nil

-- the zone the "player" is standing in, changed per scenario
local env = { inInstance = true, instanceType = "party", name = "Some Dungeon", difficultyID = 23 }
IsInInstance = function() return env.inInstance, env.instanceType end
GetInstanceInfo = function() return env.name, env.instanceType, env.difficultyID, "", 5, 0, false, 999 end
local DIFFICULTY_NAMES = { [14] = "Normal", [15] = "Heroic", [16] = "Mythic", [17] = "Raid Finder", [23] = "Mythic", [208] = "Delves" }
GetDifficultyInfo = function(id) return DIFFICULTY_NAMES[id] end
GetItemInfoInstant = function() return 25, "Weapon", "One-Handed Swords", "INVTYPE_WEAPON", 0, 2, 7 end
GetItemInfo = function() return "Worn Shortsword", nil, 1, 1, 1, "Weapon", "Swords", 1, "INVTYPE_WEAPON" end
INVTYPE_WEAPON = "One-Hand"

local state = false
C_ChatInfo = { IsLoggingChat = function() return state end }
LoggingChat = function(on) state = on end
SlashCmdList = {}
GuildToolsLootDB = nil
GuildToolsLootTestDB = nil


local function fire(event)
  for _, f in ipairs(frames) do
    if f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event) end
  end
end
local timers = {}
C_Timer = { After = function(_, fn) timers[#timers + 1] = fn end }
local inGuild = true
IsInGuild = function() return inGuild end
UnitFullName = function() return "Seff", "TheScryers" end
local requests = 0
C_GuildInfo = { GuildRoster = function() requests = requests + 1 end }

local OFFICER = "SECRET OFFICER NOTE"
local roster = {
  -- name, rankName, rankIndex, level, classDisplayName, zone, publicNote, officerNote, isOnline, status, class
  { "Seff-TheScryers", "Guild Officer", 0, 90, "Demon Hunter", "Dornogal", "Main", OFFICER, true, 0, "DEMONHUNTER" },
  { "Seffalt-ArgentDawn", "Member", 6, 80, "Priest", "Orgrimmar", "alt of Seff", OFFICER, false, 0, "PRIEST" },
  { "Quiet-Area52", "Initiate", 7, 10, "Mage", "", nil, OFFICER, false, 0, "MAGE" },
}
local lastOnline = { [2] = { 0, 2, 3, 4 }, [3] = { 1, 0, 0, 0 } }
local numMembers = 3
GetNumGuildMembers = function() return numMembers, 1 end
GetGuildRosterInfo = function(i) return table.unpack(roster[i]) end
GetGuildRosterLastOnline = function(i) if lastOnline[i] then return table.unpack(lastOnline[i]) end end

local ok, err = pcall(dofile, "addon-test/GuildToolsLootTest/GuildToolsLootTest.lua")
assert(ok, "load error: " .. tostring(err))
fire("ADDON_LOADED"); fire("PLAYER_LOGIN")
GuildToolsLootTestDB = GuildToolsLootTestDB or {}

local checks, failed = 0, 0
local function check(name, cond, detail)
  checks = checks + 1
  if not cond then failed = failed + 1 end
  print((cond and "ok   " or "FAIL ") .. name .. (detail and ("  | " .. detail) or ""))
end
local function contains(t, needle)
  for k, v in pairs(t) do
    if type(v) == "table" then if contains(v, needle) then return true end
    elseif v == needle or k == needle then return true end
  end
  return false
end
local function last() return printed[#printed] or "" end

local timersBefore = #timers
SlashCmdList["GUILDTOOLSLOOTTEST"]("roster")
check("asks the server for the roster", requests == 1)
fire("GUILD_ROSTER_UPDATE")
local exp = GuildToolsLootTestDB.rosterExport
check("saves every member", exp and #exp.members == 3)
check("saves the export time and who exported", exp and exp.exportedAt and exp.exportedBy == "Seff-TheScryers")
check("saves the game's own member counts", exp and exp.numTotal == 3 and exp.numOnline == 1)
local m1, m2, m3 = exp.members[1], exp.members[2], exp.members[3]
check("name with realm, rank index and name, level, class", m1.name == "Seff-TheScryers" and m1.rankIndex == 0 and m1.rankName == "Guild Officer" and m1.level == 90 and m1.class == "DEMONHUNTER")
check("online members have no last-online", m1.online == true and m1.lastOnline == nil)
check("public note and offline flag", m2.publicNote == "alt of Seff" and m2.online == false)
check("last online as years/months/days/hours", m2.lastOnline.years == 0 and m2.lastOnline.months == 2 and m2.lastOnline.days == 3 and m2.lastOnline.hours == 4)
check("a missing public note is saved as empty", m3.publicNote == "")
check("the officer note is nowhere in the saved data", not contains(GuildToolsLootTestDB, OFFICER))
check("no officer-note field exists", not contains(exp, "officerNote"))
check("tells you to /reload and import", last():find("Import from addon", 1, true) ~= nil, last())
for i = timersBefore + 1, #timers do timers[i]() end
check("the fallback timer does not export a second time", GuildToolsLootTestDB.rosterExport == exp)

-- Throttled request: no event arrives, the fallback exports the cached roster.
GuildToolsLootTestDB.rosterExport = nil
timersBefore = #timers
SlashCmdList["GUILDTOOLSLOOTTEST"]("roster")
for i = timersBefore + 1, #timers do timers[i]() end
check("exports the cached roster when no update event comes", GuildToolsLootTestDB.rosterExport and #GuildToolsLootTestDB.rosterExport.members == 3)

-- Roster never loads.
GuildToolsLootTestDB.rosterExport = nil
numMembers = 0
timersBefore = #timers
SlashCmdList["GUILDTOOLSLOOTTEST"]("roster")
for i = timersBefore + 1, #timers do timers[i]() end
check("says so when the roster never loads", GuildToolsLootTestDB.rosterExport == nil and last():find("didn't load", 1, true) ~= nil, last())

inGuild = false
SlashCmdList["GUILDTOOLSLOOTTEST"]("roster")
check("refuses outside a guild", last():find("not in a guild", 1, true) ~= nil, last())

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("help")
check("help lists the roster command", table.concat(printed, " "):find("/gtloottest roster", 1, true) ~= nil)

print(string.format("\n%d checks, %d failed", checks, failed))
if failed > 0 then os.exit(1) end
