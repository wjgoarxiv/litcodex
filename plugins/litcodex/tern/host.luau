-- The half that runs beside the chats. Codex tells nobody that a chat ended, so a pane's file goes when its command ends or
-- the pane closes. And the cards for phones are drawn here (phone.luau).
local tern = require("tern")
local phone = require("./phone")

local ok, config = pcall(function()
	return tern.json.decode(tern.fs.read("config.json", 64 * 1024))
end)
if not ok or type(config) ~= "table" then
	config = {}
end
local dir = config.dir
if type(dir) ~= "string" or dir == "" then
	dir = (tern.getenv("HOME") or "") .. "/.codex/litcodex/tern"
end

local function clear(ev)
	pcall(tern.fs.remove, string.format("%s/%d.json", dir, ev.pane))
end

tern.on("command_finished", clear)
tern.on("pane_exited", clear)

if type(config.phone) == "string" and type(config.tern) == "string" then
	phone.start(dir, config.phone, config.tern, if type(config.version) == "string" then config.version else nil)
end
