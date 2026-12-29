-- Codex tells nobody that a chat ended, so a pane's file goes when its command ends or the pane closes.
local tern = require("tern")

local ok, dir = pcall(function()
	return tern.json.decode(tern.fs.read("config.json", 64 * 1024)).dir
end)
if not ok or type(dir) ~= "string" or dir == "" then
	dir = (tern.getenv("HOME") or "") .. "/.codex/litcodex/tern"
end

local function clear(ev)
	pcall(tern.fs.remove, string.format("%s/%d.json", dir, ev.pane))
end

tern.on("command_finished", clear)
tern.on("pane_exited", clear)
