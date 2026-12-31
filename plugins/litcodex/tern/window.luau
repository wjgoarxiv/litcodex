-- The LIT card above and the status line below the input of every Codex chat in the tab in front. LitCodex's hooks leave
-- one small file per pane; this reads them when the focus or a split moves and once a second, and hands Tern a style sheet
-- (card.luau) for the panes that have one. No file, a broken one or one older than a day: the chat looks as Tern draws it.
-- The list in the sidebar (roster.luau, chats.luau) has the Codex chats of all tabs.
local tern = require("tern")
local facts = require("./facts")
local card = require("./card")
local grid = require("./grid")
local room = require("./room")
local roster = require("./roster")
local marks = require("./marks")
local question = require("./question")

local MAX_BYTES = 64 * 1024
local PICTURES_MS = 150 -- what Tern needs to read new pictures
local INPUT_MS = 5000 -- how often the numbers in a chat's own input are looked up
local DRAW_SECONDS = 0.02 -- a look draws one new card and more only within this time; Tern stops a plugin for a while after 0.05
local LIST_SECONDS = 15 -- how often Tern is asked for the state of every chat, in case a change was missed
local TELL_AGAIN = 5 -- looks; then the other half hears them again, because it may have started anew and know nothing

type Input = { at: number, five: number?, week: number?, five_reset: number?, week_reset: number? }
type Drawn = { where: string, key: string, css: string, pictures: { string }, most: number }
type Work = { names: { [string]: boolean }, fresh: { [string]: boolean }, round: number }

local ok, config = pcall(function()
	return tern.json.decode(tern.fs.read("config.json", MAX_BYTES))
end)
if not ok or type(config) ~= "table" then
	config = {}
end
local dir = if type(config.dir) == "string" and config.dir ~= "" then config.dir else (tern.getenv("HOME") or "") .. "/.codex/litcodex/tern"
-- `wsl`: this copy is in Tern for Windows and Codex runs in WSL. `dir` is a network path then, and reading it starts WSL when
-- it is asleep, so only chats that run in WSL are looked up: their folder is a Linux path.
local function reachable(info: any): boolean
	return config.wsl ~= true or string.sub(info.cwd or "", 1, 1) == "/"
end
local version: string? = if type(config.version) == "string" then config.version else nil
local inputs: { [number]: Input } = {}
local drawn: { [number]: Drawn } = {}
local works: { [number]: Work } = {} -- the badges each chat works at
local evenings: { [string]: string } = {} -- the evenings the page has, each with the font of its letters
local font = "" -- the user's
local wanted: { [string]: { look: string, moves: boolean } } = {}
local sheet, clock = "", ""
local coming: string? = nil -- the sheet whose pictures Tern is reading
local told = { looks = 0, limits = "" }
local states: { [number]: string } = {} -- Tern's word for each chat; it tells every change
local answers: { [number]: { text: string?, question: any } } = {} -- the last answer of each chat and, once looked for, its question or false
local list = { on = false, away = false, text = "", folded = tern.kv.get("chats-folded") == true, asked = 0 }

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
		if same[out[k].where] > 1 or not reachable(session:pane(out[k].pane)) then
			table.remove(out, k)
		end
	end
	table.sort(out, function(a, b)
		return a.pane < b.pane
	end)
	return out
end

-- The words in a node, and by them the help text Tern shows over it.
local function words(node: any, found: { string }, help: { [string]: string })
	local p, from = node.p or {}, #found + 1
	if type(p.text) == "string" then
		table.insert(found, p.text)
	end
	for _, span in if type(p.spans) == "table" then p.spans else {} do
		if type(span) == "table" and type(span.t) == "string" then
			table.insert(found, span.t)
		end
	end
	for _, child in node.c or {} do
		words(child, found, help)
	end
	if type(p.title) == "string" then
		help[table.concat(found, " ", from)] = p.title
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
		local found, help = {}, {}
		words(session:surface(pane, { root = "dock" }).main, found, help)
		local all = table.concat(found, " ")
		fresh.five = tonumber(string.match(all, "5h%s+(%d+)%%"))
		fresh.week = tonumber(string.match(all, "7d%s+(%d+)%%") or string.match(all, "1w%s+(%d+)%%"))
		for shown, text in help do
			if string.match(shown, "^5h%s") then
				fresh.five_reset = facts.reset(text, now)
			elseif string.match(shown, "^7d%s") or string.match(shown, "^1w%s") then
				fresh.week_reset = facts.reset(text, now)
			end
		end
		fresh.at = now
	end)
	inputs[pane] = fresh
	return fresh
end

-- Until the first prompt a chat has nothing but Tern's greeting with the program's name, and what Tern itself sets up.
local function is_empty(session, pane: number): boolean
	local good, answer = pcall(function()
		local entries = session:surface(pane, { root = "main", nodes = 40 }).main.c
		for _, entry in entries do
			if entry.p.role ~= "omp.welcome" and entry.p.role ~= "omp.custom" then
				return false
			end
		end
		local found = {}
		words(entries[1], found, {})
		return found[1] == "Codex"
	end)
	return good and answer
end

-- The cards for phones are drawn by the host half, which sees no chat. The limits are the same in every one.
local function tell(cx)
	local limits: Input = { at = 0 }
	for _, one in inputs do
		if one.five or one.week then
			limits = one
		end
	end
	local empty = {}
	for _, info in cx.session:panes() do
		if info.kind == "agent" and is_empty(cx.session, info.pane) then
			table.insert(empty, info.pane)
		end
	end
	local news = { five = limits.five, week = limits.week, five_reset = limits.five_reset, week_reset = limits.week_reset, empty = empty }
	local text = tern.json.encode(news)
	told.looks += 1
	if text ~= told.limits or told.looks >= TELL_AGAIN then
		told = { looks = 0, limits = text }
		pcall(function()
			cx.hosts:send("local", news)
		end)
	end
end

-- Badges that came last open with a flash. Every change of badges begins a new round, because an animation that runs
-- already would go on over the opening. A count that goes on (`work 3/5`) is no new badge.
local function work_of(pane: number, m: any): Work
	local before = works[pane]
	local names, fresh, changed = {}, {}, false
	local function add(text: string)
		local name = string.gsub(text, " %d+/%d+$", "")
		names[name] = true
		if before and not before.names[name] then
			fresh[text], changed = true, true
		end
	end
	for _, stage in m.stages or {} do
		if stage.state == "now" then
			add(stage.name)
		end
	end
	for _, skill in m.skills or {} do
		if skill.now then
			add(skill.id)
		end
	end
	if before and not changed then
		return { names = names, fresh = before.fresh, round = before.round }
	end
	return { names = names, fresh = fresh, round = if before then before.round + 1 else 0 }
end

local function look(cx)
	local session, now = cx.session, os.time() * 1000
	local sheets, ticks, pictures = {}, {}, {}
	local kept: { [number]: Drawn }, working: { [number]: Work } = {}, {}
	wanted = {}
	local size = room.chosen(cx.settings)
	font = room.font(cx.settings)
	local began, late = os.clock(), false
	for _, chat in chats(session) do
		local pane = chat.pane
		local ok, raw = pcall(tern.fs.read, string.format("%s/%d.json", dir, pane), MAX_BYTES)
		local m = if ok and raw then facts.read(raw, now) else nil
		if not (m and m.last) and is_empty(session, pane) then
			m = m or if ok and raw then nil else facts.read(facts.blank(now, version), now)
			if m then
				m.empty = true
			end
		end
		if m then
			m.room, m.font = size, font
			if m.works and (states[pane] or "working") ~= "working" then
				m.whose = nil -- the turn was interrupted, which no hook hears
			end
			local status = facts.status(m, function()
				return input(session, pane, now)
			end, now)
			local work = work_of(pane, m)
			working[pane] = work
			wanted[m.look .. tostring(card.moves(m))] = { look = m.look, moves = card.moves(m) }
			-- Most looks find nothing new, and drawing is the dear part. The clock of the tool is not in the pictures.
			local tool = m.tool
			m.tool = tool and { name = tool.name }
			local key = string.format("%s %s %d %s", chat.where, tern.json.encode({ status.five.percent or "", status.five.left or "", status.week.percent or "", status.week.left or "" }), work.round, tern.json.encode(m))
			m.tool = tool
			local one = drawn[pane]
			if (not one or one.key ~= key) and not late then
				local css, own, most = card.sheet(chat.where, m, status, string.format("litcodex-%d-%d", pane, work.round), work.fresh)
				one = { where = chat.where, key = key, css = css, pictures = own, most = most }
				late = os.clock() - began > DRAW_SECONDS
			end
			if one and one.where == chat.where then -- or its card comes with the next look
				kept[pane] = one
				table.insert(sheets, one.css)
				table.move(one.pictures, 1, #one.pictures, #pictures + 1, pictures)
				if m.tool then
					table.insert(ticks, card.clock(chat.where, m, now, one.most))
				end
			end
		end
	end
	drawn, works = kept, working
	for pane in inputs do
		if not working[pane] then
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

-- An evening takes a while to draw, and Tern gives a plugin little time at once: one each second, until all are there.
local function dusk()
	for name, one in wanted do
		for _, theme in { "dark", "light" } do
			local key = name .. theme
			if evenings[key] ~= font then
				evenings[key] = font
				tern.css("evening-" .. string.lower(key), card.evening(one.look, theme, one.moves, font))
				return
			end
		end
	end
end

local function in_front(session, pane: number): boolean
	local focused = session:focused()
	return focused ~= nil and session:tab_of(focused) == session:tab_of(pane)
end

-- A chat of another program has no file and does not greet as Codex, so it is not on the list.
local function chat_of(session, info: any, mark: any, now: number): any
	local pane = info.pane
	if not reachable(info) then
		return nil
	end
	local ok, raw = pcall(tern.fs.read, string.format("%s/%d.json", dir, pane), MAX_BYTES)
	local m = if ok and raw then facts.chat(raw, now) elseif is_empty(session, pane) then facts.chat(facts.blank(now, version), now) else nil
	return m and roster.chat(info, m, states[pane], mark, function()
		local answer = answers[pane]
		if answer and answer.question == nil and type(answer.text) == "string" then
			answer.question = question(answer.text) or false
		end
		return answer and answer.question or nil
	end, now)
end

-- The Codex chats of this window. A look at a chat ends its mark, and so does new work.
local function all_chats(cx): { any }
	local session, now = cx.session, os.time()
	local fresh = now - list.asked >= LIST_SECONDS
	if fresh then
		list.asked = now
		for _, agent in cx.agents:list() do
			states[agent.pane] = agent.state
			local known = answers[agent.pane]
			if not known or known.text ~= agent.last_message then
				answers[agent.pane] = { text = agent.last_message }
			end
		end
	end
	local all, chats = marks.all(now), {}
	for _, info in session:panes() do
		if info.kind == "agent" then
			local pane = info.pane
			local mark = table.clone(all[tostring(pane)] or {})
			if in_front(session, pane) or (fresh and states[pane] == "working") then
				mark.ended, mark.at = nil, nil
			end
			local chat = chat_of(session, info, mark, now * 1000)
			mark.ask = chat and chat.asked
			marks.put(pane, mark, now)
			if chat then
				chat.here = pane == session:focused()
				table.insert(chats, chat)
			end
		end
	end
	return chats
end

local function show_list(cx)
	local chats = all_chats(cx)
	if #chats == 0 or list.away then
		if list.on then
			tern.ui.unmount("chats")
			list.on, list.text = false, ""
		end
		return
	end
	local model = roster.of(chats, list.folded)
	model.font = grid.listed(room.font(cx.settings)) -- the sidebar knows no font of the terminal
	local text = tern.json.encode(model)
	if text == list.text then
		return
	end
	list.text = text
	if list.on then
		tern.ui.update("chats", model)
		return
	end
	list.on = true
	tern.ui.mount("chats", {
		ui = "chats",
		slot = "sidebar.panel",
		model = model,
		event = function(ev, later)
			if ev.ev == "go" then
				local pane = tonumber(ev.value)
				if pane and later.session:pane(pane) then
					later.layout:focus(pane)
				end
			elseif ev.ev == "fold" then
				list.folded = not list.folded
				tern.kv.set("chats-folded", list.folded)
				pcall(show_list, later)
			end
		end,
		closed = function(reason)
			list.on, list.text = false, ""
			list.away = reason ~= "detached" -- put away by the user, or broken: not again in this window
		end,
	})
end

tern.command({
	id = "next-chat",
	title = "Next Codex chat that needs me",
	run = function(cx)
		local pane = roster.next(all_chats(cx), cx.session:focused() or 0)
		if pane then
			cx.layout:focus(pane)
		else
			cx:toast("info", "No other Codex chat needs you")
		end
	end,
})

-- A turn ended. Its chat has a mark until the user looks at it.
local function finish(session, pane: number, how: string)
	local now = os.time()
	if not in_front(session, pane) then
		local mark = marks.all(now)[tostring(pane)]
		marks.put(pane, { ended = how, at = now, ask = mark and mark.ask }, now)
	end
end
tern.on("agent_state", function(ev, cx)
	states[ev.pane] = ev.new
	list.asked = 0 -- the last answer is another one now
	local now = os.time()
	local mark = marks.all(now)[tostring(ev.pane)]
	if ev.new == "working" then
		marks.put(ev.pane, nil, now)
	elseif ev.old == "working" and ev.new == "idle" and not (mark and mark.ended) then
		finish(cx.session, ev.pane, "done") -- Tern does not tell the end of every turn, but that it failed can come first
	end
end)
tern.on("agent_finished", function(ev, cx)
	list.asked = 0
	if ev.result == "done" or ev.result == "failed" then
		finish(cx.session, ev.pane, ev.result)
	end
end)
tern.on("pane_closed", function(ev)
	states[ev.pane], answers[ev.pane] = nil, nil
	marks.put(ev.pane, nil, os.time())
end)

local function tick(cx)
	pcall(look, cx)
	tern.timer(20, function()
		pcall(dusk)
	end)
	tern.timer(40, function(later)
		pcall(tell, later)
	end)
	tern.timer(60, function(later)
		pcall(show_list, later)
	end)
	tern.timer(1000, tick)
end
tern.timer(0, tick)
for _, name in { "focus", "split_resized", "zoom_changed" } do
	tern.on(name, function(_, cx)
		pcall(look, cx)
	end)
end
