-- The room a card has. Tern enlarges the input's part of a chat with the user's font: 13 px is its own size. The card lies in
-- that part and is enlarged with it, and it is as wide as the input in each of Tern's looks. The evening and the running
-- tool lie beside that part, so they are given the scale, and so are the limits of a chat's width and height.
export type Room = {
	scale: number,
	most: number, -- px the card is wide at most; these and `side` are before the scale
	side: number, -- px of a chat that its card never gets
	outer: string, -- the width of the card in the chat
	inner: string, -- the same width in the input's part
	wide: string?, -- the width in the chat of a card that is not as wide as its column
	after: string?, -- the room right of the card in that part, where the card is not in the middle
	near: number?, -- and px before the scale from the end of a narrow chat to that card
}

local room = {}

--- Nobody tells the font of a phone, so its card has one size.
room.PHONE = { scale = 1, most = 720, side = 44, outer = "min(720px, 100% - 24px)", inner = "min(720px / var(--sf-zoom, 1), 100% - 24px)" } :: Room

local EDGE = 20 -- px Tern keeps free beside every chat
local FREE = 16 -- px before the scale from a status line in one row to both ends of its chat
-- The widest card at Tern's chat widths Standard, Wide and Full.
local READER = { Standard = "720px", Wide = "840px", Full = "max(720px, 100% - 160px)" }
local SPINE = { Standard = 824, Wide = 1144, Full = 9999 }

function room.of(style: string?, width: string?, font: number?): Room
	local scale = (font or 13) / 13
	if style == "Console" then
		-- Tern moves this input's left end in by the width of three terminal letters (--cn-gut) and back out by 12 px.
		return {
			scale = scale,
			most = 1028,
			side = EDGE + 12,
			outer = "min(1040px, 100%)",
			inner = "calc(min(1040px, 100%) + 12px - var(--cn-gut, 12px))",
			wide = "calc(min(1040px, 100%) + 12px - 3ch)", -- that width is known in the input's part only
			after = "max(0px, (100% - 1040px) / 2)",
			near = EDGE / 2 / scale + 12, -- the room Tern keeps free is not enlarged
		}
	end
	if style == "Spine" then
		local most = SPINE[width or ""] or SPINE.Standard
		return { scale = scale, most = most, side = EDGE + 96, outer = string.format("min(%dpx, 100%% - 2 * max(16px, min(40px, 4%%)) - 16px)", most), inner = "calc(100% - 2 * var(--sp-side) - 16px)" }
	end
	local most = READER[width or ""] or READER.Standard
	local wide = string.format("min(%s, 100%% - 32px)", most)
	return { scale = scale, most = if width == "Full" then 9999 elseif width == "Wide" then 840 else 720, side = EDGE + (if width == "Full" then 160 else 32), outer = wide, inner = wide }
end

--- The width of the narrowest chat, before the scale, that holds a status line of so many px in one row.
function room.holds(size: Room, line: number): number
	local all = line + 1 + FREE
	if size.near then
		-- The middle of this input is 6 px right of the chat's, and a line no wider than the input begins where that does.
		return math.min(all + FREE + 12, math.max(all + size.near, 2 * all - 1016))
	end
	return all + FREE
end

local function ask(settings: any, name: string): any
	local ok, answer = pcall(function()
		return settings:get(name)
	end)
	return if ok then answer else nil
end

--- What the user chose in Tern's settings. A Tern without one of them has its usual look.
function room.chosen(settings: any): Room
	return room.of(ask(settings, "surface_chat"), ask(settings, "chat_width"), tonumber(ask(settings, "ui_font_size") or ask(settings, "font_size")))
end

--- The font of the user's terminal, one name or a list of them; "" when none is set.
function room.font(settings: any): string
	local name = ask(settings, "font_family")
	return if type(name) == "string" then name else ""
end

return room
