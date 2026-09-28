-- The CRDRoster addon in a mocked WoW client: /crdroster export saves every member with rank, class, public
-- note and last-online; never the officer note; falls back to the cached roster when no update event comes.
local printed = {}
local frames = {}
function CreateFrame()
  local f = { scripts = {}, events = {} }
  f.SetScript = function(self, name, fn) self.scripts[name] = fn end
  f.RegisterEvent = function(self, ev) self.events[ev] = true end
  f.UnregisterEvent = function(self, ev) self.events[ev] = nil end
  frames[#frames + 1] = f
  return f
end
DEFAULT_CHAT_FRAME = { AddMessage = function(_, m) printed[#printed + 1] = m end }
time = function() return 1790600000 end
UnitFullName = function() return "Seff", "TheScryers" end
local inGuild = true
IsInGuild = function() return inGuild end
local timers = {}
C_Timer = { After = function(_, fn) timers[#timers + 1] = fn end }
local requests = 0
C_GuildInfo = { GuildRoster = function() requests = requests + 1 end }
SlashCmdList = {}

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

dofile("addon-roster/CRDRoster/CRDRoster.lua")
local addonFrame = frames[1]

local failures = 0
local function check(cond, what)
  if cond then print("  ok    " .. what) else failures = failures + 1; print("  FAIL  " .. what) end
end
local function contains(t, needle)
  for k, v in pairs(t) do
    if type(v) == "table" then if contains(v, needle) then return true end
    elseif v == needle or k == needle then return true end
  end
  return false
end

SlashCmdList.CRDROSTER("  EXPORT ")
check(requests == 1, "asks the server for the roster")
check(addonFrame.events.GUILD_ROSTER_UPDATE, "waits for GUILD_ROSTER_UPDATE")
addonFrame.scripts.OnEvent(addonFrame, "GUILD_ROSTER_UPDATE")
local db = CRDRosterDB
check(db and #db.members == 3, "saves every member")
check(db.exportedAt == 1790600000 and db.exportedBy == "Seff-TheScryers", "saves the export time and who exported")
check(db.numTotal == 3 and db.numOnline == 1, "saves the game's own member counts")
local m1, m2, m3 = db.members[1], db.members[2], db.members[3]
check(m1.name == "Seff-TheScryers" and m1.rankIndex == 0 and m1.rankName == "Guild Officer" and m1.level == 90 and m1.class == "DEMONHUNTER", "name with realm, rank index and name, level, class")
check(m1.online == true and m1.lastOnline == nil, "online members have no last-online")
check(m2.publicNote == "alt of Seff" and m2.online == false, "public note and offline flag")
check(m2.lastOnline.years == 0 and m2.lastOnline.months == 2 and m2.lastOnline.days == 3 and m2.lastOnline.hours == 4, "last online as years/months/days/hours")
check(m3.publicNote == "", "a missing public note is saved as empty")
check(not contains(db, OFFICER), "the officer note is nowhere in the export")
check(not contains(db, "officerNote"), "no officer-note field exists")
check(addonFrame.events.GUILD_ROSTER_UPDATE == nil, "stops listening after the export")
timers[1]()
check(CRDRosterDB == db, "the fallback timer does not export a second time")

-- Throttled request: no event arrives, the fallback exports the cached roster.
CRDRosterDB = nil
SlashCmdList.CRDROSTER("export")
timers[#timers]()
check(CRDRosterDB and #CRDRosterDB.members == 3, "exports the cached roster when no update event comes")

-- Roster never loads.
CRDRosterDB = nil
numMembers = 0
SlashCmdList.CRDROSTER("export")
timers[#timers]()
check(CRDRosterDB == nil and printed[#printed]:find("didn't load"), "says so when the roster never loads")

inGuild = false
SlashCmdList.CRDROSTER("export")
check(printed[#printed]:find("not in a guild"), "refuses outside a guild")
SlashCmdList.CRDROSTER("")
check(printed[#printed]:find("Usage"), "shows usage for anything else")

if failures > 0 then print(failures .. " check(s) failed"); os.exit(1) end
print("check-crdroster: all checks passed")
