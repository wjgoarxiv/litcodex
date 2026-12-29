-- The LIT card of the focused pane. LitCodex's hooks leave one small file per pane; this reads the focused pane's file
-- when the focus moves and once a second, and draws only when something on the card changed. No file, a broken one or
-- one older than a day: no card, and no room taken for one.
local tern = require("tern")

local MAX_BYTES = 64 * 1024
local KEPT_MS = 24 * 60 * 60 * 1000
local ROW = 20 -- px, the height of a row in card.css
local LOOKS = { work = true, idle = true, turn = true, done = true, paused = true, review = true, rewind = true }

-- The bar's own row is 26 px high; the variable is Tern's own for the room under the panes. Should Tern rename it, or the
-- window be low, the bar keeps its one row and the card shows its first line there.
local ROOM = [[
html.tn-widgets:not(.lay-dock) { --litcodex-room: %dpx; --tn-wg-lift: calc(var(--litcodex-room) * var(--tn-zoom, 1)); }
@media (max-height: 519px) { html.tn-widgets:not(.lay-dock) { --litcodex-room: 0px; } }
html.tn-widgets #widgetbar:has(.plugin-mount[data-plugin='litcodex']):not(.editing) {
	align-items: stretch;
	padding-bottom: 0;
	.wg-row { height: 100%%; }
}
]]

local function folder(): string
	local ok, dir = pcall(function()
		return tern.json.decode(tern.fs.read("config.json", MAX_BYTES)).dir
	end)
	if ok and type(dir) == "string" and dir ~= "" then
		return dir
	end
	return (tern.getenv("HOME") or "") .. "/.codex/litcodex/tern"
end

-- The file is data from outside: only what has the right type reaches the card, and a missing fact stays missing.
local function text(value: any): string?
	return if type(value) == "string" and value ~= "" then string.sub(value, 1, 400) else nil
end
local function number(value: any): number?
	return if type(value) == "number" and value == value and math.abs(value) < 1e15 then value else nil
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
	local kind, percent = item.kind, number(item.percent)
	if kind == "ctx" and percent then
		return { kind = kind, percent = percent, size = text(item.size) }
	elseif kind == "limit" and percent and text(item.name) then
		return { kind = kind, percent = percent, name = item.name, ends = number(item["until"]) }
	elseif (kind == "git" or kind == "model") and text(item.text) then
		return { kind = kind, text = item.text }
	end
	return nil
end

-- What the card shows for a pane file, and the time it ends; nothing when the file is not one of ours.
local function facts(raw: string): (any, number)
	local file = tern.json.decode(raw)
	if type(file) ~= "table" or file.version ~= 1 or not number(file.at) or not LOOKS[file.look] or not text(file.state) then
		return nil, 0
	end
	local done, total = counts(file)
	local tool = nil
	if type(file.tool) == "table" and text(file.tool.name) and number(file.tool.at) then
		tool = { name = text(file.tool.name), at = file.tool.at }
	end
	local plugin = text(file.plugin)
	return {
		look = file.look,
		state = text(file.state),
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
		foot = list(file.foot, 6, read_fact),
		plugin = plugin and "v" .. plugin,
	},
		file.at + KEPT_MS
end

local function clock(ms: number): string
	local all = math.max(0, ms // 1000)
	local h, m, s = all // 3600, all // 60 % 60, all % 60
	return if h > 0 then string.format("%d:%02d:%02d", h, m, s) else string.format("%d:%02d", m, s)
end

local dir = folder()
local kept, fold = pcall(tern.kv.get, "folded")
local folded = kept and fold == true
local seen: string? = nil
local shown: any = nil -- the facts on the card, nil without a card
local ends = 0
local due = math.huge -- when the next quota figure on the card goes stale
local mounted = false
local drawn = 0 -- the second the clock on the card stands at
local height = -1

local function room(rows: number)
	local px = if folded then 0 else rows * ROW - 20
	if px ~= height then
		height = px
		tern.css("room", string.format(ROOM, px))
	end
end

local function model(now: number)
	local card = table.clone(shown)
	card.folded = folded
	if shown.tool then
		card.tool = { name = shown.tool.name, time = clock(now - shown.tool.at) }
	end
	card.foot, due = {}, math.huge
	for _, fact in shown.foot do
		-- A quota figure is wrong once its window has started again.
		if not fact.ends or now < fact.ends then
			due = math.min(due, fact.ends or due)
			table.insert(card.foot, fact)
		end
	end
	if shown.plugin then
		table.insert(card.foot, { kind = "version", text = shown.plugin })
	end
	return card
end

local function hide()
	mounted, height = false, -1
	tern.ui.unmount("card")
	tern.css("room", "")
	tern.chrome.refresh() -- the widget bar opens and closes only when Tern draws it again
end

local function draw(now: number)
	room(5 + #shown.helpers)
	if mounted then
		tern.ui.update("card", model(now))
		return
	end
	mounted = true
	tern.ui.mount("card", {
		ui = "card",
		slot = "statusbar.widget",
		model = model(now),
		event = function(ev)
			if ev.ev == "fold" and shown then
				folded = not folded
				pcall(tern.kv.set, "folded", folded)
				draw(os.time() * 1000)
			end
		end,
		-- A card that failed stays away until the chat writes new facts; Tern would show its error text in the bar.
		closed = function()
			shown = nil
			hide()
		end,
	})
	tern.chrome.refresh()
end

local function look(cx)
	local pane = cx.session:focused()
	local ok, raw = false, nil
	if pane then
		ok, raw = pcall(tern.fs.read, string.format("%s/%d.json", dir, pane), MAX_BYTES)
	end
	raw = if ok then raw else nil
	local now = os.time() * 1000
	local changed = raw ~= seen
	if changed then
		seen, shown, ends = raw, nil, 0
		if raw then
			local good, found, stop = pcall(facts, raw)
			if good and found then
				shown, ends = found, stop
			end
		end
	end
	if shown == nil or now > ends then
		if mounted then
			hide()
		end
	elseif changed or not mounted or now >= due or (shown.tool and drawn ~= now) then
		drawn = now
		draw(now)
	end
end

local function tick(cx)
	pcall(look, cx)
	tern.timer(1000, tick)
end
tern.timer(0, tick)
tern.on("focus", function(_, cx)
	pcall(look, cx)
end)
