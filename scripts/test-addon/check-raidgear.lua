-- The TEST addon's raid gear snapshot (/gtloottest raidgear) in a mocked WoW client: it inspects everyone in range one at a time
-- (NotifyInspect, then INSPECT_READY), saves their gear under their whole two-word name, and says plainly who it could not read and why.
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
  f.UnregisterEvent = function(self, ev) self.events[ev] = nil end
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
C_LootHistory = nil
C_ToyBox = nil
Enum = nil
IsInInstance = function() return true, "raid" end
GetInstanceInfo = function() return "Hyjal Summit", "raid", 14, "", 20, 0, false, 534 end
GetItemInfoInstant = function() return 25, "Weapon", "One-Handed Swords", "INVTYPE_WEAPON", 0, 2, 7 end
GetItemInfo = function() return "Worn Shortsword", nil, 1, 1, 1, "Weapon", "Swords", 1, "INVTYPE_WEAPON" end
INVTYPE_WEAPON = "One-Hand"
local state = false
C_ChatInfo = { IsLoggingChat = function() return state end }
LoggingChat = function(on) state = on end
SlashCmdList = {}
GuildToolsLootDB = nil
GuildToolsLootTestDB = nil

local function fire(event, ...)
  for _, f in ipairs(frames) do
    if f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event, ...) end
  end
end
-- timers are held until the test runs them, so a unit that never answers can time out on purpose
local timers = {}
C_Timer = { After = function(_, fn) timers[#timers + 1] = fn end }
local function runTimers() local t = timers; timers = {}; for _, fn in ipairs(t) do fn() end end

GetBuildInfo = function() return "1.60.1", "70862", "Nov 6 2026", 16001 end

-- A raid of five: you, one in range, one out of range, one offline, one who never answers the inspect.
local people = {
  raid1 = { name = "Elishan", second = "Lynrel", level = 60, class = "DRUID", range = true, online = true, items = { [1] = 5001 } },
  raid2 = { name = "Zarnok", second = "Darkfear", level = 60, class = "WARRIOR", range = true, online = true, items = { [1] = 6001, [5] = 6005, [16] = 6016 } },
  raid3 = { name = "Tofu", second = "Melf", level = 58, class = "MAGE", range = false, online = true, items = { [1] = 7001 } },
  raid4 = { name = "Inwe", second = "Swiftwind", level = 60, class = "DRUID", range = true, online = false, items = { [1] = 8001 } },
  raid5 = { name = "Patty", second = "Melf", level = 60, class = "PRIEST", range = true, online = true, silent = true, items = { [1] = 9001 } },
}
IsInRaid = function() return true end
IsInGroup = function() return true end
GetNumGroupMembers = function() return 5 end
UnitExists = function(u) return u == "player" or people[u] ~= nil end
UnitIsUnit = function(a, b) return (a == "player" and b == "raid1") or (a == "raid1" and b == "player") or a == b end
UnitName = function(u) local p = u == "player" and people.raid1 or people[u]; return p and p.name end
UnitFullName = function(u) local p = u == "player" and people.raid1 or people[u]; if p then return p.name, p.second end end
UnitClass = function(u) local p = u == "player" and people.raid1 or people[u]; if p then return p.class, p.class end end
UnitRace = function() return "Human", "Human" end
UnitLevel = function(u) local p = u == "player" and people.raid1 or people[u]; return p and p.level end
UnitIsConnected = function(u) local p = people[u]; return p == nil or p.online end
UnitGUID = function(u) return "Player-" .. tostring(u) end
CanInspect = function(u) return true end
CheckInteractDistance = function(u) local p = people[u]; return p == nil or p.range end
IsInGuild = function() return true end
GetGuildInfo = function() return "Casual Raid Days", "Member", 2 end
GetAverageItemLevel = function() return 10, 10 end
local function link(id) return "|cff0070dd|Hitem:" .. id .. "::::::::60:0::::::|h[Item " .. id .. "]|h|r" end
GetInventoryItemLink = function(u, slot)
  local p = u == "player" and people.raid1 or people[u]
  if p and p.items[slot] then return link(p.items[slot]) end
end
C_Item = { GetDetailedItemLevelInfo = function(l) return tonumber(l:match("item:(%d+)")) % 100 end }
local inspected, cleared = {}, 0
NotifyInspect = function(u) inspected[#inspected + 1] = u end
ClearInspectPlayer = function() cleared = cleared + 1 end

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

SlashCmdList["GUILDTOOLSLOOTTEST"]("raidgear")
check("inspects the one who is in range first (not you, not the out-of-range or offline ones)", inspected[1] == "raid2" and #inspected == 1, table.concat(inspected, ","))
fire("INSPECT_READY", "Player-raid2")
check("then the next that can be inspected, one at a time", inspected[2] == "raid5" and #inspected == 2, table.concat(inspected, ","))
check("clears the inspect after reading", cleared == 1, tostring(cleared))
-- raid5 never answers: the timeout moves on
runTimers()
local snaps = GuildToolsLootTestDB.raidGear
local snap = snaps and snaps[#snaps]
check("saves a snapshot when the queue is done", snap ~= nil and snap.at ~= nil and snap.by == "Elishan Lynrel", snap and tostring(snap.by))
local byName = {}
for _, m in ipairs(snap and snap.members or {}) do byName[m.name] = m end
check("you are included, read directly", byName["Elishan Lynrel"] and byName["Elishan Lynrel"].items.head.itemId == 5001 and byName["Elishan Lynrel"].class == "DRUID")
check("the inspected player is saved under their whole two-word name, with their gear", byName["Zarnok Darkfear"] and byName["Zarnok Darkfear"].level == 60 and byName["Zarnok Darkfear"].items.head.itemId == 6001 and byName["Zarnok Darkfear"].items.chest.itemId == 6005 and byName["Zarnok Darkfear"].items.mainhand.itemId == 6016)
check("item levels come through", byName["Zarnok Darkfear"].items.head.ilvl == 1)
local skipped = {}
for _, s in ipairs(snap and snap.skipped or {}) do skipped[s.name] = s.reason end
check("out of range is skipped, and says so", skipped["Tofu Melf"] == "out of range", tostring(skipped["Tofu Melf"]))
check("offline is skipped, and says so", skipped["Inwe Swiftwind"] == "offline", tostring(skipped["Inwe Swiftwind"]))
check("no answer is skipped, and says so", skipped["Patty Melf"] == "no response", tostring(skipped["Patty Melf"]))
check("nobody who was skipped appears as a member", byName["Tofu Melf"] == nil and byName["Inwe Swiftwind"] == nil and byName["Patty Melf"] == nil)
check("only plain data is saved", snap and onlyPlain(snap))
check("says how many it read and who it could not", last():find("2 of 5", 1, true) ~= nil and last():find("3 skipped", 1, true) ~= nil, last())

-- A late answer from the player who timed out must not corrupt anything.
fire("INSPECT_READY", "Player-raid5")
check("a late INSPECT_READY after the run changes nothing", #GuildToolsLootTestDB.raidGear == 1 and #snap.members == 2)

-- Running it again while it is running does nothing new; running it after it finished makes a second snapshot (latest 6 kept).
inspected = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("raidgear")
SlashCmdList["GUILDTOOLSLOOTTEST"]("raidgear")
check("asking again while it is still running does not start a second run", #inspected == 1, table.concat(inspected, ","))
fire("INSPECT_READY", "Player-raid2"); runTimers()
check("the finished second run adds a second snapshot", #GuildToolsLootTestDB.raidGear == 2)
for i = 1, 8 do
  SlashCmdList["GUILDTOOLSLOOTTEST"]("raidgear")
  fire("INSPECT_READY", "Player-raid2"); runTimers()
end
check("keeps only the latest 6 snapshots", #GuildToolsLootTestDB.raidGear == 6, tostring(#GuildToolsLootTestDB.raidGear))

-- Not in a group: just you.
IsInRaid = function() return false end
IsInGroup = function() return false end
GetNumGroupMembers = function() return 0 end
inspected = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("raidgear")
local s2 = GuildToolsLootTestDB.raidGear[#GuildToolsLootTestDB.raidGear]
check("outside a group it saves just your own gear and inspects no one", #inspected == 0 and #s2.members == 1 and s2.members[1].name == "Elishan Lynrel")

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("help")
check("help lists raidgear", table.concat(printed, " "):find("raidgear", 1, true) ~= nil)

print(string.format("\n%d checks, %d failed", checks, failed))
os.exit(failed == 0 and 0 or 1)
