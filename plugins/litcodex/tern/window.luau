-- The LIT card above and the status line below the input of every Codex chat in the tab in front. LitCodex's hooks leave
-- one small file per pane; this reads them when the focus or a split moves and once a second, and hands Tern a style sheet
-- (card.luau) for the panes that have one. No file, a broken one or one older than a day: the chat looks as Tern draws it.
local tern = require("tern")
local facts = require("./facts")
local card = require("./card")

local MAX_BYTES = 64 * 1024
local PICTURES_MS = 150 -- what Tern needs to read new pictures
local INPUT_MS = 5000 -- how often the numbers in a chat's own input are looked up

type Input = { at: number, five: number?, week: number? }
type Drawn = { key: string, css: string, pictures: { string } }

local function folder(): string
	local ok, dir = pcall(function()
		return tern.json.decode(tern.fs.read("config.json", MAX_BYTES)).dir
	end)
	if ok and type(dir) == "string" and dir ~= "" then
		return dir
	end
	return (tern.getenv("HOME") or "") .. "/.codex/litcodex/tern"
end

local dir = folder()
local inputs: { [number]: Input } = {}
local drawn: { [number]: Drawn } = {}
local sheet, clock = "", ""
local coming: string? = nil -- the sheet whose pictures Tern is reading

-- Tern writes no pane id on the page, only which edges of the window a pane touches. Two chats that touch the same ones
-- cannot be told apart, so neither gets a card: none is better than the card of another chat.
local SIDES = { "edge-l", "edge-t", "edge-r", "foot" }
local function find(tree, sides: { boolean }, found: { [number]: string })
	if tree.pane then
		local where = ".tn-pane.agent:not(.off)"
		for k, side in SIDES do
			where ..= if sides[k] then "." .. side else ":not(." .. side .. ")"
		end
		found[tree.pane] = where
		return
	end
	local left, top, right, foot = sides[1], sides[2], sides[3], sides[4]
	if tree.split == "right" then
		find(tree[1], { left, top, false, foot }, found)
		find(tree[2], { false, top, right, foot }, found)
	else
		find(tree[1], { left, top, right, false }, found)
		find(tree[2], { left, false, right, foot }, found)
	end
end

-- The chats of the tab in front, and the selector of each one that can be told apart.
local function chats(session): { { pane: number, where: string } }
	local focused = session:focused()
	local tab = focused and session:tab_of(focused)
	local layout = tab and session:layout(tab)
	local found, out = {}, {}
	if not layout then
		return out
	end
	find(if layout.zoomed then { pane = focused } else layout.root, { true, true, true, true }, found)
	local same = {}
	for pane, where in found do
		local info = session:pane(pane)
		if info and info.kind == "agent" then
			same[where] = (same[where] or 0) + 1
			table.insert(out, { pane = pane, where = where })
		end
	end
	for k = #out, 1, -1 do
		if same[out[k].where] > 1 then
			table.remove(out, k)
		end
	end
	table.sort(out, function(a, b)
		return a.pane < b.pane
	end)
	return out
end

local function words(node: any, found: { string })
	local p = node.p or {}
	if type(p.text) == "string" then
		table.insert(found, p.text)
	end
	for _, span in if type(p.spans) == "table" then p.spans else {} do
		if type(span) == "table" and type(span.t) == "string" then
			table.insert(found, span.t)
		end
	end
	for _, child in node.c or {} do
		words(child, found)
	end
end

-- The limits as the chat's own input shows them.
local function input(session, pane: number, now: number): Input
	local known = inputs[pane]
	if known and now - known.at < INPUT_MS then
		return known
	end
	local fresh: Input = { at = 0 } -- a chat without an input yet is asked again at the next look
	pcall(function()
		local found = {}
		words(session:surface(pane, { root = "dock" }).main, found)
		local all = table.concat(found, " ")
		fresh.five = tonumber(string.match(all, "5h%s+(%d+)%%"))
		fresh.week = tonumber(string.match(all, "7d%s+(%d+)%%") or string.match(all, "1w%s+(%d+)%%"))
		fresh.at = now
	end)
	inputs[pane] = fresh
	return fresh
end

local function look(cx)
	local session, now = cx.session, os.time() * 1000
	local sheets, ticks, pictures = {}, {}, {}
	local kept: { [number]: Drawn } = {}
	for _, chat in chats(session) do
		local pane = chat.pane
		local ok, raw = pcall(tern.fs.read, string.format("%s/%d.json", dir, pane), MAX_BYTES)
		local m = if ok and raw then facts.read(raw, now) else nil
		if m then
			local status = facts.status(m, function()
				return input(session, pane, now)
			end)
			-- Most looks find nothing new, and drawing is the dear part.
			local key = string.format("%s %s %s %d %s", chat.where, tostring(status.five.percent), tostring(status.week.percent), #m.foot, raw)
			local one = drawn[pane]
			if not one or one.key ~= key then
				local css, own = card.sheet(chat.where, m, status)
				one = { key = key, css = css, pictures = own }
			end
			kept[pane] = one
			table.insert(sheets, one.css)
			table.move(one.pictures, 1, #one.pictures, #pictures + 1, pictures)
			if m.tool then
				table.insert(ticks, card.clock(chat.where, m, now))
			end
		end
	end
	drawn = kept
	for pane in inputs do
		if not kept[pane] then
			inputs[pane] = nil
		end
	end

	local css = table.concat(sheets, "\n")
	-- Tern reads a picture on the side. New ones wait in a corner nobody sees and the sheet follows, or the card would blink.
	if css ~= (coming or sheet) then
		coming = css
		tern.css("pictures", if #pictures == 0 then "" else card.corner(pictures))
		tern.timer(PICTURES_MS, function()
			if coming == css then
				sheet, coming = css, nil
				tern.css("chats", css)
			end
		end)
	end
	local live = table.concat(ticks, "\n")
	if live ~= clock then
		clock = live
		tern.css("clock", live)
	end
end

local function tick(cx)
	pcall(look, cx)
	tern.timer(1000, tick)
end
tern.timer(0, tick)
for _, name in { "focus", "split_resized", "zoom_changed" } do
	tern.on(name, function(_, cx)
		pcall(look, cx)
	end)
end
