-- The C_LootHistory capture path, with the game's per-drop ID (lootListID): every win and lost roll carries the encounter
-- and the drop it came from, and two rolls on two copies of one item are two rolls, not one seen twice.
local printed = {}
local function noop() end

local frames = {}
local frameMethods = {}
frameMethods.__index = function(t) return function() return t end end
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
IsInRaid = function() return true end
IsInGroup = function() return true end
C_Timer = { After = function(_, fn) fn() end }
GetBuildInfo = function() return "12.1.7", "71586", "Dec 1 2026", 120107 end
C_ChatInfo = { IsLoggingChat = function() return true end }
LoggingChat = noop
SlashCmdList = {}
IsInInstance = function() return true, "raid" end
GetInstanceInfo = function() return "The Venomous Abyss", "raid", 17, "", 25, 0, false, 3004 end
GetDifficultyInfo = function(id) return ({ [17] = "Looking For Raid", [15] = "Heroic" })[id] end
GetItemInfoInstant = function() return 25, "Armor", "Cloth", "INVTYPE_CLOAK", 0, 4, 1 end
GetItemInfo = function() return "Some Cloak", nil, 4, 1, 1, "Armor", "Cloth", 1, "INVTYPE_CLOAK" end
INVTYPE_CLOAK = "Back"
C_ToyBox = nil

Enum = { EncounterLootDropRollState = { NeedMainSpec = 1, NeedOffSpec = 2, Greed = 3 } }
local drops = {}
C_LootHistory = {
  GetSortedInfoForDrop = function(encounterID, lootListID) return drops[encounterID .. ":" .. lootListID] end,
  GetSortedDropsForEncounter = function() return {} end,
  GetAllEncounterInfos = function() return {} end,
}

GuildToolsLootTestDB = nil
dofile("addon-test/GuildToolsLootTest/GuildToolsLootTest.lua")
local frame = frames[1]

local checks, failed = 0, 0
local function check(name, cond, detail)
  checks = checks + 1
  if not cond then failed = failed + 1 end
  print((cond and "ok   " or "FAIL ") .. name .. (detail and ("  | " .. detail) or ""))
end

local function link(id, name) return "|cnIQ4:|Hitem:" .. id .. "::::::::90:577::4:3:6652:13332:12825::::::|h[" .. name .. "]|h|r" end
local SHAWL = link(268248, "Amani Summoning Shawl")

-- One drop: `winner` won, everyone in `losers` rolled Need and lost. Fires the game's LOOT_HISTORY_UPDATE_DROP.
local function drop(encounterID, lootListID, item, winner, losers)
  local rolls = { { isWinner = true, state = 1, playerName = winner } }
  for _, name in ipairs(losers or {}) do rolls[#rolls + 1] = { isWinner = false, state = 1, playerName = name } end
  drops[encounterID .. ":" .. lootListID] = { winner = { playerName = winner }, itemHyperlink = item, rollInfos = rolls }
  frame.scripts.OnEvent(frame, "LOOT_HISTORY_UPDATE_DROP", encounterID, lootListID)
end

local function count(list, pred)
  local n = 0
  for _, r in ipairs(list) do if pred(r) then n = n + 1 end end
  return n
end

frame.scripts.OnEvent(frame, "ENCOUNTER_START", 3470, "Nek'zali the Soulcoiler")
local db = GuildToolsLootTestDB

drop(3470, 1, SHAWL, "Moonbramble", { "Vicarden", "Beep" })
check("a win records the encounter and the game's ID for the drop", #db.records == 1 and db.records[1].encounterId == 3470 and db.records[1].lootListId == 1, tostring(db.records[1] and db.records[1].lootListId))
check("...and so does every lost roll", #db.needLosses == 2 and db.needLosses[1].encounterId == 3470 and db.needLosses[1].lootListId == 1 and db.needLosses[2].lootListId == 1)

drop(3470, 1, SHAWL, "Moonbramble", { "Vicarden", "Beep" })
check("seeing the SAME drop again (a rescan, a second event) adds nothing", #db.records == 1 and #db.needLosses == 2, #db.records .. "/" .. #db.needLosses)

-- two copies of one item drop: the same person can lose both rolls
drop(3470, 2, SHAWL, "Dorian", { "Vicarden" })
drop(3470, 3, SHAWL, "Ellis", { "Vicarden", "Beep" })
check("two copies of an item are two drops: both wins are recorded", #db.records == 3, tostring(#db.records))
check("...and someone who lost BOTH rolls has two lost-roll entries, one per drop", count(db.needLosses, function(r) return r.name == "Vicarden" end) == 3 and count(db.needLosses, function(r) return r.name == "Vicarden" and r.lootListId == 2 end) == 1 and count(db.needLosses, function(r) return r.name == "Vicarden" and r.lootListId == 3 end) == 1)

drop(3470, 2, SHAWL, "Dorian", { "Vicarden" })
drop(3470, 3, SHAWL, "Ellis", { "Vicarden", "Beep" })
check("re-seeing either copy still adds nothing", #db.records == 3 and count(db.needLosses, function(r) return r.name == "Vicarden" end) == 3, #db.records .. "/" .. #db.needLosses)

-- the same person winning both copies
drop(3470, 4, SHAWL, "Greedy", {})
drop(3470, 5, SHAWL, "Greedy", {})
check("one person winning both copies is two wins, not one", count(db.records, function(r) return r.winner == "Greedy" end) == 2, tostring(count(db.records, function(r) return r.winner == "Greedy" end)))

-- the chat-text path (no drop ID) sighting the same win afterwards is the same win
local before = #db.records
frame.scripts.OnEvent(frame, "CHAT_MSG_LOOT", "|HlootHistory:3470|h[Loot]|h: Moonbramble (Need - 75, Main-Spec) Won: " .. SHAWL)
check("the chat-text path (no drop ID) seeing an already-recorded win adds nothing", #db.records == before, tostring(#db.records))

-- a different encounter's drop of the same item to the same loser is a different roll
frame.scripts.OnEvent(frame, "ENCOUNTER_START", 3471, "Another Boss")
drop(3471, 1, SHAWL, "Moonbramble", { "Vicarden" })
check("the same item and loser on a DIFFERENT boss is a different roll and is recorded", count(db.needLosses, function(r) return r.name == "Vicarden" and r.encounterId == 3471 end) == 1)
check("...and the win too", count(db.records, function(r) return r.winner == "Moonbramble" and r.encounterId == 3471 end) == 1)

-- /gtloottest drops: asks the game's loot history what it knows and saves the answer
C_LootHistory.GetSortedDropsForEncounter = function(id) if id == 3471 then return { { lootListID = 1, itemHyperlink = "x" } } end return {} end
printed = {}
local okDrops, errDrops = pcall(SlashCmdList["GUILDTOOLSLOOTTEST"], "drops")
local probe = GuildToolsLootTestDB.dropProbe
check("drops runs and saves what the game answered", okDrops and probe and probe.apis.GetSortedInfoForDrop == true and probe.states.NeedMainSpec == 1, tostring(errDrops))
local enc3471
for _, e in ipairs(probe and probe.encounters or {}) do if e.id == 3471 then enc3471 = e end end
check("...including the drops of each encounter it knows, with the roll details", enc3471 and enc3471.drops == 1 and enc3471.samples[1].info and enc3471.samples[1].info:find("winner", 1, true) and #enc3471.samples[1].rolls >= 1, enc3471 and tostring(enc3471.samples[1].info) or "no 3471")
check("...and prints a summary", table.concat(printed, " "):find("the game lists 1 drop", 1, true) ~= nil)
local savedLH, savedEnum = C_LootHistory, Enum
C_LootHistory = nil
Enum = nil
local okNone = pcall(SlashCmdList["GUILDTOOLSLOOTTEST"], "drops")
check("with no C_LootHistory at all it says so instead of erroring", okNone and GuildToolsLootTestDB.dropProbe.apis.GetSortedInfoForDrop == false)
C_LootHistory = savedLH
Enum = savedEnum

-- the chat message lands FIRST (no drop ID), then the game's loot history reports the same win: one record, now with the ID
GuildToolsLootTestDB.seenEncounters = GuildToolsLootTestDB.seenEncounters or {}
GuildToolsLootTestDB.seenEncounters["3490"] = "Order Boss"
local RING = link(268300, "Some Ring")
local beforeWins = #db.records
frame.scripts.OnEvent(frame, "CHAT_MSG_LOOT", "|HlootHistory:3490|h[Loot]|h: Zed (Need - 80, Main-Spec) Won: " .. RING)
local chatRec = db.records[#db.records]
check("a win from chat text alone has no drop ID yet", #db.records == beforeWins + 1 and chatRec.winner == "Zed" and chatRec.lootListId == nil)
drop(3490, 4, RING, "Zed", { "Yara" })
check("...then the loot history reporting it attaches the drop ID to that record instead of skipping it", #db.records == beforeWins + 1 and chatRec.lootListId == 4 and chatRec.encounterId == 3490, tostring(chatRec.lootListId))
check("...and does not add a second win", count(db.records, function(r) return r.winner == "Zed" and r.itemId == 268300 end) == 1)
check("...while the lost roll is still recorded once, with its ID", count(db.needLosses, function(r) return r.name == "Yara" and r.lootListId == 4 end) == 1)
drop(3490, 4, RING, "Zed", { "Yara" })
check("...and a repeat of the same event changes nothing", #db.records == beforeWins + 1 and count(db.needLosses, function(r) return r.name == "Yara" end) == 1)
-- two copies of one item won by the same person are two drops, each with its own ID
drop(3490, 5, RING, "Zed", {})
check("a second copy (another drop ID) of the same item by the same winner is its own record", count(db.records, function(r) return r.winner == "Zed" and r.itemId == 268300 end) == 2)

-- a Hearthstone item (Miscellaneous / Junk, not a toy: seen live 2026-10-30, Shadeweaver's Hearthstone from Kith'ix) is not gear; a token with the same item class still is
local realGII = GetItemInfoInstant
GetItemInfoInstant = function(id) return tonumber(id), "Miscellaneous", "Junk", "", 0, 15, 0 end
local winsBeforeHearth, lossesBeforeHearth = #db.records, #db.needLosses
drop(3490, 6, link(281615, "Shadeweaver's Hearthstone"), "Zed", { "Yara" })
check("a Hearthstone win is not recorded", #db.records == winsBeforeHearth, tostring(#db.records - winsBeforeHearth))
check("...and neither is the lost roll for it", #db.needLosses == lossesBeforeHearth, tostring(#db.needLosses - lossesBeforeHearth))
drop(3490, 7, link(270927, "Venomcured Icon"), "Zed", {})
check("a tier token (same item class) is still recorded", #db.records == winsBeforeHearth + 1, tostring(#db.records - winsBeforeHearth))
GetItemInfoInstant = realGII

-- trades: consumables (flasks, potions, runes, food) are not tracked, gear still is
local realGetItemInfoInstant = GetItemInfoInstant
GetItemInfoInstant = function(id)
  if tonumber(id) == 191 then return 191, "Consumable", "Flasks", "", 0, 0, 3 end
  return 25, "Armor", "Cloth", "INVTYPE_CLOAK", 0, 4, 1
end
local tradeSlots = { [1] = link(191, "Flask of the Magisters"), [2] = link(268300, "Some Ring") }
GetTradePlayerItemLink = function(slot) return tradeSlots[slot] end
TradeFrameRecipientNameText = { GetText = function() return "Bob-ArgentDawn" end }
local tradesBefore = #db.trades
frame.scripts.OnEvent(frame, "TRADE_SHOW")
frame.scripts.OnEvent(frame, "TRADE_ACCEPT_UPDATE", true, true)
frame.scripts.OnEvent(frame, "TRADE_CLOSED")
check("a completed trade records the gear but not the consumable", #db.trades == tradesBefore + 1 and db.trades[#db.trades].itemId == 268300, tostring(#db.trades - tradesBefore))
tradeSlots = { [1] = link(191, "Flask of the Magisters") }
frame.scripts.OnEvent(frame, "TRADE_SHOW")
frame.scripts.OnEvent(frame, "TRADE_ACCEPT_UPDATE", true, true)
frame.scripts.OnEvent(frame, "TRADE_CLOSED")
check("a trade of only a consumable records nothing", #db.trades == tradesBefore + 1, tostring(#db.trades - tradesBefore))
GetItemInfoInstant = realGetItemInfoInstant

-- the diagnostics hook names the first check a drop event fails
local diagFrame
for _, f in ipairs(frames) do if f ~= frame and f.events.LOOT_HISTORY_UPDATE_DROP then diagFrame = f end end
check("the drop-event diagnostics hook exists", diagFrame ~= nil)
if diagFrame then
  GuildToolsLootTestDB.dropEvents = nil
  drops["3480:1"] = { winner = { playerName = "W" }, itemHyperlink = SHAWL, rollInfos = { { isWinner = true, state = 1, playerName = "W" } } }
  drops["3480:2"] = { winner = { playerName = "W" }, itemHyperlink = SHAWL, rollInfos = { { state = 1, playerName = "W" } } }
  drops["3480:3"] = { winner = { playerName = "W" }, itemHyperlink = SHAWL, rollInfos = { { isWinner = true, state = 3, playerName = "W" } } }
  for i = 1, 4 do diagFrame.scripts.OnEvent(diagFrame, "LOOT_HISTORY_UPDATE_DROP", 3480, i) end
  local r = GuildToolsLootTestDB.dropEvents.reasons
  check("...counts a drop that would be recorded, one with no winning roll, one whose winner rolled Greed, and one with no info", GuildToolsLootTestDB.dropEvents.count == 4 and r.wouldRecord == 1 and r.noRollHasIsWinner == 1 and r["winnerNotNeed(state=3)"] == 1 and r.noInfo == 1)
  diagFrame.scripts.OnEvent(diagFrame, "LOOT_HISTORY_UPDATE_DROP", 3480, 1)
  local last = GuildToolsLootTestDB.dropEvents.last
  check("...and keeps the shape of a roll for the last event", last.reason == "wouldRecord" and last.rollShapes[1] and last.rollShapes[1]:find("isWinner=true", 1, true) and last.winner:find("playerName=W", 1, true), tostring(last.rollShapes[1]))
end

-- the after-kill scan, with drops shaped the way game 12.1.7 (build 71138) gives them: the drop's ID is lootListKey, not
-- lootListID. Reading the old name passed nil to GetSortedInfoForDrop and the scan died on its first drop (Kith'ix, 2026-12-18).
do
  local function rollsFor(winner) return { { playerName = winner, state = Enum.EncounterLootDropRollState.NeedMainSpec, isWinner = true } } end
  drops["3513:7"] = { winner = { playerName = "Quelemental" }, itemHyperlink = link(250001, "Aberrant Commander's Gauntlets"), rollInfos = rollsFor("Quelemental") }
  drops["3513:8"] = { winner = { playerName = "Arcticsnow" }, itemHyperlink = link(250002, "Sanctified Knight's Phoenixblade"), rollInfos = rollsFor("Arcticsnow") }
  drops["3513:10"] = { winner = { playerName = "Seff" }, itemHyperlink = link(250004, "Sigil of the Impending Eclipse"), rollInfos = rollsFor("Seff") }
  local savedInfo, savedDrops, savedAll = C_LootHistory.GetSortedInfoForDrop, C_LootHistory.GetSortedDropsForEncounter, C_LootHistory.GetAllEncounterInfos
  C_LootHistory.GetAllEncounterInfos = function() return { { encounterID = 3513, encounterName = "Kith'ix" } } end
  C_LootHistory.GetSortedDropsForEncounter = function(id)
    if id ~= 3513 then return {} end
    -- 12.1.7 shape, one drop the game errors on, one drop with no ID at all, and one still in the old shape
    return { { lootListKey = 7 }, { lootListKey = 9 }, {}, { lootListKey = 8 }, { lootListID = 10 } }
  end
  C_LootHistory.GetSortedInfoForDrop = function(encounterID, key)
    if key == nil then error("bad argument #2 to '?' (Usage: local info = C_LootHistory.GetSortedInfoForDrop(encounterID, lootListKey))") end
    if key == 9 then error("the game could not answer for this drop") end
    return drops[encounterID .. ":" .. key]
  end
  GuildToolsLootTestDB.lastScanError = nil
  printed = {}
  local okScan, errScan = pcall(frame.scripts.OnEvent, frame, "ENCOUNTER_END", 3513, "Kith'ix", 14, 20, 1)
  local db2 = GuildToolsLootTestDB
  local function won(name) return count(db2.records, function(r) return r.winner == name and r.encounterId == 3513 end) end
  check("the after-kill scan reads 12.1.7's lootListKey and records the win", okScan and won("Quelemental") == 1, tostring(errScan))
  check("...a drop the game errors on doesn't stop the drops after it", won("Arcticsnow") == 1)
  check("...a drop in the old lootListID shape still records", won("Seff") == 1)
  check("...each win keeps the drop's ID", count(db2.records, function(r) return r.winner == "Arcticsnow" and r.lootListId == 8 end) == 1)
  check("...the skipped drop is still reported, so it isn't silent", db2.lastScanError and tostring(db2.lastScanError.text):find("could not answer", 1, true) ~= nil, db2.lastScanError and db2.lastScanError.text or "no lastScanError")
  check("...and a drop with no ID is skipped, never passed to the game as nil", not tostring(db2.lastScanError and db2.lastScanError.text):find("bad argument", 1, true))
  C_LootHistory.GetSortedInfoForDrop, C_LootHistory.GetSortedDropsForEncounter, C_LootHistory.GetAllEncounterInfos = savedInfo, savedDrops, savedAll
end

print(string.format("\n%d checks, %d failed", checks, failed))
os.exit(failed == 0 and 0 or 1)
