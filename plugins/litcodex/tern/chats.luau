-- The list in Tern's sidebar: each Codex chat and the helpers under it. roster.luau says what stands in it.

local SIGN = { ask = "?", failed = "!", done = "✓", work = "", rest = "" }
local WORDS = { ask = "waits for you", failed = "failed", done = "finished", work = "works", rest = "rests" }

local kit = tern.kit
local view = kit.view()

local function span(parent: any, key: string, class: string, text: string?)
	if text and text ~= "" then
		kit.el(parent, key, "span", { class = class, text = text })
	end
end

local function draw_helper(parent: any, one: any)
	local row = kit.el(parent, "h" .. one.id, "div", { class = if one.runs then "helper runs" else "helper back", title = one.what .. (if one.who ~= "" then " · " .. one.who else "") })
	kit.el(row, "dot", "span", { class = "dot", text = if one.runs then "" else "✓" })
	span(row, "what", "what", one.what)
	span(row, "time", "time", one.time)
	if one.runs then
		span(row, "who", "who", one.who)
	end
end

local function draw_chat(parent: any, chat: any)
	local box = kit.el(parent, "c" .. chat.pane, "div", { class = "chat " .. chat.mood .. (if chat.here then " here" else "") })
	local row = kit.el(box, "go", "button", {
		class = "row",
		title = chat.name .. " · " .. WORDS[chat.mood],
		on = { click = function(ui)
			ui.send("list", "go", tostring(chat.pane))
		end },
	})
	kit.el(row, "sign", "span", { class = "sign", text = SIGN[chat.mood] })
	span(row, "name", "name", chat.name)
	span(row, "count", "count", chat.count)
	if chat.line or chat.usual then
		local line = kit.el(box, "line", "div", { class = "line" })
		kit.el(line, "says", "span", { class = "says", text = chat.line or "" })
		span(line, "usual", "usual", chat.usual)
	end
	if #chat.helpers > 0 then
		local crew = kit.el(box, "crew", "div", { class = "crew" })
		for _, one in chat.helpers do
			draw_helper(crew, one)
		end
		if chat.more > 0 then
			kit.el(crew, "more", "div", { class = "more", text = "+" .. chat.more .. " more" })
		end
	end
end

local function draw(ui: any, model: any)
	view.render(ui, "", nil, function(root)
		local head = kit.el(root, "head", "button", {
			class = "head",
			["--litcodex-font"] = model.font,
			["aria-expanded"] = if model.folded then "false" else "true",
			on = { click = function(sender)
				sender.send("head", "fold", "")
			end },
		})
		span(head, "lit", "lit", "LIT")
		span(head, "of", "of", "codex")
		kit.el(head, "sum", "span", { class = if model.asks > 0 then "sum ask" else "sum", text = model.sum, title = model.tip })
		kit.el(head, "fold", "span", { class = if model.folded then "fold" else "fold open", icon = "chev-r" })
		if not model.folded then
			local list = kit.el(root, "list", "div", { class = "list", ["--litcodex-font"] = model.font })
			for _, chat in model.chats do
				draw_chat(list, chat)
			end
		end
	end)
end

return {
	mount = draw,
	update = draw,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
