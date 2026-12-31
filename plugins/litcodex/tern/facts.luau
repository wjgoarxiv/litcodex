-- What the card and the status line say, read from a pane file. The file is data from outside: only what has the right
-- type passes, and a missing fact stays missing.
local tern = require("tern")
local mark = require("./mark")

local KEPT_MS = 24 * 60 * 60 * 1000
local QUIET_MS = 30 * 60 * 1000 -- Codex tells no hook that a turn was interrupted, so a chat without news is not at work, and neither is a helper
local NEARLY_FULL = 80 -- percent of the context
local LOOKS = { work = true, idle = true, turn = true, done = true, paused = true, review = true, rewind = true }

local function text(value: any): string?
	if type(value) ~= "string" or value == "" then
		return nil
	end
	local short = string.sub(value, 1, 600)
	local whole, bad = utf8.len(short) -- the cut may fall inside a letter
	return if whole then short else string.sub(short, 1, (bad :: number) - 1)
end
local function number(value: any): number?
	return if type(value) == "number" and value == value and math.abs(value) < 1e15 then value else nil
end
local function percent(value: any): number?
	local found = number(value)
	return if found then math.clamp(math.round(found), 0, 100) else nil
end
local function list(value: any, most: number, read: (any) -> any): { any }
	local found = {}
	if type(value) == "table" then
		for k = 1, math.min(#value, most) do
			local item = read(value[k])
			if item ~= nil then
				table.insert(found, item)
			end
		end
	end
	return found
end
local function some(items: { any }): { any }?
	return if #items > 0 then items else nil
end
local function counts(item: any): (number?, number?)
	local done, total = number(item.done), number(item.total)
	if done and total and total > 0 then
		return done, total
	end
	return nil, nil
end

local function read_stage(item: any)
	local name = type(item) == "table" and text(item.name)
	return if name then { name = name, state = text(item.state) or "todo" } else nil
end
local function read_helper(item: any)
	local name = type(item) == "table" and text(item.name)
	if not name then
		return nil
	end
	local done, total = counts(item)
	return { name = name, state = text(item.state) or "running", done = done, total = total }
end
local function read_member(item: any)
	local name, at, seen = type(item) == "table" and text(item.name), type(item) == "table" and number(item.at), type(item) == "table" and number(item.seen)
	if not name or not at or not seen then
		return nil
	end
	return { id = text(item.id) or name, name = name, kind = text(item.kind), task = text(item.task), tool = text(item.tool), runs = item.state == "running", at = at, seen = seen }
end
local function read_skill(item: any)
	local id = type(item) == "table" and text(item.id)
	return if id then { id = id, now = item.now == true } else nil
end
local function read_fact(item: any)
	if type(item) ~= "table" then
		return nil
	end
	local kind, used = item.kind, percent(item.percent)
	if kind == "ctx" and used then
		return { kind = kind, percent = used, size = text(item.size) }
	elseif kind == "limit" and used and text(item.name) then
		return { kind = kind, percent = used, name = text(item.name), ends = number(item["until"]), again = number(item.resets) }
	elseif (kind == "git" or kind == "model") and text(item.text) then
		return { kind = kind, text = text(item.text) }
	end
	return nil
end

local facts = {}

--- The helpers a chat sent out, without those whose end was never told.
local function crew(file: any, now: number): { any }
	local found = {}
	for _, one in list(file.crew, 24, read_member) do
		if not one.runs or now - one.seen < QUIET_MS then
			table.insert(found, one)
		end
	end
	return found
end

-- `4–8 min` or `2–3 h`, of two numbers of seconds.
local function span(times: any): string?
	local low, high = if type(times) == "table" then number(times[1]) else nil, if type(times) == "table" then number(times[2]) else nil
	if not low or not high then
		return nil
	end
	local from, to, unit = math.max(1, low // 60), math.max(1, math.ceil(high / 60)), "min"
	if to >= 90 then
		from, to, unit = math.max(1, math.round(from / 60)), math.round(to / 60), "h"
	end
	return if from >= to then string.format("%d %s", to, unit) else string.format("%d–%d %s", from, to, unit)
end

-- Whose turn it is, when the card does not say what it waits for: how long the work usually takes, that helpers go on, or
-- that the last answer asked nothing. Codex tells nobody what runs in the background, so nothing is said about that.
local function whose(file: any, now: number, quiet: boolean): string?
	if text(file.waiting) or text(file.asks) or file.look == "paused" then
		return nil
	elseif number(file.turn) then
		local left, usual, asked = span(file.left), span(file.usual), if type(file.asked) == "table" then number(file.asked.at) else nil
		if quiet then
			return nil
		elseif left then
			return "about " .. left .. " left"
		elseif usual and asked then
			return if now - asked > file.usual[2] * 1000 then "longer than usual" else "usually " .. usual
		end
		return nil
	end
	for _, one in crew(file, now) do
		if one.runs then
			return "helpers still work"
		end
	end
	return if file.asks == false then "nothing waits for you" else nil
end

--- The facts of a pane file and when it was written; nil when the file is not one of ours or a day old.
function facts.read(raw: string, now: number): (any, number?)
	local good, file = pcall(tern.json.decode, raw)
	if not good or type(file) ~= "table" or file.version ~= 1 or not LOOKS[file.look] then
		return nil
	end
	local at, state = number(file.at), text(file.state)
	if not at or not state or now > at + KEPT_MS then
		return nil
	end
	local done, total = counts(file)
	local blocked = number(file.blocked)
	if not (blocked and total) or blocked < 1 or blocked > total - (done :: number) then
		blocked = nil
	end
	local quiet = now - at >= QUIET_MS
	local tool = nil
	if not quiet and type(file.tool) == "table" and text(file.tool.name) and number(file.tool.at) then
		tool = { name = text(file.tool.name), at = file.tool.at }
	end
	local plugin = text(file.plugin)
	local lit = if type(file.lit) == "table" then file.lit else {}
	local began = if number(lit.at) and now - lit.at < mark.SHOWN_MS then text(lit.name) else nil
	local foot = {}
	for _, fact in list(file.foot, 6, read_fact) do
		-- A quota figure is wrong once its window has started again.
		if not fact.ends or now < fact.ends then
			table.insert(foot, fact)
		end
	end
	if plugin then
		table.insert(foot, { kind = "version", text = "v" .. plugin })
	end
	return {
		look = file.look,
		state = if state == "idle" then "READY" else state,
		title = text(file.title) or "ready",
		stages = some(list(file.stages, 8, read_stage)),
		done = done,
		total = total,
		blocked = blocked,
		next = text(file.next),
		waiting = text(file.waiting),
		note = text(file.note),
		works = number(file.turn) ~= nil and not quiet,
		whose = whose(file, now, quiet),
		tool = tool,
		helpers = list(file.helpers, 3, read_helper),
		more = number(file.more) or 0,
		lanes = some(list(file.lanes, 5, text)),
		skills = some(list(file.skills, 4, read_skill)),
		foot = foot,
		still = quiet or file.still == true,
		handoff = percent(file.handoff),
		last = text(file.last),
		began = began, -- the workflow a prompt just started
	}, at
end

--- What the list in the sidebar says of a chat beside that: what its last answer asked, a parked step, whether and when its
--- turn was over, how full its context is once that is nearly full, and its helpers.
function facts.chat(raw: string, now: number): any
	local m, at = facts.read(raw, now)
	if m then
		local file = tern.json.decode(raw)
		m.asks, m.parked, m.crew = text(file.asks), text(file.parked), crew(file, now)
		m.over, m.at = number(file.turn) == nil, at
		for _, fact in m.foot do
			if fact.kind == "ctx" and fact.percent >= NEARLY_FULL then
				m.full = fact.percent
			end
		end
	end
	return m
end

--- A file for a chat that is still empty: Codex runs its first hook only with the first prompt.
function facts.blank(now: number, version: string?): string
	return tern.json.encode({ version = 1, at = now, look = "idle", state = "idle", note = "no skill yet · type `lit <task>` to start one", plugin = version })
end

local WEEK = { Sun = 1, Mon = 2, Tue = 3, Wed = 4, Thu = 5, Fri = 6, Sat = 7 }

--- The moment a limit is reset, in ms, from the help text of the chat's input: `Resets at Sat 22:00`, in this computer's time.
function facts.reset(help: string, now: number): number?
	local hours, minutes, tail = string.match(help, "(%d%d?):(%d%d)%s*(%a?)")
	if not hours then
		return nil
	end
	local date = os.date("*t", now // 1000)
	local hour = tonumber(hours) :: number
	tail = string.lower(tail)
	if string.match(help, "%d%s*[AaPp]%.?[Mm]") then
		hour = hour % 12 + (if tail == "p" then 12 else 0)
	end
	local day: number? = nil
	for name, number_of in WEEK do
		if string.match(help, "%f[%a]" .. name .. "%f[%A]") then
			day = number_of
		end
	end
	local round = if day then 7 * 1440 else 1440
	local wait = (hour - date.hour) * 60 + (tonumber(minutes) :: number) - date.min + (if day then (day - date.wday) * 1440 else 0)
	return (now // 1000 - date.sec + ((wait - 1) % round + 1) * 60) * 1000
end

-- How long it is until then: `3d6h`, `2h5m`, `45m`; `step` is the number of minutes it moves by.
local function time_until(moment: number?, now: number, step: number): string?
	if not moment or moment <= now then
		return nil
	end
	local all = math.ceil((moment - now) // 60000 / step) * step
	local days, hours = all // 1440, all // 60
	return if days > 0 then string.format("%dd%dh", days, hours % 24) elseif hours > 0 then string.format("%dh%dm", hours, all % 60) else all .. "m"
end

--- What the status line says beside the last request. `input` reads the chat's own input, for what no hook has told of the limits.
function facts.status(m: any, input: () -> { [string]: number? }, now: number, step: number?): any
	local line: any = { handoff = m.handoff, five = { name = "5h" }, week = { name = "1w" } }
	for _, fact in m.foot do
		if fact.kind == "limit" then
			line[if fact.name == "5h" then "five" else "week"] = fact
		else
			line[fact.kind] = fact
		end
	end
	if not (line.five.percent and line.week.percent and line.five.again and line.week.again) then
		local seen = input()
		line.five.percent = line.five.percent or seen.five
		line.week.percent = line.week.percent or seen.week
		line.five.again = line.five.again or seen.five_reset
		line.week.again = line.week.again or seen.week_reset
	end
	line.five.left = time_until(line.five.again, now, step or 1)
	line.week.left = time_until(line.week.again, now, step or 1)
	return line
end

return facts
