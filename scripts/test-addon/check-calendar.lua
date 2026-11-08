-- The TEST addon's calendar reader in a mocked WoW client: which events it reads, who is coming,
-- skipping holidays, crossing into next month, and an event the game never opens.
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
IsInGuild = function() return false end -- the roster export button then just says "not in a guild"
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
-- what "Save my character" reads (it runs when every test button is pressed)
GetInventoryItemLink = function() return nil end
UnitExists = UnitExists or function() return false end
UnitIsUnit = UnitIsUnit or function(x, y) return x == y end
NotifyInspect = NotifyInspect or function() end
ClearInspectPlayer = ClearInspectPlayer or function() end
GetNumGroupMembers = GetNumGroupMembers or function() return 0 end
UnitClass = UnitClass or function() return "Warrior", "WARRIOR" end
UnitRace = UnitRace or function() return "Human", "Human" end
UnitLevel = UnitLevel or function() return 60 end
GetItemInfoInstant = function() return 25, "Weapon", "One-Handed Swords", "INVTYPE_WEAPON", 0, 2, 7 end
GetItemInfo = function() return "Worn Shortsword", nil, 1, 1, 1, "Weapon", "Swords", 1, "INVTYPE_WEAPON" end
INVTYPE_WEAPON = "One-Hand"

local state = false
C_ChatInfo = { IsLoggingChat = function() return state end }
LoggingChat = function(on) state = on end
SlashCmdList = {}
GuildToolsLootDB = nil
GuildToolsLootTestDB = nil

-- Mocked calendar: today is 2026-09-28; September has 30 days.
C_DateAndTime = { GetCurrentCalendarTime = function() return { year = 2026, month = 9, monthDay = 28, hour = 12, minute = 0 } end }
local INV = function(name, className, status) return { name = name, className = className, level = 90, inviteStatus = status } end
local calendar = {
  [0] = {
    [29] = {
      { title = "M+ Night", calendarType = "GUILD_EVENT", startTime = { year = 2026, month = 9, monthDay = 29, hour = 20, minute = 30 }, answers = true,
        invites = { INV("Narima", "Death Knight", 1), INV("Jesmarie", "Priest", 6), INV("Odasa-ArgentDawn", "Shaman", 8), INV("Silverhorn", "Paladin", 2) } },
      { title = "Darkmoon Faire", calendarType = "HOLIDAY", startTime = { year = 2026, month = 9, monthDay = 29, hour = 0, minute = 0 } },
    },
  },
  [1] = {
    [3] = { { title = "Raid", calendarType = "GUILD_EVENT", startTime = { year = 2026, month = 10, monthDay = 3, hour = 19, minute = 0 }, answers = false, invites = {} } },
    [20] = { { title = "Too far out", calendarType = "GUILD_EVENT", startTime = { year = 2026, month = 10, monthDay = 20, hour = 19, minute = 0 }, answers = true, invites = {} } },
  },
}
local open = nil
local function fire(event)
  for _, f in ipairs(frames) do
    if f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event) end
  end
end
C_Calendar = {
  OpenCalendar = function() end,
  SetAbsMonth = function() end,
  GetMonthInfo = function(offset) return { numDays = offset == 0 and 30 or 31 } end,
  GetNumDayEvents = function(offset, day) return #((calendar[offset] or {})[day] or {}) end,
  GetDayEvent = function(offset, day, i) return calendar[offset][day][i] end,
  OpenEvent = function(offset, day, i)
    open = calendar[offset][day][i]
    if open.answers then fire("CALENDAR_OPEN_EVENT") end
  end,
  GetEventInfo = function() return open and { title = open.title } end,
  GetNumInvites = function() return open and #open.invites or 0 end,
  EventGetInvite = function(i) return open.invites[i] end,
  CloseEvent = function() open = nil end,
}

local ok, err = pcall(dofile, "addon-test/GuildToolsLootTest/GuildToolsLootTest.lua")
assert(ok, "load error: " .. tostring(err))

local checks, failed = 0, 0
local function check(name, cond, detail)
  checks = checks + 1
  if not cond then failed = failed + 1 end
  print((cond and "ok   " or "FAIL ") .. name .. (detail and ("  | " .. detail) or ""))
end

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("calendar")
local said = table.concat(printed, " || ")
local cal = GuildToolsLootTestDB.calendar
check("the scan saves a calendar", cal ~= nil and type(cal.events) == "table")
local events = cal and cal.events or {}
check("reads the two guild events in the next 14 days, skips the holiday and the one 22 days out", #events == 2, tostring(#events) .. " event(s)")
local mplus, raid = events[1] or {}, events[2] or {}
check("event time is realm time as YYYY-MM-DDTHH:MM", mplus.start == "2026-09-29T20:30", tostring(mplus.start))
check("reads every invitee with a readable status", mplus.invites and #mplus.invites == 4 and mplus.invites[1].status == "available" and mplus.invites[2].status == "signedup" and mplus.invites[3].status == "tentative" and mplus.invites[4].status == "declined")
check("keeps the realm on a cross-realm name for the app to handle", mplus.invites and mplus.invites[3].name == "Odasa-ArgentDawn")
check("crosses into next month (offset 1) for early-October events", raid.start == "2026-10-03T19:00", tostring(raid.start))
check("an event the game never opens is saved without a list, and says why", raid.invites == nil and type(raid.note) == "string", tostring(raid.note))
check("the command says how many are coming", said:find("3 coming of 4 invited", 1, true) ~= nil, said:sub(1, 300))

-- An event the player opens themselves mid-scan doesn't get its invites filed under ours.
calendar[0][29][1].answers = false
local realOpen = C_Calendar.OpenEvent
C_Calendar.OpenEvent = function(offset, day, i)
  open = { title = "Someone else's event", invites = { INV("Stranger", "Rogue", 1) } }
  fire("CALENDAR_OPEN_EVENT")
end
SlashCmdList["GUILDTOOLSLOOTTEST"]("calendar")
local first = GuildToolsLootTestDB.calendar.events[1]
check("ignores a different event opened meanwhile", first and first.invites == nil, first and tostring(first.note))
C_Calendar.OpenEvent = realOpen


-- ======= Slow answers, as on the first live run: late answers, a retry, two events with one title =======
local timers = {}
C_Timer.After = function(_, fn) timers[#timers + 1] = fn end
local function runTimers()
  local guard = 0
  while #timers > 0 and guard < 500 do
    guard = guard + 1
    table.remove(timers, 1)()
  end
end
local at = function(d, h) return { year = 2026, month = 9, monthDay = d, hour = h, minute = 30 } end
calendar = {
  [0] = {
    [29] = { { title = "Z's Keys", calendarType = "GUILD_EVENT", startTime = at(29, 20), mode = "late", invites = { INV("Zakainu-Feathermoon", "Shaman", 3) } } },
    [30] = { { title = "Raid", calendarType = "GUILD_EVENT", startTime = at(30, 19), mode = "retry", opens = 0, invites = { INV("Devkra", "Death Knight", 6), INV("Narima", "Death Knight", 6) } } },
  },
  [1] = {
    [6] = { { title = "Z's Keys", calendarType = "GUILD_EVENT", startTime = { year = 2026, month = 10, monthDay = 6, hour = 20, minute = 30 }, mode = "now", invites = { INV("Nightestrike", "Rogue", 6) } } },
  },
}
local lateAnswer = nil
local function answer(e)
  open = e
  fire("CALENDAR_OPEN_EVENT")
end
C_Calendar.GetEventInfo = function() return open and { title = open.title, time = open.startTime } end
C_Calendar.OpenEvent = function(offset, day, i)
  -- The previous event's answer turns up only now, while we're waiting on this one.
  if lateAnswer then local e = lateAnswer; lateAnswer = nil; answer(e) end
  local e = calendar[offset][day][i]
  if e.mode == "now" then answer(e)
  elseif e.mode == "late" then lateAnswer = e
  elseif e.mode == "retry" then
    e.opens = e.opens + 1
    if e.opens >= 2 then answer(e) end
  end
end

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("calendar")
runTimers()
local evs = GuildToolsLootTestDB.calendar.events
local function find(title, start)
  for _, e in ipairs(evs) do if e.title == title and e.start == start then return e end end
end
local late, retry, later = find("Z's Keys", "2026-09-29T20:30"), find("Raid", "2026-09-30T19:30"), find("Z's Keys", "2026-10-06T20:30")
check("each event is saved once", #evs == 3, tostring(#evs) .. " saved")
check("a late answer still fills in its own event", late and late.invites and #late.invites == 1 and late.invites[1].name == "Zakainu-Feathermoon" and late.note == nil, late and tostring(late.note))
check("an event that only answers on the retry gets its list", retry and retry.invites and #retry.invites == 2 and retry.note == nil, retry and tostring(retry.note))
check("two events with the same title keep their own sign-ups", later and later.invites and later.invites[1].name == "Nightestrike")
check("the retry opened the missed event a second time", calendar[0][30][1].opens == 2, tostring(calendar[0][30][1].opens))


-- ======= Raid group capture =======
local raid = {
  { "Narima", 2, 1, 90, "Death Knight", "DEATHKNIGHT", "Zone", true, false, nil, false, "TANK" },
  { "Vadailla", 1, 1, 90, "Shaman", "SHAMAN", "Zone", true, false, nil, false, "HEALER" },
  { "Odasa-ArgentDawn", 5, 2, 90, "Shaman", "SHAMAN", "Zone", false, false, nil, false, "DAMAGER" },
}
local inRaid, inGroup = true, true
IsInRaid = function() return inRaid end
IsInGroup = function() return inGroup end
GetNumGroupMembers = function() return inRaid and #raid or 2 end
GetRaidRosterInfo = function(i) local r = raid[i]; if r then return table.unpack(r) end end
UnitClass = function(unit) return unit == "player" and "Priest" or "Rogue" end
UnitGroupRolesAssigned = function(unit) return unit == "player" and "HEALER" or "DAMAGER" end
UnitIsConnected = function() return true end
UnitLevel = function() return 90 end
GetUnitName = function(unit) return unit == "player" and "Tester-ArgentDawn" or "Buddy" end

printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("raid")
local rg = GuildToolsLootTestDB.raidGroup
check("captures everyone in the raid", rg and #rg.members == 3 and rg.inRaid == true)
check("with class, subgroup, online and the role they're assigned", rg and rg.members[1].className == "Death Knight" and rg.members[1].role == "tank" and rg.members[2].role == "healer" and rg.members[3].role == "dps" and rg.members[3].online == false and rg.members[3].subgroup == 2)
check("keeps the realm on a cross-realm name", rg and rg.members[3].name == "Odasa-ArgentDawn")
check("says what it captured", table.concat(printed, " "):find("3 players (1 offline)", 1, true) ~= nil, table.concat(printed, " "):sub(1, 200))

inRaid = false
SlashCmdList["GUILDTOOLSLOOTTEST"]("raid")
rg = GuildToolsLootTestDB.raidGroup
check("a 5-man party works too (player + party members)", rg and #rg.members == 2 and rg.members[1].name == "Tester-ArgentDawn" and rg.members[1].role == "healer" and rg.inRaid == false)

inGroup = false
printed = {}
SlashCmdList["GUILDTOOLSLOOTTEST"]("raid")
check("out of a group it keeps the last capture and says so", GuildToolsLootTestDB.raidGroup == rg and table.concat(printed, " "):find("not in a group", 1, true) ~= nil)

-- The roster-change event captures by itself, once, after the burst settles.
inGroup, inRaid = true, true
GuildToolsLootTestDB.raidGroup = nil
timers = {}
fire("GROUP_ROSTER_UPDATE"); fire("GROUP_ROSTER_UPDATE"); fire("GROUP_ROSTER_UPDATE")
check("a burst of roster changes schedules one capture", #timers == 1, tostring(#timers))
runTimers()
check("...which saves the raid", GuildToolsLootTestDB.raidGroup and #GuildToolsLootTestDB.raidGroup.members == 3)


-- ======= The /gtloottest window has a button for every test command =======
ReloadUI = function() end
local before = #frames
SlashCmdList["GUILDTOOLSLOOTTEST"]("")
local panel = nil
for i = before + 1, #frames do
  if rawget(frames[i], "testButtons") then panel = frames[i] end
end
check("/gtloottest opens the window with the test tools added", panel ~= nil and #panel.testButtons == 18, panel and tostring(#panel.testButtons) or "no window")
local broken = {}
for _, b in ipairs((panel and panel.testButtons) or {}) do
  local onClick = b.scripts.OnClick
  local ok, err = pcall(onClick, b)
  if not ok then broken[#broken + 1] = tostring(err) end
  runTimers()
end
check("every test button runs without an error", #broken == 0, table.concat(broken, " | "):sub(1, 300))

print(string.format("%d/%d checks passed", checks - failed, checks))
os.exit(failed == 0 and 0 or 1)
