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

local function in_wsl(program: any): boolean
	return type(program) == "string" and string.find(string.lower(program), "wsl", 1, true) ~= nil
end

if config.wsl == true then
	-- Tern for Windows, and Codex runs in WSL. A WSL shell gets only the variables that WSLENV names, and the hooks need the
	-- number of their pane.
	local shells, waiting = {}, {}
	pcall(function()
		for _, info in tern.pane.list() do
			shells[info.pane] = in_wsl(info.program)
		end
	end)
	tern.on("spawn", function(spec)
		if not in_wsl(spec.program) then
			return nil
		end
		local pane = tonumber(spec.env.TERN_PANE)
		if pane then
			shells[pane] = true
		end
		local shared = spec.env.WSLENV or tern.getenv("WSLENV") or ""
		if string.find(":" .. shared .. ":", ":TERN_PANE[:/]") then
			return nil
		end
		spec.env.WSLENV = shared .. (if shared == "" then "" else ":") .. "TERN_PANE/u"
		return spec
	end)
	tern.on("command_finished", function(ev)
		if shells[ev.pane] then
			clear(ev)
			for _, late in waiting do
				clear(late)
			end
			waiting = {}
		end
	end)
	-- WSL may just have been shut down, and removing the file now would start it again.
	tern.on("pane_exited", function(ev)
		if shells[ev.pane] then
			shells[ev.pane] = nil
			table.insert(waiting, { pane = ev.pane })
		end
	end)
else
	tern.on("command_finished", clear)
	tern.on("pane_exited", clear)
end

if type(config.phone) == "string" and type(config.tern) == "string" then
	phone.start(dir, config.phone, config.tern, if type(config.version) == "string" then config.version else nil)
end
