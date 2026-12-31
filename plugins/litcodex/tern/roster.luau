-- Every Codex chat of this window with the helpers it sent out, as chats.luau lists them in the sidebar. The facts come from
-- the chats' own files. What Tern itself knows of a chat (it asks, it works, it rests) goes before them, because no
-- hook of ours hears of an interrupted turn or of a question for permission.

local MOST = 6 -- helpers shown under one chat; the others become "+N more"
local RANK = { ask = 1, failed = 2, done = 3, work = 4, rest = 5 }

local roster = {}

local function since(at: number, now: number): string
	local minutes = math.max(0, now - at) // 60000
	return if minutes >= 60 then string.format("%dh%02dm", minutes // 60, minutes % 60) elseif minutes > 0 then minutes .. "m" else "<1m"
end

-- The title Tern gives a chat, or its folder while that is only the command that began it.
local function name(info: any): string
	local title = info.title
	local command = title == "" or title == (info.running and info.running.line) or string.match(string.lower(title), "^codex$") or string.match(title, "^codex %-")
	if not command then
		return title
	end
	return string.match(info.cwd or "", "([^/\\]+)[/\\]*$") or "Codex"
end

local function helper(one: any, now: number): any
	local who = {}
	for _, word in { if one.task then one.name else false, one.kind or false, if one.runs and one.tool then one.tool else false } :: { any } do
		if word then
			table.insert(who, word)
		end
	end
	return { id = one.id, runs = one.runs, what = one.task or one.name, who = table.concat(who, " · "), time = if one.runs then since(one.at, now) else nil }
end

--- One chat of the list, from Tern's words for it, `m` as facts.chat reads it, its `mark` (marks.luau) and the `question` its
--- last answer ends with. `asked` tells since when it waits for the user.
function roster.chat(info: any, m: any, state: string?, mark: any, question: () -> string?, now: number): any
	local helpers, at_work = {}, 0
	for _, runs in { true, false } do
		for _, one in m.crew do
			if one.runs == runs then
				at_work += if runs then 1 else 0
				table.insert(helpers, helper(one, now))
			end
		end
	end
	local busy = if state then state == "working" else m.works
	local waiting = m.asks or m.waiting
	local mood = if state == "waiting_input" or (waiting and not busy) then "ask" elseif busy or at_work > 0 then "work" else mark.ended or "rest"
	local line, asked, time = nil, nil, nil
	if mood == "ask" then
		-- What the user must type goes before a question. In the middle of a turn the last answer is an old one.
		local typed = m.parked or if m.look == "paused" then m.waiting else nil
		line = string.gsub(typed or (if m.over then question() else nil) or waiting or "it asks you something", "`", "")
		asked = mark.ask or (if m.over then math.min(m.at, now) else now) // 1000
		time = since(asked * 1000, now)
	elseif mood == "failed" then
		line = "its last turn failed"
	elseif mood == "work" and not busy then
		line = "helpers still work"
	elseif m.title ~= "ready" then
		line = (if busy then string.lower(m.state) .. " · " else "") .. m.title
	elseif mood == "done" then
		line = "finished"
	end
	if mood == "done" or mood == "failed" then
		time = since((mark.at or now // 1000) * 1000, now)
	end
	return {
		pane = info.pane,
		name = name(info),
		mood = mood,
		line = line,
		asked = asked,
		time = time,
		full = m.full,
		usual = if busy and mood == "work" then m.whose else nil,
		count = if m.total then string.format("%d/%d", m.done, m.total) else nil,
		blocked = if m.blocked then "· " .. m.blocked .. " blocked" else nil,
		helpers = table.move(helpers, 1, math.min(#helpers, MOST), 1, {}),
		more = math.max(0, #helpers - MOST),
		at_work = at_work + (if mood == "work" and busy then 1 else 0),
	}
end

--- The next pane after `front`, round and round, whose chat asks, failed or finished; nil when no other one does.
function roster.next(chats: { any }, front: number): number?
	local first, after = nil, nil
	for _, chat in chats do
		if chat.pane ~= front and RANK[chat.mood] < RANK.work then
			first = math.min(first or chat.pane, chat.pane)
			if chat.pane > front then
				after = math.min(after or chat.pane, chat.pane)
			end
		end
	end
	return after or first
end

--- The whole list: who waits for the user comes first, the others keep the order of their panes.
function roster.of(chats: { any }, folded: boolean): any
	table.sort(chats, function(a, b)
		if RANK[a.mood] ~= RANK[b.mood] then
			return RANK[a.mood] < RANK[b.mood]
		end
		return a.pane < b.pane
	end)
	local asks, at_work = 0, 0
	for _, chat in chats do
		asks += if chat.mood == "ask" then 1 else 0
		at_work += chat.at_work
	end
	return {
		chats = chats,
		folded = folded,
		asks = asks,
		sum = if asks > 0 then asks .. " for you" elseif at_work > 0 then at_work .. " at work" else "none at work",
		tip = if asks + at_work == 0 then "No Codex chat or helper works. Codex does not tell what a command does in the background." else nil,
	}
end

return roster
