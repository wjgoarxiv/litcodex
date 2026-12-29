-- Draws the LIT card from the model of window.luau. The view sends only what changed, so a tick of the clock is one text.
-- A fact the model does not have is not drawn.
local kit = tern.kit
local view = kit.view()

local EMPTY_PATH = { { name = "○ PLAN" }, { name = "○ WORK" }, { name = "○ REVIEW" } }
local HELPER_SIGNS = { running = "●", waiting = "○", back = "✓", failed = "✗", blocked = "!" }
local STATE_SIGNS = { idle = " ○", done = " ✓", rewind = "" }
local MOONS = { "◔", "◑", "◕", "●" }
-- Half a sun in three stripes, some stars and the sea at its foot; card.css has the colours.
local EVENING = [[<svg viewBox="0 0 170 60" width="170" height="60">
<path class="sun1" d="M39 23A62 52 0 0 1 131 23Z"/>
<path class="sun2" d="M36 26H134A62 52 0 0 1 143.6 41H26.4A62 52 0 0 1 36 26Z"/>
<path class="sun3" d="M25.3 44H144.7A62 52 0 0 1 147 58H23A62 52 0 0 1 25.3 44Z"/>
<path class="star before" d="M12 8V16M8 12H16"/><path class="star far before" d="M22 28H23.5M4 33H5.5M28 6H29.5"/>
<path class="star" d="M156 6V14M152.5 8L159.5 12M159.5 8L152.5 12M150 27V31M148 29H152"/>
<path class="star far" d="M166 20H167.5M160 36H161.5"/>
<path class="sea" d="M0 51H5M8 51Q10 48 12 51T16 51M150 51Q152 48 154 51T158 51M161 51H165M168 51H169"/>
</svg>]]
-- The same sea out to the words on its left, seven stretches of 96 px.
local WAVES = '<svg viewBox="0 0 672 20" width="672" height="20">'
for k = 0, 6 do
	WAVES ..= string.format(
		'<path class="sea" transform="translate(%d 0)" d="M0 11H5M14 11q3.5 -4 7 0t7 0t7 0M43 11H57M66 11q2.5 -3 5 0t5 0M85 11H88"/>',
		k * 96
	)
end
WAVES ..= "</svg>"

local function span(parent, key, class, text)
	return kit.el(parent, key, "span", { class = class, text = text })
end

local function mark(parent, key, class, state)
	return kit.el(parent, key, "i", { class = class, ["data-state"] = state })
end

-- A bundle may set no style, so a drawing covers the part that is still empty.
local function bar(parent, key, class, share)
	local full = math.clamp(math.round(share), 0, 100)
	local cover = string.format('<path class="empty" d="M%d 0H101V10H%dZ"/>', full, full)
	kit.el(parent, key, "span", { class = "bar " .. class, svg = '<svg viewBox="0 0 100 10" preserveAspectRatio="none">' .. cover .. "</svg>" })
end

-- What stands between backticks is a command and drawn bright.
local function sentence(parent, key, class, text)
	local line = kit.el(parent, key, "span", { class = "words " .. class })
	local k = 0
	for plain, command in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		k += 1
		if plain ~= "" then
			span(line, "plain" .. k, "", plain)
		end
		if command ~= "" then
			span(line, "command" .. k, "command", command)
		end
	end
end

local function heat(percent)
	return if percent >= 90 then "bad" elseif percent >= 70 then "warn" else ""
end

local function head(parent, m)
	local row = kit.el(parent, "head", "div", { class = "edge head" })
	kit.el(row, "pill", "button", {
		class = "pill",
		text = "🔥 LIT",
		title = if m.folded then "Unfold" else "Fold",
		["aria-expanded"] = if m.folded then "false" else "true",
		on = {
			click = function(ui)
				ui.send("card", "fold", "")
			end,
		},
	})
	span(row, "dot", "dim dot", "·")
	span(row, "title", "title", m.title)
	-- Seen only while the card has one row.
	if m.waiting then
		sentence(row, "brief", "brief wait", m.waiting)
	elseif m.total then
		span(row, "brief", "brief count", string.format("%d/%d", m.done, m.total))
	end
	local line = kit.el(row, "line", "i", { class = "line" })
	for k, lane in m.lanes or {} do
		mark(line, k, "lane c" .. k, lane)
	end
	kit.el(line, "comet", "i", { class = "comet" })
	span(row, "state", "state", m.state .. (STATE_SIGNS[m.look] or " ●"))
end

local function path(parent, stages)
	local row = kit.el(parent, "path", "div", { class = "row path" })
	for k, stage in stages do
		if k > 1 then
			mark(row, "rail" .. k, "rail k" .. k - 1, stages[k - 1].state)
		end
		kit.el(row, "stage" .. k, "span", {
			class = "stage k" .. k,
			["data-state"] = stage.state or "rest",
			text = if stage.state == "done" then stage.name .. " ✓" else stage.name,
		})
	end
end

local function step(parent, m)
	local row = kit.el(parent, "step", "div", { class = "row step" })
	if m.total or m.waiting or m.next or (m.note and m.skills) then
		span(row, "lead", "dim lead", "└")
	end
	if m.total then
		span(row, "task", "dim unit", "task")
		span(row, "count", "count", string.format("%d/%d", m.done, m.total))
		bar(row, "bar", "task", 100 * m.done / m.total)
	end
	if m.waiting then
		sentence(row, "waiting", "", m.waiting)
	elseif m.next then
		span(row, "next", "dim", "next ▸")
		span(row, "what", "words", m.next)
	elseif m.note and m.skills then
		sentence(row, "note", "dim", m.note)
	end
	kit.el(row, "gap", "i", { class = "gap" })
	if m.tool then
		kit.el(row, "spin", "i", { class = "spin" })
		span(row, "tool", "tool", m.tool.name)
		span(row, "time", "dim", "· " .. m.tool.time)
	end
end

local function helper(parent, k, one, last, more)
	local row = kit.el(parent, "helper" .. k, "div", { class = "row helper", ["data-state"] = one.state })
	span(row, "tree", "dim", if last then "└─" else "├─")
	span(row, "sign", "sign", HELPER_SIGNS[one.state] or "●")
	span(row, "name", "name", one.name)
	if one.total then
		bar(row, "bar", "small", 100 * one.done / one.total)
		span(row, "count", "count", string.format("%d/%d", one.done, one.total))
	else
		mark(row, "rail", "rail", nil)
	end
	span(row, "state", "sign", one.state)
	if last and more > 0 then
		span(row, "more", "dim more", string.format("+%d more", more))
	end
end

local function skills(row, m)
	if m.skills then
		span(row, "name", "dim", "skills")
		for k, skill in m.skills do
			span(row, k, if skill.now then "chip now" else "chip", skill.id)
		end
	elseif m.note then
		sentence(row, "note", "dim", m.note)
	end
end

local function foot(parent, m)
	local row = kit.el(parent, "foot", "div", { class = "edge foot" })
	-- The facts wrap, and the second line is cut away: one without room is gone whole.
	local facts = kit.el(row, "facts", "span", { class = "facts" })
	for k, one in m.foot do
		local fact = kit.el(facts, k, "span", { class = "fact " .. one.kind })
		if k > 1 then
			span(fact, "dot", "dim", "·")
		end
		if one.percent then
			local warm = heat(one.percent)
			if one.kind == "limit" then
				span(fact, "moon", "moon " .. warm, MOONS[math.clamp(math.ceil(one.percent / 25), 1, 4)])
			end
			span(fact, "name", "dim", one.name or "ctx")
			span(fact, "value", "value " .. warm, string.format("%d%%", one.percent))
			if one.kind == "ctx" then
				bar(fact, "bar", warm, one.percent)
			end
			if one.size then
				span(fact, "size", "dim", one.size)
			end
		else
			if one.kind == "git" then
				span(fact, "name", "dim", "git")
			end
			span(fact, "value", "value", one.text)
		end
	end
	kit.el(row, "line", "i", { class = "line" })
end

local function render(ui, m)
	view.render(ui, "", nil, function(root)
		local card = kit.el(root, "card", "div", { class = if m.folded then "card folded" else "card", ["data-look"] = m.look })
		kit.el(card, "sky", "i", { class = "sky" })
		kit.el(card, "left", "i", { class = "side left" })
		kit.el(card, "right", "i", { class = "side right" })
		head(card, m)
		local body = kit.el(card, "body", "div", { class = "body" })
		kit.el(body, "evening", "div", { class = "evening", svg = EVENING, ["aria-hidden"] = "true" })
		path(body, m.stages or EMPTY_PATH)
		-- Without a task to tell of, the skills or the note take its row and leave the last one to the sea.
		local quiet = not (m.total or m.waiting or m.next or m.tool or (m.note and m.skills))
		if quiet then
			skills(kit.el(body, "quiet", "div", { class = "row" }), m)
		else
			step(body, m)
		end
		for k, one in m.helpers do
			helper(body, k, one, k == #m.helpers, m.more)
		end
		local shore = kit.el(body, "shore", "div", { class = "row" })
		if not quiet then
			skills(shore, m)
		end
		kit.el(shore, "waves", "span", { class = "waves", svg = WAVES, ["aria-hidden"] = "true" })
		foot(card, m)
	end)
end

-- An error in here would put Tern's own error text and two buttons in the bar.
local function draw(ui, m)
	pcall(render, ui, m)
end

return {
	mount = draw,
	update = draw,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
