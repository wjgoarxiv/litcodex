-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for the chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in the chat's own flow: it moves with the input, covers
-- nothing and goes with the sheet. All of its letters have one colour, so the words are pictures, and only the running
-- tool with its clock is text: a picture that changed every second would blink. What moves is a film without letters
-- under them (evening.luau, glow.luau).

local evening = require("./evening")
local glow = require("./glow")
local grid = require("./grid")
local mark = require("./mark")
local room = require("./room")

local CELL, ROW = grid.CELL, grid.ROW
local INDENT, HEAD = 2, 3 -- the cell where the words of a row begin, and those in the two edges
local EDGE = -3.4 -- px where the card's first cell begins: its line, in the middle of that cell, stands on the input's end
local PHONE = 41 -- cells, what a row of a phone holds
local LOW = 460 -- px of the chat: under this there is one row above and one below
local TOOL, SHORT = 17, 13 -- cells kept right of the sun for the running tool and its clock, and the least they take
local WIDEST = 120 -- cells; from there on the sun keeps its distance to the right end
local TITLE = 16 -- cells the next row's title keeps, or the blocked rows are not said beside it

type Look = { moves: boolean?, lead: string, edge: { string }, chip: { string }, sun: { string }, sea: { string }, task: { string }?, pill: { string }?, light: { edge: { string }, sun: { string }, sea: { string } }? }

local INKS = {
	dark = {
		ink = "#e8ecf4", dim = "#7d8590", rail = "#46505c", track = "#2a2340", chip = "#2b2f38", chip_ink = "#c3cad4", night = "#0b0f14", name = "#d787ff", soft = "#a5a9b0",
		flame = "#ff6337", rose = "#ff4c66", pink = "#ff2d95", plum = "#d85cd0", violet = "#b48cff", cyan = "#5fd7ff",
		green = "#6bdb8f", mint = "#2fd6a0", amber = "#ffaf3c", red = "#ff5f5f",
		lanes = { "#5fd7ff", "#b48cff", "#ff6fae", "#6bdb8f", "#ffd75f" },
	},
	light = {
		ink = "#1f2430", dim = "#5f6672", rail = "#c3cad4", track = "#ddd6ee", chip = "#e4e6ea", chip_ink = "#40474f", night = "#0b0f14", name = "#8a35b8", soft = "#5f6672",
		flame = "#bd3f0b", rose = "#c02a42", pink = "#c0186b", plum = "#93309e", violet = "#6a3fd1", cyan = "#006f99",
		green = "#17783f", mint = "#17783f", amber = "#9a5b00", red = "#c42f2f",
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
local SPINNER = { "-", "\\\\", "|", "/" } -- as they stand in a style sheet

local function heat(percent: number, calm: string): string
	return if percent >= 90 then "red" elseif percent >= 70 then "amber" else calm
end
local function heated(percent: number, calm: { string }): { string }
	return if percent >= 90 then { "#ff5f5f" } elseif percent >= 70 then { "#ffaf3c" } else calm
end
local CTX, LIMIT, MINT, SKILL = { "#a478ff", "#b48cff" }, { "#6bdb8f" }, { "#2fd6a0" }, { "#5fd7ff" }
local function widest(rows: { any }): number
	local wide = 0
	for _, one in rows do
		wide = math.max(wide, one.at)
	end
	return wide * CELL
end

-- How far the work is. On a `phone` the stages that find no place in one row go on in the next.
local function path(stages: { any }?, chip: { string }, phone: boolean?): { any }
	local one = grid.row(INDENT)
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
			if phone and one.at + 4 + grid.cells(stage.name) + (if stage.state == "now" or stage.state == "done" then 2 else 0) > PHONE then
				one = grid.row(INDENT)
				table.insert(rows, one)
			else
				one:gap()
			end
			one:put(if passed then "━━" else "──", if passed then STAGE_INKS[(k - 2) % #STAGE_INKS + 1] else "rail", { live = if stage.state == "now" then "rail" else nil }):gap()
		end
		if stage.state == "now" then
			one:pill(stage.name, "night", chip, { bold = true, live = "stage" })
		elseif stage.state == "done" then
			one:put(stage.name .. " ✓", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		else
			one:put(stage.name, "dim")
		end
	end
	return rows
end

-- The words of a row that may be cut are marked: seven cells of them have to stay, or the row ends before them. With `held`
-- the row says how many rows of the plan are blocked, and more of the title has to stay.
local function step(one: any, m: any, lead: string, task: { string }, held: boolean?)
	if m.total or m.waiting or m.next or (m.note and m.skills) then
		one:put("└", "dim"):gap()
	end
	if m.total then
		one:put("task ", "dim"):bold(tostring(m.done), "ink"):put("/" .. m.total, "dim"):gap():bar(100 * m.done / m.total, if m.phone then 6 else 8, task)
		local blocked = if held and m.blocked then m.blocked .. " blocked" else nil
		if blocked and m.phone then
			local rest = if m.waiting then grid.cells(m.waiting) + 1 elseif m.next then math.min(TITLE, grid.cells(m.next)) + 3 else 0
			blocked = if one.at + 3 + grid.cells(blocked) + rest <= PHONE then blocked else nil
		end
		if blocked then
			one:put(" · ", "dim"):bold(blocked, "amber")
		end
		one.brief = one.at
		one:put(if m.phone then " " elseif m.waiting or m.next or (m.note and m.skills) then " · " else "", "dim")
	end
	if m.waiting then
		one:sentence(m.waiting, "ink", lead) -- commands: the sun goes before they are cut
	elseif m.next then
		one:put(if m.phone then "" else "next ", "dim"):put("▸ ", "cyan")
		one.title = one.at
		one.least = one.at + (if held then math.min(TITLE, grid.cells(m.next)) + 1 else 7)
		one:put(if m.phone then grid.cut(m.next, PHONE - one.at) else m.next, "ink")
	elseif m.note and m.skills then
		one.least = one.at + 7
		one:sentence(m.note, "dim", lead)
	end
	return one
end

local function helper(one: any, h: any, last: boolean, more: number, counted: boolean, phone: boolean?)
	local sign = HELPERS[h.state] or HELPERS.running
	one:put(if last then "└─" else "├─", "dim"):gap():put(sign[1], sign[2]):gap():bold(grid.cut(h.name, 20), "ink"):to(28)
	if phone then
		if h.total then
			one:put(string.format("%d/%d", h.done, h.total), "ink"):gap()
		end
	elseif h.total then
		one:bar(100 * h.done / h.total, 5, LIMIT):gap():put(string.format("%d/%d", h.done, h.total), "ink")
	else
		one:put("━━━━━", if h.state == "back" then "green" else "rail", { live = if h.state == "running" then "rail" else nil })
	end
	one:to(if phone then 28 elseif counted then 40 else 34):put(h.state, sign[2])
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
				one:pill(skill.id, "night", if m.look == "turn" then { "#ffc95a" } else SKILL, { bold = true, live = "skill" })
			else
				one:pill(skill.id, "chip_ink", { "chip" })
			end
		end
	elseif m.note then
		one:sentence(m.note, "dim", "cyan")
	end
	return one
end

-- The rows between the two edges of the card.
local function body(m: any, look: Look, held: boolean?): { any }
	local rows = path(m.stages, look.chip, m.phone)
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		table.insert(rows, step(grid.row(INDENT), m, look.lead, look.task or NEON, held))
	end
	-- The states stand under each other, behind the rails or behind the counts when any helper has one.
	local counted = false
	for _, one in m.helpers do
		counted = counted or one.total ~= nil
	end
	for k, one in m.helpers do
		table.insert(rows, helper(grid.row(INDENT), one, k == #m.helpers, m.more, counted, m.phone))
	end
	local last = skills(grid.row(INDENT), m)
	if m.whose then
		-- Under the hint of a card without a skill a row is free anyway.
		if #rows == 1 and not m.skills and m.note or m.phone and last.at + 3 + grid.cells(m.whose) > PHONE then
			table.insert(rows, last)
			last = grid.row(INDENT)
		end
		last:put((if #last.parts > 0 then " · " else "") .. m.whose, "dim")
	end
	if #rows == 1 then
		table.insert(rows, grid.row(INDENT)) -- the sun is three rows high
	end
	table.insert(rows, last)
	return rows
end

-- Which columns the sun and the running tool take in a card of so many cells, and how far the words of each row go. `rows` has
-- the upper edge as its first. The tool stands right of the sun, or left of it where the card is too narrow for that.
type Places = { sun: number?, side: number, back: number, ends: { number }, cut: { boolean } }
local function places(rows: { any }, wide: number, tool: number?, steady: boolean): Places
	local last, n = wide - 2, #rows
	local inside = n <= 5 -- the tool's row is one of the sun's
	local sun = math.min(math.round(0.62 * wide), last - evening.SUN - TOOL)
	if wide > WIDEST then
		sun = wide - 46
	end
	for r = 1, 3 do
		local one = rows[n - 3 + r]
		sun = math.max(sun, (one.least or one.at) + 1 - (3 - r))
	end
	local side = last - sun - evening.SUN
	local need = if not inside then 0 elseif tool then tool elseif steady then SHORT else 0
	local back = 0 -- cells between the tool and the right end
	if side < need then
		sun = last - evening.SUN
		back = evening.SUN - (n - 3) + 1
		for r = 1, 3 do
			local k = n - 3 + r
			local one = rows[k]
			if (one.least or one.at) + (if k == 3 then need + 2 else 0) + 1 - (3 - r) > sun then
				side = -1
			end
		end
		if side >= 0 then
			side = 0
		end
	end
	local shown = if side >= 0 then sun else nil
	if not shown then
		back = 0
	end
	local ends, cut = {}, {}
	for k = 2, n do
		local one, limit = rows[k], last
		local r = k - (n - 3)
		if shown and r >= 1 then
			limit = shown + 3 - r - (if one.least then 2 else 1)
		end
		if tool and k == 3 and (back > 0 or not shown or r < 1) then
			limit = last - back - tool - 2
		end
		cut[k] = one.at > limit
		ends[k] = if cut[k] then one:ending(math.max(INDENT, limit - 1)) else one.at
		if cut[k] and one.least and one.brief and one.brief <= limit and limit < one.least then
			cut[k], ends[k] = false, one.brief
		end
	end
	return { sun = shown, side = side, back = back, ends = ends, cut = cut }
end

-- The facts of the card's lower edge. In a narrow chat they go one by one, in this order.
local GOES = { "version", "model", "week", "five", "git" }
local function foot(told: { [string]: any }, without: number)
	local one = grid.row(HEAD)
	local function has(name: string): any
		local at = table.find(GOES, name)
		if at and at <= without or not told[name] then
			return nil
		end
		if one.at > HEAD then
			one:put(" · ", "dim")
		end
		return told[name]
	end
	local ctx = has("ctx")
	if ctx then
		one:put("ctx ", "dim"):bold(ctx.percent .. "%", heat(ctx.percent, "name")):gap():bar(ctx.percent, 5, heated(ctx.percent, CTX))
		if ctx.size then
			one:gap():put(ctx.size, "dim")
		end
	end
	for _, name in { "five", "week" } do
		local limit = has(name)
		if limit then
			local ink = heat(limit.percent, "green")
			one:put(" ", ink, { sign = "ring", share = limit.percent }):put(" " .. limit.name .. " ", "dim"):put(limit.percent .. "%", ink)
		end
	end
	local git = has("git")
	if git then
		one:put(" ", "dim", { sign = "branch" }):gap():put(grid.cut(git.text, 28), "cyan")
	end
	for _, name in { "model", "version" } do
		local fact = has(name)
		if fact then
			one:put(fact.text, if name == "version" then "dim" else "ink")
		end
	end
	return one:gap()
end

-- The status line: what the terminal's says, in its order. `wrapped` puts the limits and what comes after them
-- in a second row, for a chat too narrow for one. With `most`, a part that finds no place in so many cells begins the next row.
local function status(line: any, wrapped: boolean, most: number?): { any }
	local parts = {}
	if line.model then
		table.insert(parts, function(one)
			one:put(line.model.text, "name")
		end)
	end
	local function meter(name: string, percent: number?, calm: string, fill: { string }, wide: number, size: string?, left: string?)
		table.insert(parts, function(one)
			one:put(name .. " ", "name")
			if percent then
				one:bar(percent, wide, heated(percent, fill), true)
			end
			one:put(if percent then percent .. "%" else "--%", if percent then heat(percent, calm) else "name")
			if size then
				one:put("/" .. size, "name")
			end
			if left then
				one:put(" ↻ " .. left, "name")
			end
		end)
	end
	local ctx = line.ctx or {}
	meter("ctx", ctx.percent, "name", CTX, 5, ctx.size)
	if line.handoff then
		table.insert(parts, function(one)
			one:put(string.format("handoff@%d%%", line.handoff), "name")
		end)
	end
	local turn = if wrapped then #parts + 1 else nil
	meter(line.five.name, line.five.percent, "mint", MINT, 4, nil, line.five.left)
	meter(line.week.name, line.week.percent, "mint", MINT, 4, nil, line.week.left)
	if line.git then
		table.insert(parts, function(one)
			one:put("git " .. grid.cut(line.git.text, 28), "name")
		end)
	end
	local one = grid.row():put(if line.version then " 🔥LIT " .. line.version.text .. " " else " 🔥LIT ", "night", { pill = PILL, tone = true, bold = true })
	local rows = { one }
	for k, part in parts do
		local probe = grid.row()
		part(probe)
		if k == turn or most and one.at + 3 + probe.at > most then
			one = grid.row()
			table.insert(rows, one)
		else
			one:put(" │ ", STAGE_INKS[(k - 1) % #STAGE_INKS + 1])
		end
		part(one)
	end
	return rows
end

-- The line in the upper edge: the border's colours, or the five lanes of a review.
local function upper(m: any, ink: any, edge: { string }, from: string, ends: string): string
	if not m.lanes then
		return string.format("linear-gradient(90deg, %s %s, %s calc(50%% + (%s + %s) / 2), %s calc(100%% + %s))", edge[1], from, edge[2], from, ends, edge[3], ends)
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
local LINE = 7.5 -- px from the top of a row to its line, which is 1 px thick
local AWAY = "-9999px"

-- What moves on the card: its badges and the rails a light walks along.
local function movers(rows: { any }, look: Look, fresh: { [string]: boolean }): ({ glow.Badge }, { glow.Light })
	local badges: { glow.Badge }, lights: { glow.Light } = {}, {}
	local breaths = { brand = 0.26, stage = 0.22, skill = 0 }
	for k, one in rows do
		for _, part in one.parts do
			local x, y = EDGE + part.at * CELL, (k - 1) * ROW
			if part.live == "rail" then
				table.insert(lights, { x = x, y = y + LINE - 0.5, cells = part.wide, late = k * 0.17 })
			elseif part.live then
				local name = string.match(part.text, "^%s*(.-)%s*$")
				table.insert(badges, { x = x, y = y, cells = part.wide, fill = part.pill, breath = breaths[part.live], sweep = part.live ~= "brand", fresh = fresh[name] == true })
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

--- The evening of a look by day or by night, in the user's `font`. It is the same in every chat, so the page has each of them once.
function card.evening(look: string, theme: string, moves: boolean, font: string?): string
	local whole = LOOKS[look]
	local own = if theme == "light" and whole.light then whole.light else whole
	local film = evening.film(own.sun, own.sea, if theme == "light" then "#d5dae2" else "#30363d", not moves, grid.family(font))
	return string.format("html { --litcodex-%s-%s-%s: %s; }", look, if moves then "film" else "still", theme, film)
end

local function brand(one: any, look: Look, live: string?)
	return one:put(" 🔥 LIT ", "night", { pill = look.pill or PILL, tone = look.pill == nil, bold = true, live = live })
end

--- The sheet for the pane `where` selects, its pictures, which Tern should have read before the sheet comes, and how many cells
--- the name of the running tool may take. `round` names the animations of this card, and `fresh` has the badges that open with it.
function card.sheet(where: string, m: any, line: any, round: string, fresh: { [string]: boolean }): (string, { string }, number)
	local look, moves = LOOKS[m.look], card.moves(m)
	local size: room.Room = m.room or room.PHONE
	local px = if m.room then grown else kept
	local frame = size.side + 8 -- px, how much wider a chat is than its card
	local family = grid.family(m.font)
	-- A width or a height of the chat itself, which is not enlarged.
	local function seen(n: number): string
		return string.format("%.0fpx", n * size.scale)
	end
	-- A chat stays high enough for the whole card at a larger font until the card and the input, 300 px of it, do not fit.
	local lowest = string.format("%.0fpx", math.max(LOW, 300 * size.scale))
	local dock, chat = where .. " .sf-dock", where .. " .tv-dock"
	local above, sky, below, live = dock .. "::before", chat .. "::before", dock .. "::after", chat .. "::after"
	local state = grid.row():bold(m.state .. (STATE_SIGNS[m.look] or " ●"), look.lead)
	local ends = (state.at + 4) * CELL + EDGE -- px from the end of the upper line to the right end

	local head = brand(grid.row(HEAD), look, "brand"):put(" · ", "dim"):bold(grid.cut(m.title, 40), look.lead):gap()
	local rows = body(m, look, m.phone)
	table.insert(rows, 1, head)
	-- The same rows with the blocked ones of the plan, for every width that has room for them.
	local told_rows = if m.blocked and not m.phone then body(m, look, true) else nil
	if told_rows then
		table.insert(told_rows, 1, head)
	end
	local count = #rows
	local low = count * ROW -- where the lower edge begins
	local high, wide = low + ROW, math.max(widest(rows), if told_rows then widest(told_rows) else 0) + 8
	local from = EDGE + head.at * CELL

	local short = brand(grid.row(), look):put(" · ", "dim"):bold(grid.cut(m.title, 40), look.lead)
	if m.waiting then
		short:put(" · ", "dim"):sentence(m.waiting, "ink", look.lead)
	elseif m.total then
		short:gap():put(string.format("%d/%d", m.done, m.total), "ink")
	end

	local told: { [string]: any } = {}
	for _, fact in m.foot do
		if fact.kind ~= "limit" then
			told[fact.kind] = fact
		end
	end
	if not m.phone then
		told.five, told.week = if line.five.percent then line.five else nil, if line.week.percent then line.week else nil
	end
	local feet = { foot(told, 0) }
	for without = 1, #GOES do
		local one = foot(told, without)
		if one.at < feet[#feet].at and one.at > HEAD + 1 then
			table.insert(feet, one)
		end
	end
	-- The status line goes on in a second row where the chat is too narrow for one, and in as many as it needs where two are too
	-- narrow as well, which a phone always has. Each form of it with the width of a chat that needs it. One row may be wider than
	-- the card, the other forms are not.
	local forms = { { rows = status(line, false, if m.phone then PHONE + 4 else nil), under = nil :: number? } }
	local long = math.ceil(widest(forms[1].rows))
	local holds = room.holds(size, long)
	if not m.phone then
		for _, rows in { status(line, true), status(line, false, 60), status(line, false, PHONE + 4) } do
			local wide = widest(forms[#forms].rows)
			if widest(rows) < wide then
				table.insert(forms, { rows = rows, under = if #forms == 1 then holds else math.min(holds, wide + 1 + size.side) })
			end
		end
	end
	local last = if m.last then grid.row():put("└─", "soft"):gap():put(grid.cut(m.last, if m.phone then PHONE else 89), "soft") else nil

	-- A picture is named once, as a property of the chat: more than one rule uses it.
	local pictures: { string } = {}
	local named = { dark = {}, light = {} } :: { [string]: { string } }
	local function own(theme: string, w: number, h: number, shapes: string): string
		local url = grid.picture(w, h, shapes, family)
		table.insert(pictures, url)
		local name = "--litcodex-p" .. #pictures
		table.insert(named[theme], name .. ": " .. url .. ";")
		return "var(" .. name .. ")"
	end

	-- What moves lies under the words and over the lines of the edges, each with its place in every step of the animation.
	local badges, lights = {}, {}
	if moves then
		badges, lights = movers(rows, look, fresh)
	end
	local lit, lit_sizes, lit_places = {}, {}, {}
	for _ in lights do
		table.insert(lit, "linear-gradient(rgba(255, 255, 255, 0.85), rgba(255, 255, 255, 0.85))")
		table.insert(lit_sizes, px(CELL) .. " 2px")
		table.insert(lit_places, "-20px 0")
	end
	local films, film_sizes, film_places = {}, {}, {}
	local opens, pitch = false, high + 3
	for _, badge in badges do
		local w, h, shapes = glow.film(badge, pitch)
		table.insert(films, own("dark", w, h, shapes))
		table.insert(film_sizes, px(w) .. " " .. px(h))
		table.insert(film_places, px(badge.x) .. " " .. px(badge.y))
		opens = opens or badge.fresh
	end
	-- A comet is never longer than its line, or it would show beside the corner.
	for _, taken in if moves then { px(from + ends), "var(--litcodex-base) - " .. px(12.2) } else {} do
		table.insert(film_sizes, string.format("min(%s, max(0px, 100%% - %s)) 1px", px(glow.COMET), taken))
		table.insert(film_places, "-200px 0")
	end

	-- Where the sun and the tool stand and where the words of each row end, for every width the card can have. A row that is cut
	-- ends in `…`, which stands in the picture of the evening, because these words are cut by a mask.
	local function counted(w: number): number
		return math.floor((w - 2 * EDGE) / CELL)
	end
	local most = math.min(220, counted(size.most))
	local first = places(rows, most, nil, moves)
	local named_by = if first.sun and first.back == 0 and count <= 5 then math.clamp(first.side - 9, 4, 24) else 24
	local tool = if m.tool then grid.cells(grid.cut(m.tool.name, named_by)) + 9 else nil
	local function placed(columns: number): { string }
		local at = places(rows, columns, tool, moves)
		local words = "bare"
		if told_rows then
			-- They are said where the sun and the tool keep their place in the card, and enough of the title is left.
			local new, one = places(told_rows, columns, tool, moves), told_rows[3]
			local whole = new.ends[3] >= one.at or one.title ~= nil and new.ends[3] - one.title >= TITLE - 1
			if whole and (new.sun ~= nil) == (at.sun ~= nil) and new.back == at.back then
				at, words = new, "told"
			end
		end
		local out = { "--litcodex-sun: " .. (if at.sun then px(EDGE + at.sun * CELL) else AWAY), "--litcodex-end: " .. px(EDGE + (columns - 2) * CELL) }
		if tool then
			-- Before the sun it keeps to the sun's cells, which are counted from the left.
			local right = px(2 * CELL + EDGE)
			if at.back > 0 then
				right = string.format("calc(%s - %s)", size.wide or size.outer, px(EDGE + (columns - 2 - at.back) * CELL))
			end
			table.insert(out, "--litcodex-tool: " .. right)
			table.insert(out, "--litcodex-clear: " .. px(if at.back > 0 then 9999 else (tool + 3) * CELL))
		end
		for k = 2, count do
			local x = px(EDGE + at.ends[k] * CELL)
			table.insert(out, string.format("--litcodex-w%d: %s", k, x))
			table.insert(out, string.format("--litcodex-e%d: %s", k, if at.cut[k] then x else AWAY))
		end
		if told_rows then
			table.insert(out, string.format("--litcodex-words: var(--litcodex-%s)", words))
		end
		return out
	end
	local base: { string }
	local narrower = {}
	if m.phone then
		base = { "--litcodex-sun: " .. AWAY }
		for k = 2, count do
			table.insert(base, string.format("--litcodex-w%d: %s", k, "calc(100% - " .. px(2 * CELL + EDGE) .. ")"))
		end
	else
		base = placed(most)
		local before = base
		local columns = most
		while columns > 36 do
			columns -= if columns > WIDEST + 4 then 4 else 1
			local now, news = placed(columns), {}
			for k, one in now do
				if one ~= before[k] then
					table.insert(news, one)
				end
			end
			if #news > 0 then
				table.insert(narrower, string.format("@container litcodex (width < %s) { %s { %s; } }", seen((columns + 1) * CELL + 2 * EDGE + size.side), chat, table.concat(news, "; ")))
			end
			before = now
		end
	end

	local tight = from + ends + frame -- under this the title needs the place of the state, whose colour is left
	local rise = if m.room then "var(--litcodex-rise, 0px)" else "calc(var(--litcodex-rise, 0px) / var(--sf-zoom, 1))"
	local right_wide = math.ceil(ends + 8)
	local corner = 'fill="none" stroke="%s" d="M%.1f 8H%.1fA3.9 3.9 0 0 %d %.1f 11.9V%.1fA3.9 3.9 0 0 %d %.1f %.1fH%.1f"/>'
	local function images(theme: string): string
		local ink = (INKS :: any)[theme]
		local edge = if theme == "light" and look.light then look.light.edge else look.edge
		local out = {}
		local function rule(limit: number?, text: string)
			table.insert(out, if limit then string.format("@container litcodex (width < %s) { %s }", seen(limit), text) else text)
		end

		local function words(of: { any }): string
			return own(theme, wide, high, grid.draw(of, ink, EDGE, moves) .. "<path " .. string.format(corner, edge[1], 12.2, 4.4, 0, 0.5, high - 12.4, 0, 4.4, high - 8.5, 12.2))
		end
		local left = words(rows)
		if told_rows then
			table.insert(named[theme], string.format("--litcodex-bare: %s; --litcodex-told: %s;", left, words(told_rows)))
			left = "var(--litcodex-words)"
		end
		local bend = "<path " .. string.format(corner, edge[3], right_wide - 12.2, right_wide - 4.4, 1, right_wide - 0.5, high - 12.4, 1, right_wide - 4.4, high - 8.5, right_wide - 12.2)
		local over = upper(m, ink, edge, px(-from), px(ends))
		local base_line = string.format("linear-gradient(90deg, %s calc(-1 * var(--litcodex-base)), %s calc(50%% - var(--litcodex-base) / 2), %s)", edge[1], edge[2], edge[3])
		local right = own(theme, right_wide, high, grid.draw({ state }, ink, right_wide - EDGE - (state.at + 3) * CELL) .. bend)
		local bare = own(theme, right_wide, high, bend)
		local moving = if moves then table.clone(films) else films
		if moves then
			table.move(glow.comets(if theme == "light" then ink.plum else "#fff"), 1, 2, #moving + 1, moving)
		end
		for k, one in feet do
			local at = EDGE + one.at * CELL
			local base_row = own(theme, at, ROW, grid.draw({ one }, ink, EDGE))
			local limit = if k > 1 then EDGE + feet[k - 1].at * CELL + frame + 12 else nil
			local function card_of(side: string): string
				return string.format("%s { background-image: %s; }", above, joined(lit, { side, left, base_row }, moving, { over, base_line }))
			end
			rule(limit, card_of(right) .. string.format(" %s { --litcodex-base: %s; }", dock, px(at)))
			rule(math.min(limit or math.huge, tight), card_of(bare))
		end

		local request = if last then ", " .. own(theme, widest({ last }) + 8, ROW, grid.draw({ last }, ink, 0)) else ""
		local function line_of(lines: { any }): string
			return string.format("%s { background-image: %s%s; }", below, own(theme, widest(lines) + 24, #lines * ROW, grid.draw(lines, ink, 0)), request)
		end
		for _, form in forms do
			table.insert(out, if form.under then string.format("@container litcodex (width < %s) and (height >= %s) { %s }", seen(form.under), lowest, line_of(form.rows)) else line_of(form.rows))
		end
		if not m.phone then
			local dots = own(theme, CELL, ROW, grid.draw({ grid.row():put("…", "ink") }, ink, 0))
			rule(nil, string.format("%s { background-image: %svar(--litcodex-%s-%s-%s); }", sky, string.rep(dots .. ", ", count - 1), m.look, if moves then "film" else "still", theme))
		end
		table.insert(out, string.format("@container litcodex (height < %s) { %s { background-image: %s, %s; } }", lowest, above, own(theme, widest({ short }) + 8, ROW, grid.draw({ short }, ink, 0)), own(theme, right_wide, ROW, grid.draw({ state }, ink, right_wide - (state.at + 1) * CELL))))
		-- The LIT picture stands in the room above the card, over its left end. On a phone Tern sets that room with a
		-- stronger rule of its own, so this one is marked.
		if m.empty or m.began then
			local w, h, shapes = mark.draw(theme, ink.ink, line.version and line.version.text, if m.empty then nil else grid.safe(m.began))
			-- In a place 100% is the free room beside the picture; the card's left end needs the full width.
			local full = { ["100%"] = "(100% + " .. px(w) .. ")" }
			local before = if size.after then "calc(100% - " .. size.inner .. " - " .. size.after .. ")" else "calc((100% - " .. size.inner .. ") / 2)"
			local left_end = string.gsub(before, "100%%", full)
			table.insert(out, string.format("@container litcodex (height >= %s) { %s { --litcodex-rise: %dpx; }", seen(mark.LEAST), chat, h + mark.SPACE))
			table.insert(out, string.format("%s { padding-top: %s !important; background: %s %s calc(-1 * %s) / %s %s no-repeat content-box border-box; } }", dock, rise, own(theme, w, h, shapes), left_end, rise, px(w), px(h)))
		end
		return table.concat(out, "\n")
	end

	-- What is seen of each row: all of the edges, and the words up to their end. The rows touch each other.
	local masks, sizes, seats = { WHOLE, WHOLE, WHOLE, WHOLE }, { "100% " .. px(ROW), "100% " .. px(ROW), "1.5px 100%", "1px 100%" }, { "0 0", "0 " .. px(low), "0 0", "100% 0" }
	-- The evening: behind those words, before the tool, and the sun whole. And the `…` of every row.
	local dusk, dusk_sizes, dusk_seats, dot_seats = {}, {}, {}, {}
	for k = 2, count do
		local y = (k - 1) * ROW
		table.insert(masks, if m.phone then FADE else WHOLE)
		table.insert(sizes, string.format("var(--litcodex-w%d) %s", k, px(ROW + 0.5)))
		table.insert(seats, "0 " .. px(y))
		local dot = string.format("var(--litcodex-e%d) %.1fpx", k, y - ROW)
		table.insert(dot_seats, dot)
		table.insert(dusk, WHOLE)
		table.insert(dusk_sizes, string.format("%.1fpx %.1fpx", CELL, ROW))
		table.insert(dusk_seats, dot)
		if k > count - 3 then
			local rest = if k == 3 and m.tool then "var(--litcodex-clear)" else "0px"
			table.insert(dusk, WHOLE)
			table.insert(dusk_sizes, string.format("max(0px, var(--litcodex-end) - var(--litcodex-w%d) - %.1fpx - %s) %.1fpx", k, 3 * CELL, rest, ROW))
			table.insert(dusk_seats, string.format("calc(var(--litcodex-w%d) + %.1fpx) %.1fpx", k, 3 * CELL, y - ROW))
		end
	end
	local top = (count - 4) * ROW -- px from the first row to the sun
	table.insert(dusk, WHOLE)
	table.insert(dusk_sizes, string.format("%.1fpx %.1fpx", evening.SUN * CELL, 3 * ROW))
	table.insert(dusk_seats, string.format("var(--litcodex-sun) %.1fpx", top))
	local film = string.format("calc(var(--litcodex-sun) - %.1fpx)", evening.BEFORE * CELL)
	local dots = table.concat(dot_seats, ", ") .. ", "
	local night = string.gsub(round, "%-%d+$", "-sky")
	local frames, play = evening.play(night, dots, film, string.format("%.1fpx", top))

	local thick = if m.lanes then 3 else 1
	local before = { "100% 0", "0 0", "0 " .. px(low) }
	local after = { px(from) .. " " .. px(LINE + 0.5 - thick / 2), "var(--litcodex-base) " .. px(low + LINE) }
	local dark, bright = images("dark"), images("light")
	local css = {
		string.format("%s .tn-body { container: litcodex / size; } %s { %s; %s }", where, chat, table.concat(base, "; "), table.concat(named.dark, " ")),
		table.concat(narrower, "\n"),
		string.format("@media (prefers-color-scheme: light) { %s { %s } }", chat, table.concat(named.light, " ")),
		-- Tern leaves room above the input's part; the card stands there, so the evening and the card start at one height.
		string.format("%s { padding-top: %s; }", dock, rise),
		string.format("%s { %s width: %s; height: %s; margin: 0 %s %s auto;", above, BOX, size.inner, px(high), size.after or "auto", px(14)),
		string.format(
			"background-size: %s; background-position: %s; %s",
			joined(
				lit_sizes,
				{ px(right_wide) .. " " .. px(high), px(wide) .. " " .. px(high), "var(--litcodex-base) " .. px(ROW) },
				film_sizes,
				{ string.format("calc(100%% - %s) %dpx", px(from + ends), thick), string.format("calc(100%% - var(--litcodex-base) - %s) 1px", px(11.7)) }
			),
			joined(lit_places, before, film_places, after),
			if moves then glow.play(round, opens) else ""
		),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(seats, ", ")),
	}
	local function add(text: string, ...)
		table.insert(css, string.format(text, ...))
	end
	if not m.phone then
		add("%s { %s position: absolute; zoom: %.4f; font: 13px var(--tv-font, var(--mono)); pointer-events: none; top: calc(%.1fpx + var(--litcodex-rise, 0px)); right: calc((100%% - %s) / 2); width: %s; height: %.1fpx;", sky, BOX, size.scale, ROW, size.outer, size.wide or size.outer, (count - 1) * ROW)
		add("padding-top: %.1fpx; background-origin: border-box; background-clip: %scontent-box; background-position: %s%s %.1fpx;", top, string.rep("border-box, ", count - 1), dots, film, top)
		add("background-size: %s%s;", string.rep(string.format("%.1fpx %.1fpx, ", CELL, ROW), count - 1), evening.size(not moves))
		add("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; %s }", table.concat(dusk, ", "), table.concat(dusk_sizes, ", "), table.concat(dusk_seats, ", "), if moves then play else "")
	end
	-- Tern gives all that comes after the tray of a chat's jobs this order, the input too, and the line stands below that.
	add("%s { %s order: 1; width: %s; margin: %s %s 0 auto; mask-repeat: no-repeat; }", below, BOX, size.inner, px(6), size.after or "auto")
	if not m.phone then
		-- What one row has more than the card goes to both sides of it.
		local right = if size.after then string.format("calc(%s - max(0px, (%dpx - %s) / 2))", size.after, long, size.inner) else "auto"
		add("@container litcodex (width >= %s) { %s { width: max(%s, %dpx); margin-right: %s; } }", seen(holds), below, size.inner, long, right)
	end
	for _, form in forms do
		-- Only the last request can be longer than its row, and then it fades out.
		local tall = #form.rows * ROW
		local own = string.format("height: %s; background-size: auto %s, auto %s; background-position: 0 0, 0 %s; mask-image: %s, %s; mask-size: 100%% %s, 100%% %s; mask-position: 0 0, 0 %s;", px(if last then tall + ROW else tall), px(tall), px(ROW), px(tall), WHOLE, FADE, px(tall + 0.5), px(ROW), px(tall))
		if form.under then
			add("@container litcodex (width < %s) and (height >= %s) { %s { %s } }", seen(form.under), lowest, below, own)
		else
			add("%s { %s }", below, own)
		end
	end
	add("%s", dark)
	add("@media (prefers-color-scheme: light) { %s }", bright)
	add("@container litcodex (width < %s) { %s { animation: none; } }", seen(tight), above)
	add("@container litcodex (height < %s) { %s { height: %s; background-size: %s %s, %s %s; background-position: 0 0, 100%% 0; mask-image: none; animation: none; }", lowest, above, px(ROW), px(widest({ short }) + 8), px(ROW), px(right_wide), px(ROW))
	add("%s { height: %s; } %s, %s { display: none; } }", below, px(ROW), sky, live)
	if moves then
		add("@media (prefers-reduced-motion: reduce) { %s, %s { animation: none; } }", above, sky)
		add("%s", frames)
		add("%s", glow.keyframes(round, before, badges, lights, after, pitch, { from = from, ends = ends, foot = low, line = LINE }, px))
	end
	return table.concat(css, "\n"), pictures, named_by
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

--- The running tool with its clock, in the row of the task; `most` is how many cells its name may take.
function card.clock(where: string, m: any, now: number, most: number): string
	local name = grid.cut((string.gsub(m.tool.name, "%c", " ")), most)
	local from, to = 2 * CELL, (2 + grid.cells(name)) * CELL
	local function inks(theme: string): string
		local ink = (INKS :: any)[theme]
		return string.format("linear-gradient(90deg, %s 0 %.1fpx, %s %.1fpx %.1fpx, %s %.1fpx)", ink.cyan, from, ink.ink, from, to, ink.dim, to)
	end
	local live, size = where .. " .tv-dock::after", (m.room or room.PHONE) :: room.Room
	-- Whatever the font, its letters take the cells of the grid.
	return string.format(
		'%s { content: "%s %s · %s"; position: absolute; zoom: %.4f; z-index: 1; pointer-events: none; top: calc(%.1fpx + var(--litcodex-rise, 0px)); right: calc((100%% - %s) / 2 + var(--litcodex-tool, 12.2px)); white-space: pre; font: 13px/16.5px var(--tv-font, var(--mono)); letter-spacing: calc(7.8px - 1ch); color: transparent; background: %s; background-clip: text; } @media (prefers-color-scheme: light) { %s { background: %s; background-clip: text; } }',
		live, SPINNER[now // 1000 % #SPINNER + 1], (string.gsub(name, '[\\"]', "\\%0")), since(now - m.tool.at), size.scale, 2 * ROW, size.outer, inks("dark"), live, inks("light")
	)
end

return card
