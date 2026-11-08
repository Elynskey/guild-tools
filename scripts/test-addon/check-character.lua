-- The TEST addon's self character export (/gtloottest character) in a mocked WoW client: the character's own gear, level and
-- race under its whole name, for the Forever player lookup (scripts/forever-lookup.cjs). Plain data only.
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
IsInRaid = function() return false end
IsInGroup = function() return false end
C_LootHistory = nil
C_ToyBox = nil
Enum = nil
IsInInstance = function() return false, "none" end
GetInstanceInfo = function() return "Zephras Isle", "none", 0, "", 5, 0, false, 2991 end
GetItemInfoInstant = function() return 25, "Weapon", "One-Handed Swords", "INVTYPE_WEAPON", 0, 2, 7 end
GetItemInfo = function() return "Worn Shortsword", nil, 1, 1, 1, "Weapon", "Swords", 1, "INVTYPE_WEAPON" end
INVTYPE_WEAPON = "One-Hand"
local state = false
C_ChatInfo = { IsLoggingChat = function() return state end }
LoggingChat = function(on) state = on end
SlashCmdList = {}
GuildToolsLootDB = nil
GuildToolsLootTestDB = nil
C_Timer = { After = function(_, fn) fn() end }

local function fire(event)
  for _, f in ipairs(frames) do
    if f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event) end
  end
end

-- A Forever-like client and a level 10 druid called "Elishan Lynrel" (UnitFullName gives the two words as name and "realm").
GetBuildInfo = function() return "1.60.1", "70862", "Nov 6 2026", 16001 end
local forever = true
UnitName = function() return "Elishan" end
UnitFullName = function() if forever then return "Elishan", "Lynrel" end return "Elishan", "ArgentDawn" end
UnitClass = function() return "Druid", "DRUID" end
UnitRace = function() return "Windshaper Skyborne", "Skyborne" end
UnitLevel = function() return 10 end
GetGuildInfo = function() return "Casual Raid Days", "Member", 2 end
IsInGuild = function() return true end
GetAverageItemLevel = function() return 8.4, 8.0 end

local function itemLink(id, enchant, gem1) return "|cff0070dd|Hitem:" .. id .. ":" .. (enchant or "") .. ":" .. (gem1 or "") .. "::::::10:0::::::|h[Item " .. id .. "]|h|r" end
local worn = {
  [1] = itemLink(1001, 2543, 7001),
  [5] = itemLink(1005),
  [16] = itemLink(1016, 2505),
  [4] = itemLink(1004), -- the shirt is cosmetic and is not saved
}
GetInventoryItemLink = function(unit, slot) if unit == "player" then return worn[slot] end end
local ILVL = { [1001] = 14, [1005] = 9, [1016] = 11, [1004] = 1 }
C_Item = { GetDetailedItemLevelInfo = function(link) return ILVL[tonumber(link:match("item:(%d+)"))] end }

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

SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
local exports = GuildToolsLootTestDB.characterExports
local c = exports and exports["Elishan Lynrel"]
check("saves the character under its whole two-word name (Forever has no realms)", c ~= nil and c.name == "Elishan Lynrel", exports and next(exports) or "nothing saved")
check("level, class, race, guild and when", c and c.level == 10 and c.class == "DRUID" and c.race == "Windshaper Skyborne" and c.guild == "Casual Raid Days" and c.at ~= nil)
check("the game's average item level", c and c.averageItemLevel == 8.4)
local head = c and c.items and c.items.head
check("an item: id, name, item level, enchant and gem", head and head.itemId == 1001 and head.name == "Item 1001" and head.ilvl == 14 and head.enchantId == 2543 and head.gemIds and head.gemIds[1] == 7001)
check("an item with no enchant has none recorded", c and c.items.chest and c.items.chest.itemId == 1005 and c.items.chest.enchantId == nil)
check("the item link is kept for the lookup to show", head and head.link ~= nil and head.link:find("Item 1001", 1, true) ~= nil)
check("empty slots are not saved, and neither is the cosmetic shirt", c and c.items.neck == nil and c.items.shirt == nil)
check("weapon slots use plain names", c and c.items.mainhand and c.items.mainhand.itemId == 1016)
check("only plain data is saved", c and onlyPlain(c))
check("says what it saved and to /reload", last():find("3 items", 1, true) ~= nil and last():find("/reload", 1, true) ~= nil, last())

-- Attunement: Onyxia's Lair needs the Drakefire Amulet in the bags of every raider. The export says whether it is there, and whether it could look.
check("without a bag API the export says it could not scan (not 'does not have it')", c and c.attunement and c.attunement.scanned == false and c.attunement.checked[1] == "Drakefire Amulet" and next(c.attunement.found) == nil)
local bags = { [0] = { [1] = { itemID = 4540, hyperlink = itemLink(4540), stackCount = 5 } } }
C_Container = {
  GetContainerNumSlots = function(bag) return bags[bag] and 4 or 0 end,
  GetContainerItemInfo = function(bag, slot) return bags[bag] and bags[bag][slot] end,
}
SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
local att = GuildToolsLootTestDB.characterExports["Elishan Lynrel"].attunement
check("with a bag API and no amulet it scanned and found nothing", att.scanned == true and next(att.found) == nil)
bags[0][2] = { itemID = 16309, hyperlink = "|cffa335ee|Hitem:16309::::::::60:0::::::|h[Drakefire Amulet]|h|r", stackCount = 1 }
bags[1] = { [3] = { itemID = 16309, hyperlink = "|cffa335ee|Hitem:16309::::::::60:0::::::|h[Drakefire Amulet]|h|r", stackCount = 1 } }
SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
att = GuildToolsLootTestDB.characterExports["Elishan Lynrel"].attunement
check("it finds the Drakefire Amulet in the bags, with its item id and how many", att.scanned == true and att.found["Drakefire Amulet"] and att.found["Drakefire Amulet"].itemId == 16309 and att.found["Drakefire Amulet"].count == 2)
check("the attunement data is plain data", onlyPlain(att))
C_Container = nil

-- Running it again replaces the same character's entry; it does not stack.
worn[5] = itemLink(2005, 77)
ILVL[2005] = 20
SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
local n = 0
for _ in pairs(GuildToolsLootTestDB.characterExports) do n = n + 1 end
check("a second export replaces the first", n == 1 and GuildToolsLootTestDB.characterExports["Elishan Lynrel"].items.chest.itemId == 2005 and GuildToolsLootTestDB.characterExports["Elishan Lynrel"].items.chest.enchantId == 77, tostring(n))

-- A missing item-level API must not break the export.
C_Item = nil
GetDetailedItemLevelInfo = nil
SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
check("without an item-level API the items are still saved, with no item level", GuildToolsLootTestDB.characterExports["Elishan Lynrel"].items.head.itemId == 1001 and GuildToolsLootTestDB.characterExports["Elishan Lynrel"].items.head.ilvl == nil)

-- Retail still keys by Name-Realm.
forever = false
GetBuildInfo = function() return "12.1.5", "70688", "Oct 2026", 120105 end
SlashCmdList["GUILDTOOLSLOOTTEST"]("character")
check("on a retail client the key is Name-Realm", GuildToolsLootTestDB.characterExports["Elishan-ArgentDawn"] ~= nil)

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("help")
check("help lists character and raidgear", table.concat(printed, " "):find("character", 1, true) ~= nil)

print(string.format("\n%d checks, %d failed", checks, failed))
os.exit(failed == 0 and 0 or 1)
