-- The TEST addon's game-data capture (/gtloottest capture) in a mocked WoW client: what it saves, that one failing API
-- does not lose the rest, and that only plain data is stored.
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
GetUnitName = function() return "Tester-ArgentDawn" end
GetRealmName = function() return "Argent Dawn" end
IsInRaid = function() return false end
IsInGroup = function() return false end
C_LootHistory = nil
C_ToyBox = nil
Enum = nil
IsInInstance = function() return true, "raid" end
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
C_Timer = { After = function(_, fn) fn() end }

-- A Forever-like client.
GetBuildInfo = function() return "1.60.1", "70399", "Nov 4 2026", 16001 end
GetLocale = function() return "enUS" end
WOW_PROJECT_ID = 1
UnitClass = function() return "Warrior", "WARRIOR" end
UnitRace = function() return "Human", "Human" end
UnitLevel = function() return 60 end
UnitFactionGroup = function() return "Alliance", "Alliance" end
UnitFullName = function() return "Elishan", "Lynrel" end -- Forever: the character is "Elishan Lynrel"; there are no realms
UnitName = function() return "Elishan" end
GetUnitName = function() return "Elishan Lynrel" end
GetRealmName = function() return "CAMWOWUS2Realm5PvE" end
GetNormalizedRealmName = function() return "CAMWOWUS2Realm5PvE" end
IsInGuild = function() return true end
GetGuildInfo = function() return "Casual Raid Days", "Officer", 1, "Lynrel" end
GetZoneText = function() return "Mount Hyjal" end
GetRealZoneText = function() return "Mount Hyjal" end
GetInstanceInfo = function() return "Hyjal Summit", "raid", 9, "40 Player", 40, 0, false, 534, 20, 0 end
local DIFFS = { [1] = "5 Player", [3] = "10 Player", [9] = "40 Player", [14] = "Normal" }
GetDifficultyInfo = function(id)
  if DIFFS[id] then return DIFFS[id], "raid", false, false, false, false, 0 end
end
GetDungeonDifficultyID = function() return 1 end
GetRaidDifficultyID = function() return 14 end
GetLegacyRaidDifficultyID = function() return 3 end
RequestRaidInfo = function() end
GetNumSavedInstances = function() return 1 end
GetSavedInstanceInfo = function() return "Hyjal Summit", 534, 86400, 14, true, false, 0, true, 20, "Normal", 13, 4 end
GetNumSavedWorldBosses = function() return 0 end
GetLootMethod = function() return "group", nil, nil end
GetLootThreshold = function() return 2 end
GetNumGroupMembers = function() return 1 end
-- Two tiers: the older one holds a Forever raid name and an unrelated old raid; the newest holds Hyjal Summit.
EJ_GetNumTiers = function() return 2 end
local currentTier = 1
EJ_SelectTier = function(t) currentTier = t end
local ejRaids = { [1] = { { 1002, "Onyxia's Lair" }, { 1003, "Old Raid" } }, [2] = { { 1001, "Hyjal Summit" } } }
EJ_GetInstanceByIndex = function(i, isRaid)
  local r = isRaid and ejRaids[currentTier][i]
  if r then return r[1], r[2] end
end
EJ_SelectInstance = function() end
local encounters = { { "Rage Winterchill", "d", 618, 1, "link", 1001 }, { "Anetheron", "d", 619, 2, "link", 1001 } }
EJ_GetEncounterInfoByIndex = function(i) if encounters[i] then return table.unpack(encounters[i]) end end
EJ_SelectEncounter = function() end
EJ_GetNumLoot = function() return 1 end
C_EncounterJournal = { GetLootInfoByIndex = function() return { itemID = 5, name = "Thing", slot = "Head", armorType = "Plate", link = "|Hitem:5|h[Thing]|h", boom = function() end } end }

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
local function last() return printed[#printed] or "" end
local function onlyPlain(t)
  for _, v in pairs(t) do
    local tv = type(v)
    if tv == "function" or tv == "userdata" or tv == "thread" then return false end
    if tv == "table" and not onlyPlain(v) then return false end
  end
  return true
end

SlashCmdList["GUILDTOOLSLOOTTEST"]("capture first look")
local caps = GuildToolsLootTestDB.gameCaptures
local c = caps and caps[#caps]
check("saves a capture with the label and a time", c and c.label == "first look" and c.at, c and tostring(c.label))
check("has every section", c and c.client and c.location and c.difficulties and c.settings and c.lockouts and c.loot and c.journal and c.api and c.guild and c.group)
check("client: the interface number and build the game reports", c and c.client.interface == 16001 and c.client.build == "70399" and c.client.version == "1.60.1")
check("client: the name parts, the display name and the real realm string, each on its own", c and c.client.unitName == "Elishan" and c.client.fullNameSecondPart == "Lynrel" and c.client.displayName == "Elishan Lynrel" and c.client.realmName == "CAMWOWUS2Realm5PvE" and c.client.normalizedRealm == "CAMWOWUS2Realm5PvE")
check("client: who and what the player is", c and c.client.class == "WARRIOR" and c.client.level == 60 and c.client.realm == "Lynrel")
check("location: the instance as the game names it", c and c.location.name == "Hyjal Summit" and c.location.difficultyID == 9 and c.location.maxPlayers == 40 and c.location.instanceID == 534)
check("difficulties: every id the game names, and only those", c and c.difficulties["14"] and c.difficulties["14"].name == "Normal" and c.difficulties["9"].name == "40 Player" and c.difficulties["2"] == nil)
check("settings: the chosen dungeon/raid/legacy difficulty ids", c and c.settings.raid == 14 and c.settings.legacyRaid == 3 and c.settings.dungeon == 1)
check("lockouts: saved raid instances with their reset and progress", c and c.lockouts.instances and c.lockouts.instances[1].name == "Hyjal Summit" and c.lockouts.instances[1].maxPlayers == 20 and c.lockouts.instances[1].numEncounters == 13)
check("loot: method and threshold", c and c.loot.method == "group" and c.loot.threshold == 2)
local function findRaid(cap, name)
  for _, r in ipairs(cap.journal.raids or {}) do if r.name == name then return r end end
end
local raid = c and findRaid(c, "Hyjal Summit")
check("journal: the raid, its bosses with ids", raid and #raid.encounters == 2 and raid.encounters[2].id == 619 and raid.encounters[2].name == "Anetheron")
check("journal: the loot each boss lists (newest tier)", raid and raid.encounters[1].loot and raid.encounters[1].loot[1].itemID == 5 and raid.encounters[1].loot[1].slot == "Head")
local onyxia, oldRaid = c and findRaid(c, "Onyxia's Lair"), c and findRaid(c, "Old Raid")
check("journal: every tier's raids are listed", onyxia and oldRaid and #c.journal.raids == 3, c and tostring(#c.journal.raids))
check("journal: a Forever raid name gets its loot listed even in an older tier", onyxia and onyxia.encounters[1].loot and onyxia.encounters[1].loot[1].itemID == 5)
check("journal: an unrelated older raid lists its bosses but not their loot", oldRaid and #oldRaid.encounters == 2 and oldRaid.encounters[1].loot == nil)
check("api: which functions this client has", c and c.api["EJ_GetInstanceByIndex"] == true and c.api["C_LootHistory"] == false)
check("guild: name and rank", c and c.guild.name == "Casual Raid Days" and c.guild.rankName == "Officer")
check("only plain data is saved (no functions)", c and onlyPlain(c))
check("tells you to /reload and what was captured", last():find("/reload", 1, true) ~= nil and last():find("sections", 1, true) ~= nil, last())

-- One API that throws must not lose the rest.
GetNumSavedInstances = function() error("boom") end
SlashCmdList["GUILDTOOLSLOOTTEST"]("capture after error")
caps = GuildToolsLootTestDB.gameCaptures
c = caps[#caps]
check("a failing API is recorded as an error for that section only", type(c.lockouts) == "string" and c.lockouts:find("boom", 1, true) ~= nil, tostring(c.lockouts))
check("...and every other section is still captured", c.client.interface == 16001 and findRaid(c, "Hyjal Summit") ~= nil and c.loot.method == "group")
check("...and the message counts the error", last():find("1 error", 1, true) ~= nil, last())

-- No label, and the list is capped.
for i = 1, 8 do SlashCmdList["GUILDTOOLSLOOTTEST"]("capture n" .. i) end
caps = GuildToolsLootTestDB.gameCaptures
check("keeps only the latest 6 captures", #caps == 6 and caps[6].label == "n8" and caps[1].label == "n3", tostring(#caps))
SlashCmdList["GUILDTOOLSLOOTTEST"]("capture")
caps = GuildToolsLootTestDB.gameCaptures
check("a capture with no label still saves, labelled by where you are", caps[#caps].label and caps[#caps].label ~= "", tostring(caps[#caps].label))

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("help")
check("help lists capture", table.concat(printed, " "):find("capture", 1, true) ~= nil)

print(string.format("\n%d checks, %d failed", checks, failed))
os.exit(failed == 0 and 0 or 1)
