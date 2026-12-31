-- The evening of the card, in the cells of a terminal: half a sun of blocks with light running up it, stars, a shooting star
-- and the sea, both as letters. It is a film: the frames stand one below the other in one picture, and Tern moves the
-- picture. Nothing here runs then.

local grid = require("./grid")

local evening = {}

local CELL, ROW = grid.CELL, grid.ROW
evening.SUN = 18 -- cells
evening.BEFORE = 45 -- cells of a frame before the sun
local WIDE = evening.BEFORE + evening.SUN + 27 -- cells of a frame
local PITCH = 3 * ROW + 4.5 -- px from one frame to the next
local FRAMES, SECONDS = 40, 4.8
local TURN = 2 * math.pi

-- Row and cell, from the sun's left edge.
local STARS = { { 0, -36 }, { 0, -30 }, { 0, -18 }, { 0, -9 }, { 0, 22 }, { 0, 26 }, { 1, -40 }, { 1, -24 }, { 1, -13 }, { 1, -5 }, { 1, 20 }, { 1, 25 } }
local DASH = { { "*", "#e6ebff" }, { "-", "#b3c0f8" }, { "-", "#9db0f6" }, { ".", "#7aa2f7" } }

-- The sun: the height of each column in eighths of a row, for each of its rows, with a slit over the lower two.
local HEIGHTS: { { number } } = {}
for row = 1, 3 do
	HEIGHTS[row] = {}
	for x = 1, evening.SUN do
		local reach = (x - (evening.SUN + 1) / 2) / (evening.SUN / 2)
		local full = math.round(math.sqrt(1 - reach * reach) * 24)
		HEIGHTS[row][x] = math.clamp(full - (3 - row) * 8, 0, 9 - row)
	end
end

local function frame(k: number, sun: { string }, sea: { string }, faint: string, still: boolean, out: { string })
	local t = k / FRAMES
	local top = k * PITCH
	local runs: { [string]: { string } } = {}
	local order = {}
	local function put(letter: string, row: number, cell: number, colour: string, bold: boolean?)
		local key = string.format('y="%.1f" fill="%s"%s', top + row * ROW + 12.5, colour, if bold then ' font-weight="700"' else "")
		if not runs[key] then
			runs[key] = {}
			table.insert(order, key)
		end
		table.insert(runs[key], letter)
		table.insert(runs[key], string.format("%.1f", (evening.BEFORE + cell + 0.5) * CELL))
	end
	-- Every wave comes round a whole number of times, so the film has no seam.
	for x = 0, WIDE - 1 do
		local cell = x - evening.BEFORE
		if cell < 0 or cell >= evening.SUN then
			local off = cell - (evening.SUN - 1) / 2
			local far = math.abs(off)
			local level = 1.05 - far / 34 + 0.62 * (math.sin(far * 0.62 - 2 * TURN * t) + 0.8 * math.sin(off * 0.31 + TURN * t) + 0.6 * math.sin(off * 1.37 - TURN * t))
			if level >= 0.22 then
				local colour = grid.mixed(faint, grid.along(sea, math.round(far / 52 * 16) / 16), math.min(8, math.round((0.2 + level * 0.55) * 8)) / 8)
				put(if level > 1 then "~" elseif level > 0.55 then "-" else ".", 2, cell, colour, level > 1.5)
			end
		end
	end
	for _, star in STARS do
		local light = 0.5 + 0.5 * math.sin(TURN * t + star[2] * 2.1)
		put(if light > 0.85 then "*" elseif light > 0.45 then "+" else ".", star[1], star[2], grid.mixed(faint, if star[2] % 2 == 1 then "#bb9af7" else "#7dcfff", 0.35 + 0.65 * math.round(light * 8) / 8))
	end
	-- One shooting star a round, behind the sun.
	local dash = (t * SECONDS - 0.4) / 1.1
	if not still and dash >= 0 and dash < 1 then
		local head = math.round(evening.SUN + 22 - dash * 34)
		for n, piece in DASH do
			local cell = head + n - 1
			if cell < 2 or cell > 15 then
				put(piece[1], 0, cell, piece[2], n == 1)
			end
		end
	end
	for _, key in order do
		local letters, places = {}, {}
		for n = 1, #runs[key], 2 do
			table.insert(letters, runs[key][n])
			table.insert(places, runs[key][n + 1])
		end
		table.insert(out, string.format('<text %s x="%s">%s</text>', key, table.concat(places, " "), table.concat(letters)))
	end
	table.insert(out, '<g shape-rendering="crispEdges">')
	for row = 1, 3 do
		-- Light runs up the sun and ripples across it.
		local from = 1
		local function colour(x: number): string
			local heat = if still then 0.25 else 0.5 + 0.5 * math.sin(2 * TURN * t + (row - 1) * 1.5 + 0.55 * math.sin(x * 0.8 + TURN * t))
			return grid.mixed(sun[row], "#ffffff", 0.38 * math.round(heat * 12) / 12)
		end
		local now = colour(1)
		for x = 1, evening.SUN do
			local high, next = HEIGHTS[row][x], if x < evening.SUN then colour(x + 1) else ""
			if next ~= now or HEIGHTS[row][x + 1] ~= high then
				if high > 0 then
					table.insert(out, string.format('<path fill="%s" d="M%.1f %.2fV%.2fH%.1fV%.2fz"/>', now, (evening.BEFORE + from - 1) * CELL, top + row * ROW, top + row * ROW - high * ROW / 8, (evening.BEFORE + x) * CELL, top + row * ROW))
				end
				from = x + 1
			end
			now = next
		end
	end
	table.insert(out, "</g>")
end

--- The size of a film. Without it a picture keeps its own, which does not grow with the user's font.
function evening.size(still: boolean): string
	return string.format("%.1fpx %.1fpx", WIDE * CELL, PITCH * (if still then 1 else FRAMES))
end

--- The film in these colours, in the user's font; `still` has its first frame alone.
function evening.film(sun: { string }, sea: { string }, faint: string, still: boolean, family: string?): string
	local out = { '<g text-anchor="middle">' }
	for k = 0, if still then 0 else FRAMES - 1 do
		frame(k, sun, sea, faint, still, out)
	end
	table.insert(out, "</g>")
	return grid.picture(WIDE * CELL, PITCH * (if still then 1 else FRAMES), table.concat(out), family)
end

--- The keyframes and the animation of the picture that has the film as its last layer: a style has one position list, so
--- the places `before` it are in both of them.
function evening.play(name: string, before: string, x: string, y: string): (string, string)
	local frames = string.format("@keyframes %s { from { background-position: %s%s %s; } to { background-position: %s%s calc(%s - %.1fpx); } }", name, before, x, y, before, x, y, FRAMES * PITCH)
	return frames, string.format("animation: %s %.1fs steps(%d) infinite;", name, SECONDS, FRAMES)
end

return evening
