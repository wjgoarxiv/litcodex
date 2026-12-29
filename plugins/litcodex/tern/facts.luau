-- What the card and the status line say, read from a pane file. The file is data from outside: only what has the right
-- type passes, and a missing fact stays missing.
local tern = require("tern")

local KEPT_MS = 24 * 60 * 60 * 1000
local QUIET_MS = 30 * 60 * 1000 -- Codex tells no hook that a turn was interrupted, so a chat without news is not at work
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
		return { kind = kind, percent = used, name = text(item.name), ends = number(item["until"]) }
	elseif (kind == "git" or kind == "model") and text(item.text) then
		return { kind = kind, text = text(item.text) }
	end
	return nil
end

local facts = {}

--- The facts of a pane file; nil when the file is not one of ours or a day old.
function facts.read(raw: string, now: number): any
	local good, file = pcall(tern.json.decode, raw)
	if not good or type(file) ~= "table" or file.version ~= 1 or not LOOKS[file.look] then
		return nil
	end
	local at, state = number(file.at), text(file.state)
	if not at or not state or now > at + KEPT_MS then
		return nil
	end
	local done, total = counts(file)
	local quiet = now - at >= QUIET_MS
	local tool = nil
	if not quiet and type(file.tool) == "table" and text(file.tool.name) and number(file.tool.at) then
		tool = { name = text(file.tool.name), at = file.tool.at }
	end
	local plugin = text(file.plugin)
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
		state = state,
		title = text(file.title) or "LitCodex",
		stages = some(list(file.stages, 8, read_stage)),
		done = done,
		total = total,
		next = text(file.next),
		waiting = text(file.waiting),
		note = text(file.note),
		tool = tool,
		helpers = list(file.helpers, 3, read_helper),
		more = number(file.more) or 0,
		lanes = some(list(file.lanes, 5, text)),
		skills = some(list(file.skills, 4, read_skill)),
		foot = foot,
		still = quiet or file.still == true,
		handoff = percent(file.handoff),
		last = text(file.last),
	}
end

--- What the status line says beside the last request. `input` reads the chat's own input, for a limit no hook has told.
function facts.status(m: any, input: () -> { five: number?, week: number? }): any
	local line: any = { handoff = m.handoff, five = { name = "5h" }, week = { name = "1w" } }
	for _, fact in m.foot do
		if fact.kind == "limit" then
			line[if fact.name == "5h" then "five" else "week"] = fact
		else
			line[fact.kind] = fact
		end
	end
	if not line.five.percent or not line.week.percent then
		local seen = input()
		line.five.percent = line.five.percent or seen.five
		line.week.percent = line.week.percent or seen.week
	end
	return line
end

return facts
