-- What moves on the card itself while Codex works: the LIT mark and the badge of the stage breathe, a light runs over the
-- cells of that badge and of the skill in use, a new badge opens with a flash, a comet runs along the upper edge and back
-- along the lower one, and a light walks the rail to the stage at work and those of running helpers. A badge is a film as
-- the evening is, with its frames more than a card's height apart, so that only one of them is ever in the card.

local grid = require("./grid")

local glow = {}

local CELL = grid.CELL
local BEATS, OPENING = 24, 12 -- frames of a round, and of a badge that opens
local STEPS, SECONDS = 96, 4.8 -- two rounds: the comet needs one for each edge
glow.COMET = 12 * CELL -- px

export type Badge = { x: number, y: number, cells: number, fill: { string }, breath: number, sweep: boolean, fresh: boolean }
export type Light = { x: number, y: number, cells: number, late: number }

--- The film of one badge, its frames `pitch` px apart. Returns its size and its shapes.
function glow.film(badge: Badge, pitch: number): (number, number, string)
	local cells = badge.cells
	local out = {
		string.format('<defs><clipPath id="c"><path d="%s"/></clipPath><g id="b" clip-path="url(#c)">%s</g><path id="w" fill="#fff" d="%s"/></defs>', grid.outline(cells), grid.steps(grid.graded(badge.fill, cells)), grid.outline(cells)),
	}
	local frames = if badge.fresh then BEATS + OPENING else BEATS
	for k = 0, frames - 1 do
		local y = k * pitch
		if k < BEATS then
			table.insert(out, string.format('<use href="#b" y="%.1f"/>', y))
			local lift = badge.breath * (0.5 - 0.5 * math.cos(2 * math.pi * k / BEATS))
			if lift > 0.01 then
				table.insert(out, string.format('<use href="#w" y="%.1f" fill-opacity="%.2f"/>', y, lift))
			end
			if badge.sweep then
				local reach = math.max(2, cells * 0.2)
				local beam = -reach + (cells + 2 * reach) * (k / BEATS) * 1.3
				local lit = {}
				for n = 0, cells - 1 do
					local share = 0.6 * (1 - math.abs(n + 0.5 - beam) / reach)
					if share > 0.04 then
						table.insert(lit, string.format('<path fill-opacity="%.2f" d="M%.1f 0h7.8v16.5h-7.8z"/>', share, n * CELL))
					end
				end
				if #lit > 0 then
					table.insert(out, string.format('<g transform="translate(0 %.1f)"><g clip-path="url(#c)" fill="#fff" shape-rendering="crispEdges">%s</g></g>', y, table.concat(lit)))
				end
			end
		else
			-- It opens past its size, comes back, and cools down from white.
			local t = (k - BEATS + 1) / OPENING
			local size = math.min(1, 1 + 2.7 * (t - 1) ^ 3 + 1.7 * (t - 1) ^ 2)
			local now = grid.outline(math.clamp(math.round(cells * size), 3, cells))
			table.insert(out, string.format('<g transform="translate(0 %.1f)"><path fill="%s" d="%s"/><path fill="#fff" fill-opacity="%.2f" d="%s"/></g>', y, grid.along(badge.fill, 0.5), now, 0.8 * (1 - t), now))
		end
	end
	return cells * CELL, frames * pitch, table.concat(out)
end

--- The two comets, one for each edge, as pictures of the sheet: a head in `bright`, with a tail that cools down.
function glow.comets(bright: string): { string }
	local tail = "transparent, #ff6337 45%, #ff2d95 82%, " .. bright .. " 95%)"
	return { "linear-gradient(90deg, " .. tail, "linear-gradient(270deg, " .. tail }
end

--- The keyframes that move all of it at once: a style has one position list, so every layer is in every step.
--- The lights lie over all else; `before` and `after` are the places of the layers that stand still. The edges lie at `line` px from the top of their row.
function glow.keyframes(name: string, before: { string }, badges: { Badge }, lights: { Light }, after: { string }, pitch: number, edge: { from: number, ends: number, foot: number, line: number }, z: (number) -> string): string
	local function step(k: number, opening: number?): string
		local list = {}
		for _, light in lights do
			local at = math.floor(((k / STEPS * 3.4 + light.late) % 1) * light.cells)
			table.insert(list, z(light.x + at * CELL) .. " " .. z(light.y))
		end
		table.move(before, 1, #before, #list + 1, list)
		for _, badge in badges do
			local beat = if opening and badge.fresh then BEATS + opening else (k // 2) % BEATS
			table.insert(list, z(badge.x) .. " " .. z(badge.y - beat * pitch))
		end
		-- The comet keeps to the line: from behind the title to before the state, and back from the corner to the facts.
		local u = k / (STEPS / 2)
		if u < 1 then
			table.insert(list, string.format("calc(%s + (100%% - %s) * %.4f) %s", z(edge.from), z(edge.from + edge.ends), u, z(edge.line)))
			table.insert(list, "-200px 0")
		else
			table.insert(list, "-200px 0")
			table.insert(list, string.format("calc(var(--litcodex-base) + max(0px, 100%% - var(--litcodex-base) - %s) * %.4f) %s", z(12.2), 2 - u, z(edge.foot + edge.line)))
		end
		table.move(after, 1, #after, #list + 1, list)
		return table.concat(list, ", ")
	end
	local out = {}
	for k = 0, STEPS - 1 do
		out[k + 1] = string.format("%.3f%% { background-position: %s; }", k / STEPS * 100, step(k))
	end
	local css = string.format("@keyframes %s { %s 100%% { background-position: %s; } }", name, table.concat(out, " "), step(0))
	local open = {}
	for k = 0, OPENING - 1 do
		open[k + 1] = string.format("%.1f%% { background-position: %s; }", k / OPENING * 100, step(0, k))
	end
	return css .. string.format("\n@keyframes %s-open { %s 100%% { background-position: %s; } }", name, table.concat(open, " "), step(0))
end

-- A new badge opens first, and the round begins when it is open.
function glow.play(name: string, fresh: boolean): string
	if fresh then
		return string.format("animation: %s-open 0.72s step-end 0.1s 1 backwards, %s %.1fs step-end 0.82s infinite;", name, name, SECONDS)
	end
	return string.format("animation: %s %.1fs step-end infinite;", name, SECONDS)
end

return glow
