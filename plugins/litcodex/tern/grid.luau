-- The cells of a terminal, for the pictures of the card and the status line. Every letter stands on its own cell, whatever
-- the width of the user's font is, and lines, pills, gauges and signs are shapes, as a terminal draws them itself.

local grid = {}

grid.CELL, grid.ROW = 7.8, 16.5 -- px of a cell at 13 px, the size Tern enlarges with the user's own
local CELL, ROW = grid.CELL, grid.ROW
local BASE = 12.5 -- px from the top of a row to the foot of its letters
local MID = ROW / 2

local ENTITIES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;" }
function grid.safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), '[&<>"]', ENTITIES))
end

--- The names in the user's Font setting. They come from a settings file, so what could end one is left out.
local function fonts(setting: any, quoted: (string) -> string): { string }
	local names = {}
	for name in string.gmatch(if type(setting) == "string" then string.sub(setting, 1, 400) else "", "[^,]+") do
		name = string.match(string.gsub(name, "[%c'\"\\]", ""), "^%s*(.-)%s*$") :: string
		if name ~= "" and utf8.len(name) then
			table.insert(names, if string.match(name, "^%a[%w%-]*$") then name else quoted(name))
		end
	end
	return names
end
--- They as the font list of a picture.
function grid.family(setting: any): string
	local names = fonts(setting, function(name)
		return "&apos;" .. grid.safe(name) .. "&apos;"
	end)
	table.insert(names, "Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace")
	return table.concat(names, ", ")
end

--- They as a font list for a style sheet; nil when none is set.
function grid.listed(setting: any): string?
	local names = fonts(setting, function(name)
		return "'" .. name .. "'"
	end)
	return if #names > 0 then table.concat(names, ", ") .. ", var(--mono)" else nil
end

local URL = { ["%"] = "%25", ["#"] = "%23", ['"'] = "'", ["\\"] = "%5C" } -- letters come here with their quotes escaped
function grid.picture(wide: number, high: number, body: string, family: string?): string
	local svg = string.format('<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%.1f" font-family="%s" font-size="13">%s</svg>', wide, high, family or grid.family(), body)
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#"\\]', URL) .. '")'
end

-- Letters of two cells: Hangul, Han and Kana, and the signs that are drawn as emoji.
local WIDE = {
	{ 0x1100, 0x115F }, { 0x231A, 0x231B }, { 0x23E9, 0x23EC }, { 0x23F0, 0x23F0 }, { 0x23F3, 0x23F3 }, { 0x25FD, 0x25FE }, { 0x2614, 0x2615 },
	{ 0x2648, 0x2653 }, { 0x267F, 0x267F }, { 0x2693, 0x2693 }, { 0x26A1, 0x26A1 }, { 0x26AA, 0x26AB }, { 0x26BD, 0x26BE }, { 0x26C4, 0x26C5 },
	{ 0x26CE, 0x26CE }, { 0x26D4, 0x26D4 }, { 0x26EA, 0x26EA }, { 0x26F2, 0x26F3 }, { 0x26F5, 0x26F5 }, { 0x26FA, 0x26FA }, { 0x26FD, 0x26FD },
	{ 0x2705, 0x2705 }, { 0x270A, 0x270B }, { 0x2728, 0x2728 }, { 0x274C, 0x274C }, { 0x274E, 0x274E }, { 0x2753, 0x2755 }, { 0x2757, 0x2757 },
	{ 0x2795, 0x2797 }, { 0x27B0, 0x27B0 }, { 0x27BF, 0x27BF }, { 0x2B1B, 0x2B1C }, { 0x2B50, 0x2B50 }, { 0x2B55, 0x2B55 }, { 0x2E80, 0x303E },
	{ 0x3041, 0xA4CF }, { 0xA960, 0xA97F }, { 0xAC00, 0xD7A3 }, { 0xF900, 0xFAFF }, { 0xFE30, 0xFE6F }, { 0xFF00, 0xFF60 }, { 0xFFE0, 0xFFE6 },
	{ 0x1F000, 0x3FFFD },
}
-- Marks that stand on the letter before them.
local MARKS = { { 0x0300, 0x036F }, { 0x1160, 0x11FF }, { 0x200B, 0x200F }, { 0x20D0, 0x20FF }, { 0x2060, 0x2060 }, { 0xFE00, 0xFE0F }, { 0x1F3FB, 0x1F3FF }, { 0xE0000, 0xE0FFF } }
local function among(ranges: { { number } }, code: number): boolean
	for _, range in ranges do
		if code >= range[1] and code <= range[2] then
			return true
		end
	end
	return false
end

export type Letter = { text: string, wide: number, alone: boolean }

--- The letters of a text, each with its marks and its number of cells. One that is `alone` is no single sign of a picture's list.
function grid.letters(text: string): { Letter }
	local out: { Letter } = {}
	local joins, flag = false, false
	for _, code in utf8.codes(text) do
		local last = out[#out]
		local half = code >= 0x1F1E6 and code <= 0x1F1FF -- two of these are a flag
		if code >= 0x300 and last and (joins or (half and flag) or among(MARKS, code)) then
			last.text ..= utf8.char(code)
			last.alone = true
			flag = false
		else
			table.insert(out, { text = utf8.char(code), wide = if code >= 0x1100 and among(WIDE, code) then 2 else 1, alone = code > 0xFFFF })
			flag = half
		end
		joins = code == 0x200D
	end
	return out
end

function grid.cells(text: string): number
	local wide = 0
	for _, letter in grid.letters(text) do
		wide += letter.wide
	end
	return wide
end

--- The text in at most so many cells; what is cut ends in `…`.
function grid.cut(text: string, most: number): string
	if grid.cells(text) <= most then
		return text
	end
	local wide, kept = 1, {}
	for _, letter in grid.letters(text) do
		wide += letter.wide
		if wide > most then
			break
		end
		table.insert(kept, letter.text)
	end
	return table.concat(kept) .. "…"
end

local seen: { [string]: { number } } = {}
local function rgb(hex: string): { number }
	local found = seen[hex]
	if not found then
		found = { tonumber(string.sub(hex, 2, 3), 16) :: number, tonumber(string.sub(hex, 4, 5), 16) :: number, tonumber(string.sub(hex, 6, 7), 16) :: number }
		seen[hex] = found
	end
	return found
end
function grid.mixed(from: string, to: string, share: number): string
	local a, b, k = rgb(from), rgb(to), math.clamp(share, 0, 1)
	return string.format("#%02x%02x%02x", math.round(a[1] + (b[1] - a[1]) * k), math.round(a[2] + (b[2] - a[2]) * k), math.round(a[3] + (b[3] - a[3]) * k))
end
--- The colour at a share of the way along some colours.
function grid.along(colours: { string }, share: number): string
	local at = math.clamp(share, 0, 1) * (#colours - 1)
	local k = math.min(#colours - 2, math.floor(at))
	return if #colours == 1 then colours[1] else grid.mixed(colours[k + 1], colours[k + 2], at - k)
end

local function light(colour: { number }): number
	local sum = 0
	for k, weight in { 0.2126, 0.7152, 0.0722 } do
		local part = colour[k] / 255
		sum += weight * (if part <= 0.03928 then part / 12.92 else ((part + 0.055) / 1.055) ^ 2.4)
	end
	return sum
end
local inks: { [string]: string } = {}
--- Letters for a coloured cell: its own hue, as deep as it takes to read them at 4.5 to 1.
function grid.tone(fill: string): string
	if not inks[fill] then
		local back = rgb(fill)
		local low, high = math.min(back[1], back[2], back[3]), math.max(back[1], back[2], back[3])
		local ink, deep = back, 0.4
		repeat
			ink = {}
			for k = 1, 3 do
				ink[k] = math.round(255 * deep * (0.05 + 1.9 * (back[k] - low) / math.max(1, high - low)))
			end
			deep -= 0.01
		until deep < 0 or (light(back) + 0.05) / (light(ink) + 0.05) >= 4.5
		inks[fill] = string.format("#%02x%02x%02x", ink[1], ink[2], ink[3])
	end
	return inks[fill]
end

--- The outline of a pill of so many cells: its ends are half circles, a cell wide.
function grid.outline(cells: number): string
	local wide = cells * CELL
	return string.format("M%.1f 0H%.1fA%.1f %.2f 0 0 1 %.1f %.1fH%.1fA%.1f %.2f 0 0 1 %.1f 0z", CELL, wide - CELL, CELL, MID, wide - CELL, ROW, CELL, CELL, MID, CELL)
end
--- One cell after the other in its colour, from x = 0.
function grid.steps(colours: { string }): string
	local out, from = {}, 1
	for k, colour in colours do
		if colours[k + 1] ~= colour then
			table.insert(out, string.format('<path fill="%s" d="M%.1f 0H%.1fV%.1fH%.1fz"/>', colour, (from - 1) * CELL, k * CELL, ROW, (from - 1) * CELL))
			from = k + 1
		end
	end
	return '<g shape-rendering="crispEdges">' .. table.concat(out) .. "</g>"
end
--- The colours of a pill, one for each cell.
function grid.graded(colours: { string }, cells: number): { string }
	local out = {}
	for k = 1, cells do
		out[k] = grid.along(colours, (k - 1) / math.max(1, cells - 1))
	end
	return out
end
-- A gauge: the last cell that is reached is mixed with the empty track.
local function gauge(colours: { string }, cells: number, percent: number, track: string): { string }
	local out = grid.graded(colours, cells)
	for k = 1, cells do
		out[k] = grid.mixed(track, out[k], percent / 100 * cells - (k - 1))
	end
	return out
end

-- A gauge of the status line: its first cell is the round end, and between the ends it is filled up to the exact point.
local function filled(colour: string, cells: number, percent: number, track: string): string
	local reach = if percent <= 0 then 0 elseif percent >= 100 then cells else 1 + (cells - 2) * percent / 100
	return string.format('<path fill="%s" d="M0 0H%.1fV%.1fH0z"/><path fill="%s" d="M0 0H%.1fV%.1fH0z"/>', track, cells * CELL, ROW, colour, reach * CELL, ROW)
end

-- What a terminal draws itself, so that it joins the next cell and row.
local LINES = {
	["─"] = "M%.1f 7.5h7.8v1h-7.8z",
	["━"] = "M%.1f 7h7.8v2h-7.8z",
	["│"] = "M%.1f 0m3.4 0h1v16.5h-1z",
	["└"] = "M%.1f 0m3.4 0h1v7.5h3.4v1h-4.4z",
	["├"] = "M%.1f 0m3.4 0h1v7.5h3.4v1h-3.4v8h-1z",
}
local BRANCH = '<g fill="none" stroke="%s"><circle cx="2.2" cy="3.9" r="1.3"/><circle cx="6" cy="5.6" r="1.3"/><path d="M2.2 5.2V13M6 6.9C6 9.4 2.2 8.4 2.2 11"/></g>'

-- How much of a limit is used, as a ring filled by the quarter.
local function ring(percent: number, ink: string): string
	local quarters = math.clamp(math.ceil(percent / 25), 1, 4)
	local ends = { "A2.9 2.9 0 0 1 6.8 8.3", "A2.9 2.9 0 0 1 3.9 11.2", "A2.9 2.9 0 1 1 1 8.3" }
	local pie = if quarters == 4 then '<circle cx="3.9" cy="8.3" r="2.9"/>' else string.format('<path d="M3.9 8.3V5.4%sz"/>', ends[quarters])
	return string.format('<g fill="%s">%s<circle cx="3.9" cy="8.3" r="2.9" fill="none" stroke="%s"/></g>', ink, pie, ink)
end

export type Part = {
	text: string,
	ink: string,
	at: number,
	wide: number,
	bold: boolean?,
	pill: { string }?, -- its colours from left to right
	tone: boolean?, -- letters in the hue of their cells
	share: number?, -- a gauge
	exact: boolean?, -- one that is filled up to a point in a cell
	sign: string?, -- a drawn one, `ring` or `branch`
	live: string?, -- the name of what moves while Codex works: a badge, or a rail a light walks along
}
export type Look = { bold: boolean?, pill: { string }?, tone: boolean?, share: number?, exact: boolean?, sign: string?, live: string? }

-- A row of words, each at its cell.
local Row = {}
Row.__index = Row
function grid.row(at: number?)
	return setmetatable({ parts = {} :: { Part }, at = at or 0, least = nil :: number? }, Row)
end
function Row.put(self: any, text: string, ink: string, look: Look?)
	local part: Part = if look then table.clone(look) :: any else {} :: any
	part.text, part.ink, part.at, part.wide = text, ink, self.at, grid.cells(text)
	table.insert(self.parts, part)
	self.at += part.wide
	return self
end
function Row.bold(self: any, text: string, ink: string)
	return self:put(text, ink, { bold = true })
end
function Row.gap(self: any, n: number?)
	self.at += n or 1
	return self
end
function Row.to(self: any, at: number)
	self.at = math.max(self.at, at)
	return self
end
function Row.pill(self: any, text: string, ink: string, colours: { string }, look: Look?)
	local own = if look then table.clone(look) else {}
	own.pill = colours
	return self:put(" " .. text .. " ", ink, own)
end
function Row.bar(self: any, share: number, wide: number, colours: { string }, exact: boolean?)
	return self:put(string.rep(" ", wide), "ink", { pill = colours, share = math.clamp(share, 0, 100), exact = exact })
end
-- What stands between backticks is a command and drawn bright.
function Row.sentence(self: any, text: string, ink: string, bright: string)
	for plain, command in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		if plain ~= "" then
			self:put(plain, ink)
		end
		if command ~= "" then
			self:bold(command, bright)
		end
	end
	return self
end
--- The last cell up to `at` where the row can end without cutting a letter, a pill or a gauge in two.
function Row.ending(self: any, at: number): number
	for _, part in self.parts do
		if part.at < at and at < part.at + part.wide then
			if part.pill then
				return part.at
			end
			local x = part.at
			for _, letter in grid.letters(part.text) do
				if x + letter.wide > at then
					return x
				end
				x += letter.wide
			end
		end
	end
	return at
end

--- Rows as shapes, the first cell at `left` px. The pill of a `live` part is a film of its own when the card moves (glow.luau).
function grid.draw(rows: { any }, ink: { [string]: any }, left: number, moving: boolean?): string
	local shapes, texts = {}, {}
	for k, one in rows do
		local y = (k - 1) * ROW
		local lines: { [string]: { string } }, runs: { [string]: { letters: { string }, places: { string }, bold: boolean, ink: string } } = {}, {}
		for n, part in one.parts do
			local x = left + part.at * CELL
			local own = ink[part.ink] or part.ink
			local stops = {}
			for at, colour in part.pill or {} do
				stops[at] = ink[colour] or colour
			end
			local fills = part.pill and (if part.share then gauge(stops, part.wide, part.share, ink.track) else grid.graded(stops, part.wide))
			if fills and not (moving and part.live) then
				local id = string.format("p%d-%d", k, n)
				table.insert(shapes, string.format('<clipPath id="%s"><path d="%s"/></clipPath><g transform="translate(%.1f %.1f)"><g clip-path="url(#%s)">%s</g></g>', id, grid.outline(part.wide), x, y, id, if part.exact then filled(stops[#stops], part.wide, part.share or 0, ink.track) else grid.steps(fills)))
			end
			if part.sign then
				table.insert(shapes, string.format('<g transform="translate(%.1f %.1f)">%s</g>', x, y, if part.sign == "ring" then ring(part.share or 0, own) else string.format(BRANCH, own)))
			end
			local cell = 0
			for _, letter in grid.letters(if part.share then "" else part.text) do
				local colour = if part.tone and fills then grid.tone(fills[cell + 1]) else own
				local middle = x + (cell + letter.wide / 2) * CELL
				if LINES[letter.text] then
					lines[own] = lines[own] or {}
					table.insert(lines[own], string.format(LINES[letter.text], x + cell * CELL))
				elseif letter.alone then
					table.insert(texts, string.format('<text x="%.1f" y="%.1f" fill="%s">%s</text>', middle, y + BASE, colour, grid.safe(letter.text)))
				elseif not string.match(letter.text, "^%s$") then
					local key = colour .. tostring(part.bold)
					runs[key] = runs[key] or { letters = {}, places = {}, bold = part.bold == true, ink = colour }
					table.insert(runs[key].letters, letter.text)
					table.insert(runs[key].places, string.format("%.1f", middle))
				end
				cell += letter.wide
			end
		end
		local drawn = {}
		for colour, paths in lines do
			table.insert(drawn, string.format('<path transform="translate(0 %.1f)" shape-rendering="crispEdges" fill="%s" d="%s"/>', y, colour, table.concat(paths)))
		end
		for _, run in runs do
			table.insert(drawn, string.format('<text x="%s" y="%.1f" fill="%s"%s>%s</text>', table.concat(run.places, " "), y + BASE, run.ink, if run.bold then ' font-weight="700"' else "", grid.safe(table.concat(run.letters))))
		end
		table.sort(drawn) -- the same rows have the same picture
		table.move(drawn, 1, #drawn, #texts + 1, texts)
	end
	return table.concat(shapes) .. '<g text-anchor="middle">' .. table.concat(texts) .. "</g>"
end

return grid
