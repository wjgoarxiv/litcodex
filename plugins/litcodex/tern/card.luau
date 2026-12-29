-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for the chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in the chat's own flow: it moves with the input, covers
-- nothing and goes with the sheet. All of its letters have one colour, so the words are pictures, and only the running
-- tool with its clock is text: a picture that changed every second would blink.

local CELL = 7.2 -- px, the width of a letter at 12 px in Tern's own mono face
local ROW = 20 -- px
local CARD = 720 -- px, the most a card is wide; the chat's input is as wide
local EVENING = 194 -- px, the sun with its margins
local RIGHT = 380 -- px, the picture at the right end of the card
local NARROW, LOW = 560, 460 -- px of the chat: under these there is no sun, and one row above and one below

type Look = { lead: string, edge: { string }, chip: { string }, sun: { string }, task: { string }?, pill: { string }?, light: { edge: { string }, sun: { string } }? }
type Part = { text: string, ink: string, at: number, wide: number, fill: string?, share: number? }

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
local DUSK = { "#7dcfff", "#7aa2f7", "#c890dc", "#8f7fd0" }
local GOLD = { "#ffc95a", "#ffaf3c", "#e08a1e", "#9a6420" }
local NEON = { "#ff2d95", "#b48cff", "#5fd7ff" }
local WARM = { "#ffaf3c", "#ffd080", "#ffaf3c" }
local EMBER = { "#ff6337", "#ffaf3c" }
local WORK: Look = { lead = "cyan", edge = NEON, chip = { "#b48cff", "#5fd7ff" }, sun = DUSK }
local LOOKS: { [string]: Look } = {
	work = WORK,
	review = WORK,
	idle = {
		lead = "dim", edge = { "#82305a", "#67578c", "#3f7286" }, chip = WORK.chip, sun = { "#466f82", "#46587f", "#6b5276", "#554d78" },
		light = { edge = { "#d9a3bf", "#b9a9dc", "#9cc4d4" }, sun = { "#bfe0ee", "#bccaec", "#e0cbe6", "#b9b0d2" } },
	},
	turn = { lead = "amber", edge = WARM, chip = { "#ff9a3c", "#ffc95a" }, pill = { "#ffc95a", "#ffaf3c" }, task = EMBER, sun = GOLD },
	paused = { lead = "amber", edge = WARM, chip = { "#8a7350", "#a58a5e" }, task = EMBER, sun = GOLD },
	done = { lead = "green", edge = { "#5fd7ff", "#6bdb8f", "#5fd7ff" }, chip = { "#5fd7ff", "#6bdb8f" }, task = { "#5fd7ff", "#6bdb8f" }, sun = { "#d6f5aa", "#96e696", "#6bdb8f", "#3f8f8a" } },
	rewind = { lead = "violet", edge = { "#ff2d95", "#ffd23c", "#9b6bff" }, chip = { "#ff2d95", "#5fd7ff" }, pill = { "#ff2d95", "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff", "#9b6bff" }, sun = DUSK },
}
local PILL = { "#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e" }
local STATE_SIGNS = { idle = " ○", done = " ✓", rewind = "" }
local HELPERS = { running = { "●", "green" }, waiting = { "○", "dim" }, back = { "✓", "green" }, failed = { "✗", "red" }, blocked = { "!", "amber" } }
local MOONS = { "◔", "◑", "◕", "●" }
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
function Row.put(self: any, text: string, ink: string, fill: string?, share: number?)
	local wide = cells(text)
	table.insert(self.parts, { text = text, ink = ink, at = self.at, wide = wide, fill = fill, share = share })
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
function Row.chip(self: any, text: string, ink: string, fill: string)
	return self:gap():put(text, ink, fill):gap()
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

local ENTITIES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;" }
local function safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), "[&<>]", ENTITIES))
end

local function picture(wide: number, high: number, body: string): string
	local svg = string.format(
		'<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%d" font-family="Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace" font-size="12" font-weight="500" xml:space="preserve">%s</svg>',
		wide, high, body
	)
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#<>"]', function(letter)
		return string.format("%%%02X", string.byte(letter))
	end) .. '")'
end

local function gradient(id: string, colours: { string }): string
	local stops = {}
	for k, colour in colours do
		stops[k] = string.format('<stop offset="%.2f" stop-color="%s"/>', (k - 1) / (#colours - 1), colour)
	end
	return string.format('<linearGradient id="%s">%s</linearGradient>', id, table.concat(stops))
end

-- The rows as shapes: pills and gauges first, the letters over them.
local function draw(rows: { any }, ink: any, look: Look): string
	local shapes = { "<defs>", gradient("lit", look.pill or PILL), gradient("now", look.chip), gradient("task", look.task or NEON), gradient("ctx", { "#8f6bff", "#b48cff" }), "</defs>" }
	local letters = {}
	for k, one in rows do
		local y = (k - 1) * ROW
		for n, part in one.parts do
			local x, wide = part.at * CELL, part.wide * CELL
			local fill = part.fill and (ink[part.fill] or part.fill)
			if part.share then
				local id = k .. "-" .. n
				table.insert(shapes, string.format('<clipPath id="%s"><rect x="%.1f" y="%d" width="%.1f" height="11" rx="5.5"/></clipPath><g clip-path="url(#%s)">', id, x, y + 5, wide, id))
				table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/>', x, y + 5, wide, ink.track))
				table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/></g>', x, y + 5, wide * part.share / 100, fill))
			else
				if fill then
					table.insert(shapes, string.format('<rect x="%.1f" y="%d" width="%.1f" height="18" rx="9" fill="%s"/>', x - 6.5, y + 1, wide + 13, fill))
				end
				table.insert(letters, string.format('<text x="%.1f" y="%d" fill="%s">%s</text>', x, y + 14, ink[part.ink], safe(part.text)))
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

local function path(one: any, stages: { any }?)
	if not stages then
		for k, name in EMPTY_PATH do
			if k > 1 then
				one:gap():put("──", "rail"):gap()
			end
			one:put(name, "dim")
		end
		return one
	end
	for k, stage in stages do
		local before = if k > 1 then stages[k - 1] else nil
		if before then
			one:gap():put("──", if before.state == "done" then STAGE_INKS[(k - 2) % #STAGE_INKS + 1] else "rail"):gap()
		end
		if stage.state == "now" then
			one:chip(stage.name, "night", "url(#now)")
		elseif stage.state == "done" then
			one:put(stage.name .. " ✓", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		else
			one:put(stage.name, "dim")
		end
	end
	return one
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
		one:put("next ▸", "dim"):gap():put(m.next, "ink")
	elseif m.note and m.skills then
		one:sentence(m.note, "dim", lead)
	end
	return one
end

local function helper(one: any, h: any, last: boolean, more: number)
	local sign = HELPERS[h.state] or HELPERS.running
	one:put(if last then "└─" else "├─", "dim"):gap():put(sign[1], sign[2]):gap():put(cut(h.name, 20), "ink"):to(28)
	if h.total then
		one:bar(100 * h.done / h.total, 6, "#45c46f"):gap():put(string.format("%d/%d", h.done, h.total), "ink")
	else
		one:put("──────────", "rail")
	end
	one:to(40):put(h.state, sign[2])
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
				one:chip(skill.id, "night", if m.look == "turn" then "#ffc95a" else "#5fd7ff")
			else
				one:chip(skill.id, "chip_ink", "chip")
			end
		end
	elseif m.note then
		one:sentence(m.note, "dim", "cyan")
	end
	return one
end

local INDENT = 2 -- cells between the border and the words

-- The rows between the two edges of the card.
local function body(m: any, lead: string): { any }
	local rows = { path(row(INDENT), m.stages) }
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		table.insert(rows, step(row(INDENT), m, lead))
	end
	for k, one in m.helpers do
		table.insert(rows, helper(row(INDENT), one, k == #m.helpers, m.more))
	end
	table.insert(rows, skills(row(INDENT), m))
	if #rows == 2 then
		table.insert(rows, row()) -- the sun is three rows high
	end
	return rows
end

-- The first `most` facts of the card's lower edge.
local function foot(m: any, most: number)
	local one = row(INDENT + 0.4) -- clear of the corner
	for k = 1, most do
		local fact = m.foot[k]
		if k > 1 then
			one:put(" · ", "dim")
		end
		if fact.kind == "ctx" then
			one:put("ctx ", "dim"):put(fact.percent .. "%", heat(fact.percent, "cyan")):gap():bar(fact.percent, 6, heat(fact.percent, "url(#ctx)"))
			if fact.size then
				one:gap():put(fact.size, "dim")
			end
		elseif fact.kind == "limit" then
			local warm = heat(fact.percent, "green")
			one:put(MOONS[math.clamp(math.ceil(fact.percent / 25), 1, 4)], warm):gap():put(fact.name .. " ", "dim"):put(fact.percent .. "%", warm)
		elseif fact.kind == "git" then
			one:put("git ", "dim"):put(cut(fact.text, 28), "cyan")
		else
			one:put(fact.text, if fact.kind == "version" then "dim" else "ink")
		end
	end
	return one:gap()
end

-- The status line: what the terminal's says, in its order. `most` parts of it, with gauges or without.
local function status(line: any, most: number, gauges: boolean)
	local parts = {}
	if line.model then
		table.insert(parts, function(one)
			one:put(line.model.text, "violet")
		end)
	end
	local function meter(name: string, percent: number?, calm: string, fill: string, size: string?)
		table.insert(parts, function(one)
			one:put(name .. " ", "violet")
			if gauges then
				one:bar(percent or 0, 3, heat(percent or 0, fill)):gap()
			end
			one:put(if percent then percent .. "%" else "--%", if percent then heat(percent, calm) else "dim")
			if size then
				one:put("/" .. size, "violet")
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
	meter(line.five.name, line.five.percent, "green", "green")
	meter(line.week.name, line.week.percent, "green", "green")
	if line.git then
		table.insert(parts, function(one)
			one:put("git ", "dim"):put(cut(line.git.text, 28), "cyan")
		end)
	end
	local one = row():chip(if line.version then "🔥LIT " .. line.version.text else "🔥LIT", "night", "url(#lit)")
	for k = 1, math.min(most, #parts) do
		one:put(" │ ", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		parts[k](one)
	end
	return one, #parts
end

-- Half a sun in three stripes, some stars and the sea at its foot.
local SCENE = [[<g transform="translate(%d %d)"><path fill="%s" d="M39 23A62 52 0 0 1 131 23Z"/><path fill="%s" d="M36 26H134A62 52 0 0 1 143.6 41H26.4A62 52 0 0 1 36 26Z"/><path fill="%s" d="M25.3 44H144.7A62 52 0 0 1 147 58H23A62 52 0 0 1 25.3 44Z"/><g fill="none" stroke-linecap="round"><path stroke="%s" stroke-width="1.2" d="M12 8V16M8 12H16M156 6V14M152.5 8L159.5 12M159.5 8L152.5 12M150 27V31M148 29H152"/><path stroke="%s" stroke-width="1.2" d="M22 28H23.5M4 33H5.5M166 20H167.5M160 36H161.5M28 6H29.5"/><path stroke="%s" stroke-width="1.4" d="M0 51H5M8 51Q10 48 12 51T16 51M150 51Q152 48 154 51T158 51M161 51H165M168 51H169"/></g></g>]]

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

-- A length that stays the same when the chat's text is made larger.
local function px(n: number): string
	return string.format("calc(%.1fpx / var(--sf-zoom, 1))", n)
end

local BOX = 'content: ""; display: block; box-sizing: border-box; background-repeat: no-repeat;'
local FADE = "linear-gradient(90deg, #000 calc(100% - 24px), transparent)"
local WHOLE = "linear-gradient(#000, #000)"
local ASIDE = "var(--litcodex-aside)"

-- The running tool stands in the third row; from two helpers on, the sun has sunk below it.
local function tool_aside(m: any): string
	return if #m.helpers < 2 then ASIDE else "16px"
end

local card = {}

--- The sheet for the pane `where` selects, and its pictures, which Tern should have read before the sheet comes.
function card.sheet(where: string, m: any, line: any): (string, { string })
	local look = LOOKS[m.look]
	local dock, chat = where .. " .sf-dock", where .. " .tv-dock"
	local above, right, below, live = dock .. "::before", chat .. "::before", dock .. "::after", chat .. "::after"
	local state = m.state .. (STATE_SIGNS[m.look] or " ●")
	local ends = (cells(state) + 3.4) * CELL -- px the state takes at the right end

	local head = row(INDENT):chip("🔥 LIT", "night", "url(#lit)"):gap():put("·", "dim"):gap():put(cut(m.title, 40), look.lead):gap()
	local rows = body(m, look.lead)
	table.insert(rows, 1, head)
	local low = #rows * ROW -- where the lower edge begins
	local high, wide = low + ROW, widest(rows)

	local short = row():chip("🔥 LIT", "night", "url(#lit)"):gap():put("· ", "dim"):put(cut(m.title, 40), look.lead)
	if m.waiting then
		short:put(" · ", "dim"):sentence(m.waiting, "ink", look.lead)
	elseif m.total then
		short:gap():put(string.format("%d/%d", m.done, m.total), "ink")
	end

	-- In a narrow chat the facts of both lines go one by one, each as a whole and the last first.
	local feet = {}
	for most = #m.foot, math.min(1, #m.foot), -1 do
		table.insert(feet, foot(m, most))
	end
	local lines = {}
	local first, parts = status(line, math.huge, true)
	table.insert(lines, first)
	for most = parts, 1, -1 do
		table.insert(lines, (status(line, most, false)))
	end
	while #lines > 1 and lines[1].at * CELL > CARD do
		table.remove(lines, 1)
	end
	local last = if m.last then row(2):put("└─ ", "dim"):put(m.last, "dim") else nil
	local under = if last then 2 * ROW else ROW

	local pictures = {}
	local function own(w: number, h: number, shapes: string): string
		local url = picture(w, h, shapes)
		table.insert(pictures, url)
		return url
	end
	local function images(theme: string): string
		local ink = (INKS :: any)[theme]
		local own_look = theme == "light" and look.light or look
		local edge, sun = own_look.edge, own_look.sun
		local out = {}
		local function rule(under_px: number?, body: string)
			table.insert(out, if under_px then string.format("@container litcodex (width < %.0fpx) { %s }", under_px, body) else body)
		end

		local left = own(wide, high, draw(rows, ink, look) .. string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M13 10H10A9 9 0 0 0 1 19V%dA9 9 0 0 0 10 %dH13"/>', edge[1], high - 19, high - 10))
		local over = upper(m, ink, edge)
		local base = string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
		for k, one in feet do
			local at = one.at * CELL
			rule(if k > 1 then feet[k - 1].at * CELL + 48 else nil, string.format("%s { background-image: %s, %s, %s, %s; } %s { --litcodex-base: %s; }", above, left, own(at, ROW, draw({ one }, ink, look)), over, base, dock, px(at)))
		end

		local function says(y: number, back: number): string
			return string.format('<text x="%.1f" y="%d" text-anchor="end" fill="%s">%s</text>', RIGHT - back, y, ink[look.lead], safe(state))
		end
		local corner = says(14, 2.6 * CELL) .. string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M%d 10H%dA9 9 0 0 1 %d 19V%dA9 9 0 0 1 %d %dH%d"/>', edge[3], RIGHT - 13, RIGHT - 10, RIGHT - 1, high - 19, RIGHT - 10, high - 10, RIGHT - 13)
		local stars = if m.look == "idle" then ink.dim else ink.violet
		rule(nil, string.format("%s { background-image: %s; }", right, own(RIGHT, high, corner .. string.format(SCENE, RIGHT - 182, low - 60, sun[1], sun[2], sun[3], stars, ink.dim, sun[4]))))
		rule(NARROW, string.format("%s { background-image: %s; }", right, own(RIGHT, high, corner)))

		local request = if last then ", " .. own(widest({ last }), ROW, draw({ last }, ink, look)) else ""
		for k, one in lines do
			rule(if k > 1 then lines[k - 1].at * CELL + 26 else nil, string.format("%s { background-image: %s%s; }", below, own(widest({ one }), ROW, draw({ one }, ink, look)), request))
		end

		table.insert(out, string.format("@container litcodex (height < %dpx) { %s { background-image: %s; } %s { background-image: %s; } }", LOW, above, own(widest({ short }), ROW, draw({ short }, ink, look)), right, own(RIGHT, ROW, says(14, CELL))))
		return table.concat(out, "\n")
	end

	-- How far the words of each row may go: to the state, the running tool, the sun or the border.
	local masks, sizes, places = {}, {}, {}
	local function show(k: number, size: string, fade: boolean)
		table.insert(masks, if fade then FADE else WHOLE)
		table.insert(sizes, size .. " " .. px(ROW))
		table.insert(places, "0 " .. px((k - 1) * ROW))
	end
	show(1, "calc(100% - " .. px(ends) .. ")", false)
	show(#rows + 1, "100%", false)
	for k = 2, #rows do
		local free = if k > #rows - 3 then ASIDE else "16px"
		if k == 3 and m.tool then
			free = string.format("(%s + %.1fpx)", tool_aside(m), (cells(cut(m.tool.name, 24)) + 12) * CELL)
		end
		show(k, string.format("calc(100%% - %s / var(--sf-zoom, 1))", free), true)
	end

	local from = head.at * CELL
	local thick = if m.lanes then 3 else 1.5
	local css = {
		string.format("%s .tn-body { container: litcodex / size; } %s { --litcodex-aside: %dpx; }", where, chat, EVENING),
		-- Tern leaves room above the input's part; the card stands there, so both of its halves start at one height.
		string.format("%s { padding-top: 0; }", dock),
		string.format("%s { %s width: calc(100%% - 24px); max-width: %s; height: %s; margin: 0 auto %s;", above, BOX, px(CARD), px(high), px(14)),
		string.format("background-size: %s %s, var(--litcodex-base) %s, calc(100%% - %s) %.1fpx, calc(100%% - var(--litcodex-base) - %s) 1.5px;", px(wide), px(high), px(ROW), px(from + ends), thick, px(12)),
		string.format("background-position: 0 0, 0 %s, %s %s, var(--litcodex-base) %s;", px(low), px(from), px(10 - thick / 2), px(low + 9.2)),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(places, ", ")),
		string.format("%s { %s position: absolute; z-index: 1; pointer-events: none; top: 0; right: max(12px, calc(50%% - %dpx)); width: %dpx; height: %dpx; }", right, BOX, CARD / 2, RIGHT, high),
		string.format("%s { %s width: calc(100%% - 24px); max-width: %s; height: %s; margin: %s auto 0; background-size: auto %s; background-position: 0 0, 0 %s; mask-image: %s, %s; mask-size: 100%% %s; mask-position: 0 0, 0 %s; mask-repeat: no-repeat; }", below, BOX, px(CARD), px(under), px(6), px(ROW), px(ROW), WHOLE, FADE, px(ROW), px(ROW)),
		string.format("@container litcodex (width < %dpx) { %s { --litcodex-aside: 16px; } }", NARROW, chat),
		string.format("@container litcodex (height < %dpx) { %s { height: %s; background-size: %s %s; background-position: 0 0; mask-image: linear-gradient(90deg, #000 calc(100%% - %s), transparent calc(100%% - %s)); mask-size: 100%% 100%%; mask-position: 0 0; }", LOW, above, px(ROW), px(widest({ short })), px(ROW), px(ends + 20), px(ends)),
		string.format("%s { height: %dpx; } %s { height: %s; } %s { display: none; } }", right, ROW, below, px(ROW), live),
		images("dark"),
		string.format("@media (prefers-color-scheme: light) { %s }", images("light")),
	}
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
	local live = where .. " .tv-dock::after"
	return string.format(
		'%s { content: "%s %s · %s"; position: absolute; z-index: 1; pointer-events: none; top: %dpx; right: calc(max(12px, calc(50%% - %dpx)) + %s); white-space: pre; font: 500 12px/20px var(--mono); color: transparent; background: %s; background-clip: text; } @media (prefers-color-scheme: light) { %s { background: %s; background-clip: text; } }',
		live, SPINNER[now // 1000 % #SPINNER + 1], (string.gsub(name, '[\\"]', "\\%0")), since(now - m.tool.at), 2 * ROW, CARD / 2, tool_aside(m), inks("dark"), live, inks("light")
	)
end

return card
