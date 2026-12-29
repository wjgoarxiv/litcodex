-- The cards on a phone. A phone runs no plugin of this computer, but Tern hands it the style files of each one. So the
-- cards of all chats go into the one style file of a second small plugin (../tern-phone), and Tern reads that one again.
local tern = require("tern")
local facts = require("./facts")
local card = require("./card")

local MAX_BYTES = 64 * 1024
local LOOK_MS = 5000
local QUIET_SECONDS = 60 -- between two sheets while no phone is connected
local MOST_BYTES = 240 * 1024 -- Tern takes 256 KB of styles from one plugin
local COMPUTERS = 6 -- a phone counts the computers it is connected to, and this one can be any of them
local HIGH, LOW = 72057594, 37927936 -- 2^56 in two halves of its digits, because a number is exact up to 2^53 only

local STEP = 10 -- minutes between two times until a limit's reset, or each minute would send the whole sheet

type Limits = { [string]: number? }

local phone = {}

-- The phone shows one pane at a time. The icon at the top has its number: the computer's own times 2^56, plus the pane's.
local function shows(pane: number): string
	local numbers = {}
	for k = 1, COMPUTERS do
		local low = k * LOW + pane
		table.insert(numbers, string.format('[data-pane="%d%09d"]', k * HIGH + low // 1e9, low % 1e9))
	end
	return string.format("html.tn-phone:has(#tn-ph-dk .d0:is(%s)) .tn-pane.agent:not(.off)", table.concat(numbers, ", "))
end

--- The sheet with the cards of the chats in `dir`, the latest first, as many as Tern takes.
local function draw(dir: string, limits: Limits, empty: { [number]: boolean }, version: string?): string
	local now, chats, seen = os.time() * 1000, {}, {}
	for _, name in tern.fs.list(dir) do
		local pane = tonumber(string.match(name, "^(%d+)%.json$"))
		local ok, raw = pcall(tern.fs.read, dir .. "/" .. name, MAX_BYTES)
		if pane and ok then
			local m, at = facts.read(raw, now)
			seen[pane] = true
			if m then
				m.empty = empty[pane] and not m.last
				table.insert(chats, { pane = pane, at = at, m = m })
			end
		end
	end
	for pane in empty do
		if not seen[pane] then
			local m = facts.read(facts.blank(now, version), now)
			m.empty = true
			table.insert(chats, { pane = pane, at = now, m = m })
		end
	end
	table.sort(chats, function(a, b)
		return a.at > b.at
	end)
	local out, bytes = {}, 0
	for _, chat in chats do
		local m = chat.m
		local line = facts.status(m, function()
			return limits
		end, now, STEP)
		-- Every change goes over the phone's line as a whole. So the card holds still there, and what changes all the time is left out.
		m.phone, m.still, m.tool, m.began, m.foot = true, true, nil, nil, { m.foot[1] }
		local css = string.format("@scope (%s) {\n%s\n}", shows(chat.pane), (card.sheet(":scope", m, line, "", {})))
		bytes += #css
		if bytes > MOST_BYTES then
			break
		end
		table.insert(out, css)
	end
	return table.concat(out, "\n")
end

local function is_connected(inspected: string): boolean
	for _, client in tern.json.decode(inspected).clients do
		if client.kind == "remote" or client.identity.hops[1].method ~= "local" then
			return true
		end
	end
	return false
end

--- Keeps the sheet at `path` like the pane files in `dir`; `program` is Tern's own command, `version` that of LitCodex.
function phone.start(dir: string, path: string, program: string, version: string?)
	-- Limits no hook has told stand in a chat's input, which only the window half can read.
	local limits: Limits = {}
	local empty: { [number]: boolean } = {} -- the chats without a prompt yet
	tern.on("message", function(ev)
		if type(ev.data) == "table" then
			limits = {}
			for _, name in { "five", "week", "five_reset", "week_reset" } do
				limits[name] = tonumber(ev.data[name])
			end
			empty = {}
			for _, pane in if type(ev.data.empty) == "table" then ev.data.empty else {} do
				empty[pane] = true
			end
		end
		return true
	end)

	-- With a phone there, news goes out at once. Without one it does so now and then: a phone that comes later starts with that.
	local sent: string? = nil
	local at = 0
	local function send(css: string)
		tern.fs.write(path, css)
		sent, at = css, os.time()
		tern.process.run({ program, "plugin", "reload", "litcodex-phone" }, { timeout_ms = 20000 }, function() end)
	end
	local function look()
		tern.timer(LOOK_MS, look)
		pcall(function()
			local css = draw(dir, limits, empty, version)
			if css == sent then
				return
			elseif os.time() - at >= QUIET_SECONDS then
				send(css)
				return
			end
			tern.process.run({ program, "inspect", "--json" }, { timeout_ms = 4000 }, function(result)
				pcall(function()
					if is_connected(result.stdout) then
						send(css)
					end
				end)
			end)
		end)
	end
	tern.timer(0, look)
end

return phone
