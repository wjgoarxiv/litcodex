-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for the chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in the chat's own flow: it moves with the input, covers
-- nothing and goes with the sheet. All of its letters have one colour, so the words are pictures, and only the running
-- tool with its clock is text: a picture that changed every second would blink. What moves is a film without letters
-- under them (evening.luau, glow.luau).

local evening = require("./evening")
local glow = require("./glow")
local mark = require("./mark")
local room = require("./room")

local CELL = 7.2 -- px, the width of a letter at 12 px in Tern's own mono face
local ROW = 20 -- px
local INDENT = 2 -- cells between the border and the words
local PHONE = 43 -- cells, what a row of a phone holds
local RIGHT = 380 -- px, the picture at the right end of the card
local NARROW, LOW = 600, 460 -- px of the chat: under these there is no sun, and one row above and one below

type Look = { moves: boolean?, lead: string, edge: { string }, chip: { string }, sun: { string }, sea: { string }, task: { string }?, pill: { string }?, light: { edge: { string }, sun: { string }, sea: { string } }? }
type Part = { text: string, ink: string, at: number, wide: number, fill: string?, share: number?, live: string? }

local INKS = {
	dark = {
		ink = "#e8ecf4", dim = "#7d8590", rail = "#46505c", track = "#2a2340", chip = "#2b2f38", chip_ink = "#c3cad4", night = "#0b0f14",
		flame = "#ff6337", rose = "#ff4c66", pink = "#ff2d95", plum = "#d85cd0", violet = "#b48cff", cyan = "#5fd7ff",
		green = "#6bdb8f", amber = "#ffaf3c", red = "#ff5f5f",
		lanes = { "#5fd7ff", "#b48cff", "#ff6fae", "#6bdb8f", "#ffd75f" },
	},
	light = {
		ink = "#1f2430", dim = "#5f6672", rail = "#c3cad4", track = "#ddd6ee", chip = "#e4e6ea", chip_ink = "#40474f", night = "#0b0f14",
		flame = "#bd3f0b", rose = "#c02a42", pink = "#c0186b", plum = "#93309e", violet = "#6a3fd1", cyan = "#006f99",
		green = "#17783f", amber = "#9a5b00", red = "#c42f2f",
		lanes = { "#006f99", "#6a3fd1", "#c0417a", "#17783f", "#a07a00" },
	},
}
local STAGE_INKS = { "flame", "rose", "pink", "plum", "violet", "cyan" }

-- The border from left to right, what leads, the stage at work, and the sun with its sea.
local DUSK, DUSK_SEA = { "#7dcfff", "#7aa2f7", "#c890dc" }, { "#f7768e", "#bb9af7", "#7aa2f7", "#7dcfff", "#3d59a1" }
local GOLD, GOLD_SEA = { "#ffc95a", "#ffaf3c", "#e08a1e" }, { "#ffd98a", "#ffaf3c", "#e08a1e", "#9a6420", "#5a4020" }
local NEON = { "#ff2d95", "#b48cff", "#5fd7ff" }
local WARM = { "#ffaf3c", "#ffd080", "#ffaf3c" }
local EMBER = { "#ff6337", "#ffaf3c" }
local WORK: Look = { moves = true, lead = "cyan", edge = NEON, chip = { "#b48cff", "#5fd7ff" }, sun = DUSK, sea = DUSK_SEA }
local LOOKS: { [string]: Look } = {
	work = WORK,
	review = WORK,
	idle = {
		lead = "dim", edge = { "#82305a", "#67578c", "#3f7286" }, chip = WORK.chip, sun = { "#466f82", "#46587f", "#6b5276" }, sea = { "#6b5276", "#5d5c86", "#46587f", "#466f82", "#30405e" },
		light = { edge = { "#d9a3bf", "#b9a9dc", "#9cc4d4" }, sun = { "#bfe0ee", "#bccaec", "#e0cbe6" }, sea = { "#d3b9dc", "#b9b0d2", "#aebce0", "#a9cfe0", "#c3cbe0" } },
	},
	turn = { lead = "amber", edge = WARM, chip = { "#ff9a3c", "#ffc95a" }, pill = { "#ffc95a", "#ffaf3c" }, task = EMBER, sun = GOLD, sea = GOLD_SEA },
	paused = { lead = "amber", edge = WARM, chip = { "#8a7350", "#a58a5e" }, task = EMBER, sun = GOLD, sea = GOLD_SEA },
	done = { lead = "green", edge = { "#5fd7ff", "#6bdb8f", "#5fd7ff" }, chip = { "#5fd7ff", "#6bdb8f" }, task = { "#5fd7ff", "#6bdb8f" }, sun = { "#d6f5aa", "#96e696", "#6bdb8f" }, sea = { "#d6f5aa", "#6bdb8f", "#5fd7ff", "#7aa2f7", "#3d59a1" } },
	rewind = { moves = true, lead = "violet", edge = { "#ff2d95", "#ffd23c", "#9b6bff" }, chip = { "#ff2d95", "#5fd7ff" }, pill = { "#ff2d95", "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff", "#9b6bff" }, sun = DUSK, sea = DUSK_SEA },
}
local PILL = { "#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e" }
local STATE_SIGNS = { idle = " ○", done = " ✓", rewind = "" }
local HELPERS = { running = { "●", "green" }, waiting = { "○", "dim" }, back = { "✓", "green" }, failed = { "✗", "red" }, blocked = { "!", "amber" } }
local EMPTY_PATH = { "○ PLAN", "○ WORK", "○ REVIEW" }
local SPINNER = { "⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏" }

-- Hangul and Han come from a face narrower than two cells, an emoji from one wider than a cell.
local function width_of(code: number): number
	if code >= 0x1F000 then
		return 1.667
	elseif code >= 0x1100 and (code <= 0x11FF or (code >= 0x2E80 and code <= 0xD7A3) or (code >= 0xF900 and code <= 0xFAFF) or (code >= 0xFF00 and code <= 0xFF60)) then
		return 1.445
	end
	return 1
end
local function cells(text: string): number
	local wide = 0
	for _, code in utf8.codes(text) do
		wide += width_of(code)
	end
	return wide
end
local function cut(text: string, most: number): string
	if cells(text) <= most then
		return text
	end
	local wide = 1
	for at, code in utf8.codes(text) do
		wide += width_of(code)
		if wide > most then
			return string.sub(text, 1, at - 1) .. "…"
		end
	end
	return text
end

-- A row of words, each at its cell.
local Row = {}
Row.__index = Row
local function row(at: number?)
	return setmetatable({ parts = {} :: { Part }, at = at or 0 }, Row)
end
-- `live` names what moves while Codex works: a badge, or a rail a light walks along.
function Row.put(self: any, text: string, ink: string, fill: string?, share: number?, live: string?)
	local wide = cells(text)
	table.insert(self.parts, { text = text, ink = ink, at = self.at, wide = wide, fill = fill, share = share, live = live })
	self.at += wide
	return self
end
function Row.gap(self: any, n: number?)
	self.at += n or 1
	return self
end
function Row.to(self: any, at: number)
	self.at = math.max(self.at, at)
	return self
end
function Row.chip(self: any, text: string, ink: string, fill: string, live: string?)
	return self:gap():put(text, ink, fill, nil, live):gap()
end
function Row.bar(self: any, share: number, wide: number, fill: string)
	return self:put(string.rep(" ", wide), "ink", fill, math.clamp(share, 0, 100))
end
-- What stands between backticks is a command and drawn bright.
function Row.sentence(self: any, text: string, ink: string, bright: string)
	for plain, command in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		if plain ~= "" then
			self:put(plain, ink)
		end
		if command ~= "" then
			self:put(command, bright)
		end
	end
	return self
end

local ENTITIES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;" }
local function safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), '[&<>"]', ENTITIES))
end

local URL = { ["%"] = "%25", ["#"] = "%23", ['"'] = "'" } -- letters come here with their quotes escaped
local function picture(wide: number, high: number, body: string): string
	local svg = string.format(
		'<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%d" font-family="Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace" font-size="12" font-weight="500" xml:space="preserve">%s</svg>',
		wide, high, body
	)
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#"]', URL) .. '")'
end

local function gradient(id: string, colours: { string }): string
	local stops = {}
	for k, colour in colours do
		stops[k] = string.format('<stop offset="%.2f" stop-color="%s"/>', (k - 1) / (#colours - 1), colour)
	end
	return string.format('<linearGradient id="%s">%s</linearGradient>', id, table.concat(stops))
end

-- The rows as shapes: pills and gauges first, the letters over them. A badge that moves is a film of its own below them.
local function draw(rows: { any }, ink: any, look: Look, moving: boolean?): string
	local gradients: { [string]: { string }? } = { lit = look.pill or PILL, now = look.chip, task = look.task or NEON, ctx = { "#8f6bff", "#b48cff" } }
	local shapes = {}
	local letters = {}
	for k, one in rows do
		local y = (k - 1) * ROW
		for n, part in one.parts do
			local x, wide = part.at * CELL, part.wide * CELL
			local fill = part.fill and (ink[part.fill] or part.fill)
			local id = fill and string.match(fill, "^url%(#(%a+)%)$")
			local colours = id and gradients[id]
			if colours then
				table.insert(shapes, gradient(id, colours)) -- once, and only where a pill or a gauge uses it
				gradients[id] = nil
			end
			if part.share then
				local clip = string.format("g%d-%d", k, n)
				table.insert(shapes, string.format('<clipPath id="%s"><rect x="%.1f" y="%d" width="%.1f" height="11" rx="5.5"/></clipPath><g clip-path="url(#%s)">', clip, x, y + 5, wide, clip))
				table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/>', x, y + 5, wide, ink.track))
				table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/></g>', x, y + 5, wide * part.share / 100, fill))
			else
				if fill and not (moving and part.live) then
					table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="18" rx="9" fill="%s"/>', x - 6.5, y + 1, wide + 13, fill))
				end
				table.insert(letters, string.format('<text x="%.1f" y="%d" fill="%s"%s>%s</text>', x, y + 14, ink[part.ink], if part.ink == "night" then ' font-weight="700"' else "", safe(part.text)))
			end
		end
	end
	return table.concat(shapes) .. table.concat(letters)
end

local function heat(percent: number, calm: string): string
	return if percent >= 90 then "red" elseif percent >= 70 then "amber" else calm
end
local function widest(rows: { any }): number
	local wide = 0
	for _, one in rows do
		wide = math.max(wide, one.at)
	end
	return wide * CELL + 40
end

-- How far the work is. On a `phone` the stages that find no place in one row go on in the next.
local function path(stages: { any }?, phone: boolean?): { any }
	local one = row(INDENT)
	local rows = { one }
	if not stages then
		for k, name in EMPTY_PATH do
			if k > 1 then
				one:gap():put("──", "rail"):gap()
			end
			one:put(name, "dim")
		end
		return rows
	end
	for k, stage in stages do
		local before = if k > 1 then stages[k - 1] else nil
		if before then
			local passed = before.state == "done"
			if phone and one.at + 4 + cells(stage.name) + (if stage.state == "now" or stage.state == "done" then 2 else 0) > PHONE then
				one = row(INDENT)
				table.insert(rows, one)
			else
				one:gap()
			end
			one:put(if passed then "━━" else "──", if passed then STAGE_INKS[(k - 2) % #STAGE_INKS + 1] else "rail", nil, nil, if stage.state == "now" then "rail" else nil):gap()
		end
		if stage.state == "now" then
			one:chip(stage.name, "night", "url(#now)", "stage")
		elseif stage.state == "done" then
			one:put(stage.name .. " ✓", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		else
			one:put(stage.name, "dim")
		end
	end
	return rows
end

local function step(one: any, m: any, lead: string)
	if m.total or m.waiting or m.next or (m.note and m.skills) then
		one:put("└", "dim"):gap()
	end
	if m.total then
		one:put("task", "dim"):gap():put(string.format("%d/%d", m.done, m.total), "ink"):gap():bar(100 * m.done / m.total, 6, "url(#task)"):gap()
	end
	if m.waiting then
		one:sentence(m.waiting, "ink", lead)
	elseif m.next then
		one:put(if m.phone then "▸" else "next ▸", "dim"):gap():put(if m.phone then cut(m.next, PHONE + 3 - one.at) else m.next, "ink")
	elseif m.note and m.skills then
		one:sentence(m.note, "dim", lead)
	end
	return one
end

local function helper(one: any, h: any, last: boolean, more: number, counted: boolean, phone: boolean?)
	local sign = HELPERS[h.state] or HELPERS.running
	one:put(if last then "└─" else "├─", "dim"):gap():put(sign[1], sign[2]):gap():put(cut(h.name, 20), "ink"):to(28)
	if phone then
		if h.total then
			one:put(string.format("%d/%d", h.done, h.total), "ink"):gap()
		end
	elseif h.total then
		one:bar(100 * h.done / h.total, 4, "green"):gap():put(string.format("%d/%d", h.done, h.total), "ink")
	else
		one:put("━━━━", if h.state == "back" then "green" else "rail", nil, nil, if h.state == "running" then "rail" else nil)
	end
	one:to(if phone then 28 elseif counted then 39 else 33):put(h.state, sign[2])
	if last and more > 0 then
		one:gap(2):put(string.format("+%d more", more), "dim")
	end
	return one
end

local function skills(one: any, m: any)
	if m.skills then
		one:put("skills", "dim")
		for _, skill in m.skills do
			one:gap()
			if skill.now then
				one:chip(skill.id, "night", if m.look == "turn" then "#ffc95a" else "#5fd7ff", "skill")
			else
				one:chip(skill.id, "chip_ink", "chip")
			end
		end
	elseif m.note then
		one:sentence(m.note, "dim", "cyan")
	end
	return one
end

-- The rows between the two edges of the card.
local function body(m: any, lead: string): { any }
	local rows = path(m.stages, m.phone)
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		table.insert(rows, step(row(INDENT), m, lead))
	end
	-- The states stand under each other, behind the rails or behind the counts when any helper has one.
	local counted = false
	for _, one in m.helpers do
		counted = counted or one.total ~= nil
	end
	for k, one in m.helpers do
		table.insert(rows, helper(row(INDENT), one, k == #m.helpers, m.more, counted, m.phone))
	end
	local last = skills(row(INDENT), m)
	if m.whose then
		-- Under the hint of a card without a skill a row is free anyway.
		if #rows == 1 and not m.skills and m.note or m.phone and last.at + 3 + cells(m.whose) > PHONE then
			table.insert(rows, last)
			last = row(INDENT)
		end
		last:put((if #last.parts > 0 then " · " else "") .. m.whose, "dim")
	end
	table.insert(rows, last)
	if #rows == 2 then
		table.insert(rows, row()) -- the sun is three rows high
	end
	return rows
end

-- The first `most` facts of the card's lower edge.
local function foot(told: { any }, most: number)
	local one = row(INDENT)
	for k = 1, most do
		local fact = told[k]
		if k > 1 then
			one:put(" · ", "dim")
		end
		if fact.kind == "ctx" then
			one:put("ctx ", "dim"):put(fact.percent .. "%", heat(fact.percent, "cyan")):gap():bar(fact.percent, 6, heat(fact.percent, "url(#ctx)"))
			if fact.size then
				one:gap():put(fact.size, "dim")
			end
		elseif fact.kind == "git" then
			one:put("git ", "dim"):put(cut(fact.text, 28), "cyan")
		else
			one:put(fact.text, if fact.kind == "version" then "dim" else "ink")
		end
	end
	return one:gap()
end

-- The status line: what the terminal's says, in its order. `wrapped` puts the limits and what comes after them
-- in a second row, for a chat too narrow for one. On a phone, or `short`, a part that finds no place in its row begins the next one.
local function status(line: any, wrapped: boolean, short: boolean?): { any }
	local parts = {}
	if line.model then
		table.insert(parts, function(one)
			one:put(line.model.text, "violet")
		end)
	end
	local function meter(name: string, percent: number?, calm: string, fill: string, size: string?, left: string?)
		table.insert(parts, function(one)
			one:put(name .. " ", "violet")
			if percent then
				one:bar(percent, 4, heat(percent, fill)):gap()
			end
			one:put(if percent then percent .. "%" else "--%", if percent then heat(percent, calm) else "violet")
			if size then
				one:put("/" .. size, "violet")
			end
			if left then
				one:put(" ↻ " .. left, "dim")
			end
		end)
	end
	local ctx = line.ctx or {}
	meter("ctx", ctx.percent, "violet", "url(#ctx)", ctx.size)
	if line.handoff then
		table.insert(parts, function(one)
			one:put(string.format("handoff@%d%%", line.handoff), "violet")
		end)
	end
	local turn = if wrapped and not short then #parts + 1 else nil
	meter(line.five.name, line.five.percent, "green", "green", nil, line.five.left)
	meter(line.week.name, line.week.percent, "green", "green", nil, line.week.left)
	if line.git then
		table.insert(parts, function(one)
			one:put("git ", "dim"):put(cut(line.git.text, 28), "cyan")
		end)
	end
	local one = row():chip(if line.version then "🔥LIT " .. line.version.text else "🔥LIT", "night", "url(#lit)")
	local rows = { one }
	for k, part in parts do
		local probe = row()
		part(probe)
		if k == turn or wrapped and short and one.at + 3 + probe.at > PHONE + 6 then
			one = row(1)
			table.insert(rows, one)
		else
			one:put(" │ ", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		end
		part(one)
	end
	return rows
end

-- The line in the upper edge: the border's colours, or the five lanes of a review.
local function upper(m: any, ink: any, edge: { string }): string
	if not m.lanes then
		return string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
	end
	local stops = {}
	for k, lane in m.lanes do
		local colour = if lane == "todo" then ink.rail elseif lane == "fail" then ink.red else ink.lanes[k]
		if lane == "running" then
			colour ..= "80"
		end
		local from = 100 * (k - 1) / #m.lanes
		table.insert(stops, string.format("%s %.1f%% %.1f%%, transparent %.1f%% %.1f%%", colour, from, from + 100 / #m.lanes - 1, from + 100 / #m.lanes - 1, from + 100 / #m.lanes))
	end
	return string.format("linear-gradient(90deg, %s)", table.concat(stops, ", "))
end

-- A length in the input's part, which Tern enlarges with the chat's text; a phone's card is taken back to its own size.
local function grown(n: number): string
	return string.format("%.1fpx", n)
end
local function kept(n: number): string
	return string.format("calc(%.1fpx / var(--sf-zoom, 1))", n)
end

local BOX = 'content: ""; display: block; box-sizing: border-box; background-repeat: no-repeat;'
local FADE = "linear-gradient(90deg, #000 calc(100% - 16px), transparent)"
local WHOLE = "linear-gradient(#000, #000)"
local ASIDE = "var(--litcodex-aside)"

-- The running tool stands in the third row; from two helpers on, the sun has sunk below it.
local function tool_aside(m: any): string
	return if #m.helpers < 2 then ASIDE else "16px"
end

-- What moves on the card: its badges and the rails a light walks along.
local function movers(rows: { any }, look: Look, fresh: { [string]: boolean }): ({ glow.Badge }, { glow.Light })
	local badges: { glow.Badge }, lights: { glow.Light } = {}, {}
	local fills = { brand = look.pill or PILL, stage = look.chip, skill = { "#5fd7ff", "#5fd7ff" } }
	local breaths = { brand = 0.26, stage = 0.22, skill = 0 }
	for k, one in rows do
		for _, part in one.parts do
			local x, y = part.at * CELL, (k - 1) * ROW
			if part.live == "rail" then
				table.insert(lights, { x = x, y = y + 9, wide = CELL, cells = math.round(part.wide), late = k * 0.17 })
			elseif part.live then
				table.insert(badges, { x = x - 6.5, y = y + 1, wide = part.wide * CELL + 13, fill = fills[part.live], breath = breaths[part.live], sweep = part.live ~= "brand", fresh = fresh[part.text] == true })
			end
		end
	end
	return badges, lights
end

local function joined(...: { string }): string
	local all = {}
	for _, one in { ... } do
		table.move(one, 1, #one, #all + 1, all)
	end
	return table.concat(all, ", ")
end

local card = {}

--- Whether the card of these facts moves: only while Codex works, and not where the user asked for stillness.
function card.moves(m: any): boolean
	return LOOKS[m.look].moves == true and not m.still
end

--- The evening of a look by day or by night. It is the same in every chat, so the page has each of them once.
function card.evening(look: string, theme: string, moves: boolean): string
	local whole = LOOKS[look]
	local own = if theme == "light" and whole.light then whole.light else whole
	local wide, high, shapes = evening.film(own.sun, own.sea, if theme == "light" then "#d5dae2" else "#30363d", not moves)
	local film = picture(wide, high, table.concat(shapes))
	return string.format("html { --litcodex-%s-%s-%s: %s; }\n%s", look, if moves then "film" else "still", theme, film, evening.KEYFRAMES)
end

--- The sheet for the pane `where` selects, and its pictures, which Tern should have read before the sheet comes. `round`
--- names the animations of this card, and `fresh` has the badges that open with it.
function card.sheet(where: string, m: any, line: any, round: string, fresh: { [string]: boolean }): (string, { string })
	local look, moves = LOOKS[m.look], card.moves(m)
	local size: room.Room = m.room or room.PHONE
	local px = if m.room then grown else kept
	local frame = size.side + 8 -- px, how much wider a chat is than its card
	-- A width or a height of the chat itself, which is not enlarged.
	local function seen(n: number): string
		return string.format("%.0fpx", n * size.scale)
	end
	-- A chat stays high enough for the whole card at a larger font until the card and the input, 300 px of it, do not fit.
	local lowest = string.format("%.0fpx", math.max(LOW, 300 * size.scale))
	local dock, chat = where .. " .sf-dock", where .. " .tv-dock"
	local above, sky, below, live = dock .. "::before", chat .. "::before", dock .. "::after", chat .. "::after"
	local state = m.state .. (STATE_SIGNS[m.look] or " ●")
	local ends = (cells(state) + 3.4) * CELL -- px the state takes at the right end

	local head = row(INDENT):chip("🔥 LIT", "night", "url(#lit)", "brand"):gap():put("·", "dim"):gap():put(cut(m.title, 40), look.lead):gap()
	local rows = body(m, look.lead)
	table.insert(rows, 1, head)
	local low = #rows * ROW -- where the lower edge begins
	local high, wide = low + ROW, widest(rows)
	local from = head.at * CELL

	local short = row():chip("🔥 LIT", "night", "url(#lit)"):gap():put("· ", "dim"):put(cut(m.title, 40), look.lead)
	if m.waiting then
		short:put(" · ", "dim"):sentence(m.waiting, "ink", look.lead)
	elseif m.total then
		short:gap():put(string.format("%d/%d", m.done, m.total), "ink")
	end

	-- In a narrow chat the facts of the lower edge go one by one, each as a whole and the last first.
	-- The limits stand in the status line only.
	local feet, told = {}, {}
	for _, fact in m.foot do
		if fact.kind ~= "limit" then
			table.insert(told, fact)
		end
	end
	for most = #told, math.min(1, #told), -1 do
		table.insert(feet, foot(told, most))
	end
	-- The status line goes on in a second row where the chat is too narrow for one; one longer than a card always does.
	local single, double, folded = status(line, m.phone == true, m.phone), status(line, true, m.phone), status(line, true, true)
	local need = single[1].at * CELL + 16 -- its last 16 px fade out
	local two = if m.phone or need > size.most then 99999 else need - 20 + size.side
	-- And in as many rows as it needs where two are too narrow as well, which a phone always has.
	local more = if m.phone then 0 else math.max(double[1].at, double[2].at) * CELL + size.side - 4
	local last = if m.last then row(2):put("└─ ", "dim"):put(cut(m.last, if m.phone then PHONE else 89), "dim") else nil
	local under = if last then 2 * ROW else ROW

	-- A picture is named once, as a property of the chat: more than one rule uses it.
	local pictures: { string } = {}
	local named = { dark = {}, light = {} } :: { [string]: { string } }
	local function own(theme: string, w: number, h: number, shapes: string): string
		local url = picture(w, h, shapes)
		table.insert(pictures, url)
		local name = "--litcodex-" .. #pictures
		table.insert(named[theme], name .. ": " .. url .. ";")
		return "var(" .. name .. ")"
	end

	-- What moves lies under the words and over the lines of the edges, each with its place in every step of the animation.
	local badges, lights = {}, {}
	if moves then
		badges, lights = movers(rows, look, fresh)
	end
	local films, film_sizes, film_places = {}, {}, {}
	local opens = false
	for _, badge in badges do
		local w, h, shapes = glow.film(badge, high)
		table.insert(films, own("dark", w, h, table.concat(shapes)))
		table.insert(film_sizes, px(w) .. " " .. px(h))
		table.insert(film_places, px(badge.x) .. " " .. px(badge.y))
		opens = opens or badge.fresh
	end
	for _, light in lights do
		table.insert(films, "linear-gradient(rgba(255, 255, 255, 0.85), rgba(255, 255, 255, 0.85))")
		table.insert(film_sizes, px(light.wide) .. " 2px")
		table.insert(film_places, "-20px 0")
	end
	for _ = 1, if moves then 2 else 0 do
		table.insert(film_sizes, px(glow.COMET) .. " 2px")
		table.insert(film_places, "-200px 0")
	end

	local tight = from + ends + frame -- under this the title needs the place of the state, whose colour is left
	local rise = if m.room then "var(--litcodex-rise, 0px)" else "calc(var(--litcodex-rise, 0px) / var(--sf-zoom, 1))"
	local function images(theme: string): string
		local ink = (INKS :: any)[theme]
		local edge = if theme == "light" and look.light then look.light.edge else look.edge
		local out = {}
		local function rule(narrower: number?, body: string)
			table.insert(out, if narrower then string.format("@container litcodex (width < %s) { %s }", seen(narrower), body) else body)
		end

		local left = own(theme, wide, high, draw(rows, ink, look, moves) .. string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M13 10H10A9 9 0 0 0 1 19V%dA9 9 0 0 0 10 %dH13"/>', edge[1], high - 19, high - 10))
		local function says(back: number): string
			return string.format('<text x="%.1f" y="14" text-anchor="end" fill="%s">%s</text>', RIGHT - back, ink[look.lead], safe(state))
		end
		local corner = string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M%d 10H%dA9 9 0 0 1 %d 19V%dA9 9 0 0 1 %d %dH%d"/>', edge[3], RIGHT - 13, RIGHT - 10, RIGHT - 1, high - 19, RIGHT - 10, high - 10, RIGHT - 13)
		local over = upper(m, ink, edge)
		local base = string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
		local right = own(theme, RIGHT, high, says(2.6 * CELL) .. corner)
		local bare = own(theme, RIGHT, high, corner)
		local moving = if moves then table.clone(films) else films
		if moves then
			table.move(glow.comets(if theme == "light" then ink.plum else "#fff"), 1, 2, #moving + 1, moving)
		end
		for k, one in feet do
			local at = one.at * CELL
			local base_row = own(theme, at, ROW, draw({ one }, ink, look))
			local limit = if k > 1 then feet[k - 1].at * CELL + frame + 12 else nil
			local function card_of(side: string): string
				return string.format("%s { background-image: %s; }", above, joined({ side, left, base_row }, moving, { over, base }))
			end
			rule(limit, card_of(right) .. string.format(" %s { --litcodex-base: %s; }", dock, px(at)))
			rule(math.min(limit or math.huge, tight), card_of(bare))
		end

		local request = if last then ", " .. own(theme, widest({ last }), ROW, draw({ last }, ink, look)) else ""
		rule(nil, string.format("%s { background-image: %s%s; }", below, own(theme, widest(single), ROW, draw(single, ink, look)), request))
		table.insert(out, string.format("@container litcodex (width < %s) and (height >= %s) { %s { background-image: %s%s; } }", seen(two), lowest, below, own(theme, widest(double), #double * ROW, draw(double, ink, look)), request))
		if more > 0 then
			table.insert(out, string.format("@container litcodex (width < %s) and (height >= %s) { %s { background-image: %s%s; } }", seen(more), lowest, below, own(theme, widest(folded), #folded * ROW, draw(folded, ink, look)), request))
		end
		rule(nil, string.format("%s { background-image: var(--litcodex-%s-%s-%s); }", sky, m.look, if moves then "film" else "still", theme))
		table.insert(out, string.format("@container litcodex (height < %s) { %s { background-image: %s, %s; } }", lowest, above, own(theme, widest({ short }), ROW, draw({ short }, ink, look)), own(theme, RIGHT, ROW, says(CELL))))
		-- The LIT picture stands in the room above the card, over its left end. On a phone Tern sets that room with a
		-- stronger rule of its own, so this one is marked.
		if m.empty or m.began then
			local w, h, shapes = mark.draw(theme, ink.ink, line.version and line.version.text, if m.empty then nil else safe(m.began))
			-- In a place 100% is the free room beside the picture; the card's left end needs the full width.
			local full = { ["100%"] = "(100% + " .. px(w) .. ")" }
			local before = if size.after then "calc(100% - " .. size.inner .. " - " .. size.after .. ")" else "calc((100% - " .. size.inner .. ") / 2)"
			local left = string.gsub(before, "100%%", full)
			table.insert(out, string.format("@container litcodex (height >= %s) { %s { --litcodex-rise: %dpx; }", seen(mark.LEAST), chat, h + mark.SPACE))
			table.insert(out, string.format("%s { padding-top: %s !important; background: %s %s calc(-1 * %s) / %s %s no-repeat content-box border-box; } }", dock, rise, own(theme, w, h, shapes), left, rise, px(w), px(h)))
		end
		return table.concat(out, "\n")
	end

	-- How far the words of each row may go: to the border, the running tool or the sun.
	local masks, sizes, places = { WHOLE, WHOLE, WHOLE }, { "100% " .. px(ROW), "100% " .. px(ROW), "1.5px 100%" }, { "0 0", "0 " .. px(low), "100% 0" }
	for k = 2, #rows do
		local free = if k > #rows - 3 then ASIDE else "16px"
		if k == 3 and m.tool then
			free = string.format("(%s + %.1fpx)", tool_aside(m), (cells(cut(m.tool.name, 24)) + 11) * CELL)
		end
		table.insert(masks, FADE)
		table.insert(sizes, string.format(if m.room then "calc(100%% - %s) %s" else "calc(100%% - %s / var(--sf-zoom, 1)) %s", free, px(ROW)))
		table.insert(places, "0 " .. px((k - 1) * ROW))
	end
	-- And where the evening begins in each of its three rows: behind those words.
	local dusk, dusk_places = {}, {}
	for k = 1, 3 do
		local n = #rows - 3 + k
		local words = if n == 3 and m.tool then 9999 else rows[n].at * CELL + 10
		dusk[k] = string.format("linear-gradient(90deg, transparent min(%.0fpx, calc(100%% - %dpx)), #000 min(%.0fpx, calc(100%% - %dpx)))", words, evening.SIDE - 10, words + 14, evening.SIDE - 20)
		dusk_places[k] = string.format("0 %dpx", (k - 1) * ROW)
	end

	local thick = if m.lanes then 3 else 1.5
	local before = { "100% 0", "0 0", "0 " .. px(low) }
	local after = { px(from) .. " " .. px(10 - thick / 2), "var(--litcodex-base) " .. px(low + 9.2) }
	local dark, light = images("dark"), images("light")
	local css = {
		string.format("%s .tn-body { container: litcodex / size; } %s { --litcodex-aside: %dpx; %s }", where, chat, evening.SIDE, table.concat(named.dark, " ")),
		string.format("@media (prefers-color-scheme: light) { %s { %s } }", chat, table.concat(named.light, " ")),
		-- Tern leaves room above the input's part; the card stands there, so the evening and the card start at one height.
		string.format("%s { padding-top: %s; }", dock, rise),
		string.format("%s { %s width: %s; height: %s; margin: 0 %s %s auto;", above, BOX, size.inner, px(high), size.after or "auto", px(14)),
		string.format(
			"background-size: %s; background-position: %s; %s",
			joined(
				{ px(RIGHT) .. " " .. px(high), px(wide) .. " " .. px(high), "var(--litcodex-base) " .. px(ROW) },
				film_sizes,
				{ string.format("calc(100%% - %s) %.1fpx", px(from + ends), thick), string.format("calc(100%% - var(--litcodex-base) - %s) 1.5px", px(12)) }
			),
			joined(before, film_places, after),
			if moves then glow.play(round, opens) else ""
		),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(places, ", ")),
		string.format("%s { %s position: absolute; zoom: %.4f; pointer-events: none; top: calc(%dpx + var(--litcodex-rise, 0px)); right: calc((100%% - %s) / 2); width: %s; height: %dpx;", sky, BOX, size.scale, low - 60, size.outer, size.outer, evening.HIGH),
		string.format("background-size: %dpx; background-position: 100%% 0; mask-image: %s; mask-size: 100%% %dpx; mask-position: %s; mask-repeat: no-repeat; %s }", evening.WIDE, table.concat(dusk, ", "), ROW, table.concat(dusk_places, ", "), if moves then evening.PLAY else ""),
		string.format("%s { %s width: %s; height: %s; margin: %s %s 0 auto; background-size: auto %s; background-position: 0 0, 0 %s; mask-image: %s; }", below, BOX, size.inner, px(under), px(6), size.after or "auto", px(ROW), px(ROW), FADE),
		string.format("@container litcodex (width < %s) and (height >= %s) { %s { height: %s; background-size: auto %s, auto %s; background-position: 0 0, 0 %s; } }", seen(two), lowest, below, px(under + (#double - 1) * ROW), px(#double * ROW), px(ROW), px(#double * ROW)),
		string.format("@container litcodex (width < %s) and (height >= %s) { %s { height: %s; background-size: auto %s, auto %s; background-position: 0 0, 0 %s; } }", seen(more), lowest, below, px(under + (#folded - 1) * ROW), px(#folded * ROW), px(ROW), px(#folded * ROW)),
		dark,
		string.format("@media (prefers-color-scheme: light) { %s }", light),
		string.format("@container litcodex (width < %s) { %s { --litcodex-aside: 16px; } %s { display: none; } }", seen(NARROW - 44 + size.side), chat, sky),
		string.format("@container litcodex (width < %s) { %s { animation: none; } }", seen(tight), above),
		string.format("@container litcodex (height < %s) { %s { height: %s; background-size: %s %s, %s %s; background-position: 0 0, 100%% 0; mask-image: none; animation: none; }", lowest, above, px(ROW), px(widest({ short })), px(ROW), px(RIGHT), px(ROW)),
		string.format("%s { height: %s; } %s, %s { display: none; } }", below, px(ROW), sky, live),
	}
	if moves then
		table.insert(css, string.format("@media (prefers-reduced-motion: reduce) { %s, %s { animation: none; } }", above, sky))
		table.insert(css, glow.keyframes(round, before, badges, lights, after, high, { from = from, ends = ends, foot = low }, px))
	end
	return table.concat(css, "\n"), pictures
end

--- A corner of the page nobody sees, where Tern reads pictures before they are shown.
function card.corner(pictures: { string }): string
	return string.format('.tn-stage::before { content: ""; position: absolute; width: 1px; height: 1px; opacity: 0.01; pointer-events: none; background-image: %s; }', table.concat(pictures, ", "))
end

local function since(ms: number): string
	local all = math.max(0, ms // 1000)
	local h, m, s = all // 3600, all // 60 % 60, all % 60
	return if h > 0 then string.format("%d:%02d:%02d", h, m, s) else string.format("%d:%02d", m, s)
end

--- The running tool with its clock, in the row of the task.
function card.clock(where: string, m: any, now: number): string
	local name = cut((string.gsub(m.tool.name, "%c", " ")), 24)
	local from, to = 2, 2 + cells(name)
	local function inks(theme: string): string
		local ink = (INKS :: any)[theme]
		return string.format("linear-gradient(90deg, %s 0 %dch, %s %dch %.2fch, %s %.2fch)", ink.cyan, from, ink.ink, from, to, ink.dim, to)
	end
	local live, size = where .. " .tv-dock::after", (m.room or room.PHONE) :: room.Room
	return string.format(
		'%s { content: "%s %s · %s"; position: absolute; zoom: %.4f; z-index: 1; pointer-events: none; top: calc(%dpx + var(--litcodex-rise, 0px)); right: calc((100%% - %s) / 2 + %s); white-space: pre; font: 500 12px/20px var(--mono); color: transparent; background: %s; background-clip: text; } @media (prefers-color-scheme: light) { %s { background: %s; background-clip: text; } }',
		live, SPINNER[now // 1000 % #SPINNER + 1], (string.gsub(name, '[\\"]', "\\%0")), since(now - m.tool.at), size.scale, 2 * ROW, size.outer, tool_aside(m), inks("dark"), live, inks("light")
	)
end

return card
