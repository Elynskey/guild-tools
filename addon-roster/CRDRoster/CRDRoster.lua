-- CRD Roster: one command, /crdroster export. Asks the server for a fresh guild roster and, when it
-- arrives (GUILD_ROSTER_UPDATE), saves every member to CRDRosterDB for Guild Tools' importer
-- (scripts/guild-roster.cjs import-roster). WoW only writes SavedVariables to disk on /reload or logout.
--
-- Officer notes are never read: GetGuildRosterInfo's 8th return is the officer note, so the code keeps
-- only its first 7 returns (the public note is the 7th) and takes isOnline / class with select(9, ...)
-- and select(11, ...), which start past it. Main/alt information lives in the public note.
--
-- API names checked against warcraft.wiki.gg for 12.1.5 (2026-09-28): C_GuildInfo.GuildRoster (replaced
-- GuildRoster() in 8.2.0; ignores calls within 10 s of the last one), GetNumGuildMembers (2 returns since
-- 10.2.0), GetGuildRosterInfo, GetGuildRosterLastOnline (nil while online), GUILD_ROSTER_UPDATE, IsInGuild,
-- UnitFullName. SetGuildRosterShowOffline is deliberately not used: it no longer does anything.

local ADDON_VERSION = "1.0"
-- If the 10 s throttle swallows our request, no GUILD_ROSTER_UPDATE comes; the roster the client already
-- has is still current, so export that after this long.
local FALLBACK_SECONDS = 5

local frame = CreateFrame("Frame")
local pending = false
local requestId = 0

local function say(text)
  DEFAULT_CHAT_FRAME:AddMessage("|cffd4b358CRD Roster|r " .. text)
end

local function exporterName()
  local name, realm = UnitFullName("player")
  if realm and realm ~= "" then return name .. "-" .. realm end
  return name
end

local function writeExport()
  local numTotal, numOnline = GetNumGuildMembers()
  if not numTotal or numTotal == 0 then return false end
  pending = false
  frame:UnregisterEvent("GUILD_ROSTER_UPDATE")

  local members = {}
  for i = 1, numTotal do
    local name, rankName, rankIndex, level, classDisplayName, _, publicNote = GetGuildRosterInfo(i)
    if name then
      local isOnline = select(9, GetGuildRosterInfo(i))
      local classFile = select(11, GetGuildRosterInfo(i))
      local entry = {
        name = name, -- "Name-Realm"
        rankIndex = rankIndex,
        rankName = rankName,
        level = level,
        class = classFile,
        classDisplayName = classDisplayName,
        publicNote = publicNote or "",
        online = isOnline and true or false,
      }
      if not isOnline then
        local years, months, days, hours = GetGuildRosterLastOnline(i)
        entry.lastOnline = { years = years or 0, months = months or 0, days = days or 0, hours = hours or 0 }
      end
      members[#members + 1] = entry
    end
  end

  CRDRosterDB = {
    version = 1,
    addonVersion = ADDON_VERSION,
    exportedAt = time(),
    exportedBy = exporterName(),
    numTotal = numTotal,
    numOnline = numOnline,
    members = members,
  }
  say(string.format("Exported %d of %d guild members. Type /reload (or log out) so WoW saves the file.", #members, numTotal))
  return true
end

frame:SetScript("OnEvent", function(_, event)
  if event == "GUILD_ROSTER_UPDATE" and pending then writeExport() end
end)

local function startExport()
  if not IsInGuild() then
    say("You're not in a guild.")
    return
  end
  pending = true
  requestId = requestId + 1
  local thisRequest = requestId
  frame:RegisterEvent("GUILD_ROSTER_UPDATE")
  C_GuildInfo.GuildRoster()
  say("Asking the server for the guild roster...")
  C_Timer.After(FALLBACK_SECONDS, function()
    if pending and thisRequest == requestId and not writeExport() then
      pending = false
      frame:UnregisterEvent("GUILD_ROSTER_UPDATE")
      say("The guild roster didn't load. Open the guild window once, then try /crdroster export again.")
    end
  end)
end

SLASH_CRDROSTER1 = "/crdroster"
SlashCmdList.CRDROSTER = function(input)
  local command = (input or ""):match("^%s*(.-)%s*$"):lower()
  if command == "export" then
    startExport()
  else
    say("Usage: /crdroster export")
  end
end
