-- The LIT picture over the card: in a chat that is still empty, and for a moment after a `lit` prompt. The installer draws
-- the same one in its smallest size (packages/litcodex-ai/src/synthwave.ts); its pixels are squares here.
local mark = {}

mark.SHOWN_MS = 6000 -- after a `lit` prompt
mark.LEAST = 560 -- px of the chat; a lower one has no room for it
mark.SPACE = 8 -- px between it and the card

local SIDE = 8 -- px of a pixel
local GROUND = 12 -- the rows above the ground, all there is after a `lit` prompt
local LETTER = 7.8 -- px at 13 px

local PIXELS = {
	"!!!!!!!%!!!!#!!!!!!!!!!!",
	"!%!!!!!!!!!!!!!!!!!!!!#!",
	"!!!!mm!!!mmmm!mmmmmm!!!!",
	"&&&&mc$&&&mc$$mccccc$&&&",
	"&&&&me$&&Ame$AA$me$$$&&&",
	"))#)mg$)--mg$---mg$)))))",
	"))))mh$)))mh$)))mh$)))%)",
	"))))mjmm11mj$111mj$)))))",
	"0000mlll$mllm333ml$00000",
	"00000$$$$0$$$$000$$00000",
	"555555555555555555555555",
	"6<66<6<6<66<6<66<6<6<66<",
	"6;6;;6;6;;6;6;6;;6;6;;6;",
	"6@@6@@6@@6@@6@@6@@6@@6@@",
}
local COLOURS: { [string]: string } = {
	["!"] = "#111122", ["#"] = "#88eeff", ["$"] = "#111111", ["%"] = "#ffffff", ["&"] = "#111133", [")"] = "#221133",
	["-"] = "#ff8833", ["0"] = "#331144", ["1"] = "#ff5555", ["3"] = "#ff4477", ["5"] = "#ffbbee", ["6"] = "#ff3399",
	[";"] = "#220033", ["<"] = "#ff55aa", ["@"] = "#ff77cc", ["A"] = "#ffaa44",
	-- The letters: mint at the top, emerald at the foot, with a white edge.
	["c"] = "#86f6b6", ["e"] = "#24c48a", ["g"] = "#beecdd", ["h"] = "#effdf6", ["j"] = "#98e8c5", ["l"] = "#047857", ["m"] = "#ffffff",
}
local NAME_INKS = { dark = { "#8be9fd", "#ff2d95", "#ffd23f" }, light = { "#006f99", "#c0186b", "#9a5b00" } }
local BEGAN_INKS = { dark = { "#ff6337", "#ff2d95", "#00e5ff" }, light = { "#bd3f0b", "#c0186b", "#006f99" } }

-- One path for all the runs of a colour keeps the picture small.
local function scene(rows: number): string
	local runs: { [string]: string } = {}
	for y = 1, rows do
		local row, from = PIXELS[y], 1
		for x = 1, #row do
			local sign = string.sub(row, x, x)
			if string.sub(row, x + 1, x + 1) ~= sign then
				local wide = x - from + 1
				runs[sign] = (runs[sign] or "") .. string.format("M%d %dh%dv1h-%dz", from - 1, y - 1, wide, wide)
				from = x + 1
			end
		end
	end
	local out = {}
	for sign, path in runs do
		table.insert(out, string.format('<path fill="%s" d="%s"/>', COLOURS[sign], path))
	end
	table.sort(out) -- the same picture has the same text
	return string.format('<g transform="scale(%d)" shape-rendering="crispEdges">%s</g>', SIDE, table.concat(out))
end

local function fill(inks: { string }): string
	return string.format('<linearGradient id="name"><stop stop-color="%s"/><stop offset=".5" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>', inks[1], inks[2], inks[3])
end

--- The width, the height and the shapes: over the name and the `version` in an empty chat, else over the workflow that
--- just `began`. `ink` is the colour of plain words.
function mark.draw(theme: string, ink: string, version: string?, began: string?): (number, number, string)
	local wide, rows = #PIXELS[1] * SIDE, if began then GROUND else #PIXELS
	local base = rows * SIDE + 15
	if began then
		local said = string.format('<text y="%d" font-size="13">🔥 <tspan font-weight="700" fill="url(#name)">LIT IGNITED · %s</tspan> 🔥</text>', base, began)
		return math.max(wide, (#began + 21) * LETTER), base + 5, scene(rows) .. fill((BEGAN_INKS :: any)[theme]) .. said
	end
	local said = string.format('<text x="%d" y="%d" font-size="13" text-anchor="middle" fill="url(#name)">LIT · codex cli</text>', wide / 2, base)
	if version then
		base += 16
		said ..= string.format('<text x="%d" y="%d" font-size="13" text-anchor="middle" fill="%s">litcodex %s</text>', wide / 2, base, ink, version)
	end
	return wide, base + 5, scene(rows) .. fill((NAME_INKS :: any)[theme]) .. said
end

return mark
