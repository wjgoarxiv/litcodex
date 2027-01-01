-- The list in Tern's sidebar: each Codex chat and the helpers under it. roster.luau says what stands in it.

local SIGN = { ask = "?", failed = "!", done = "✓", work = "", rest = "" }
local WORDS = { ask = "waits for you", failed = "failed", done = "finished", work = "works", rest = "rests" }

local RETRY_MS = 60 * 1000 -- a list that could not be drawn is tried once more after this
local FORGET_MS = 10 * RETRY_MS -- and a failure after this is a new one

local kit = tern.kit
local view: any, box_of_view, tries = nil, "", 0
-- A view that failed draws nothing any more, so the next try gets a new one in a box of its own.
local function new_view(ui: any)
	tries += 1
	view, box_of_view = kit.view(), "try" .. tries
	ui.el(box_of_view, "", "div")
end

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
		title = chat.name .. " · " .. WORDS[chat.mood] .. (if not chat.time then "" elseif chat.mood == "ask" then " for " .. chat.time else " " .. chat.time .. " ago"),
		on = { click = function(ui)
			ui.send("list", "go", tostring(chat.pane))
		end },
	})
	kit.el(row, "sign", "span", { class = "sign", text = SIGN[chat.mood] })
	span(row, "name", "name", chat.name)
	if chat.full then
		local full = kit.el(row, "full", "span", { class = "full", title = "The context is " .. chat.full .. "% full" })
		kit.el(full, "warn", "span", { class = "warn", icon = "warn" })
		kit.el(full, "percent", "span", { text = chat.full .. "%" })
	end
	if chat.blocked then
		local held = kit.el(row, "held", "span", { class = "held", ["--litcodex-cells"] = tostring(#chat.count) })
		span(held, "count", "count", chat.count)
		span(held, "rows", "rows", chat.blocked)
	else
		span(row, "count", "count", chat.count)
	end
	if chat.line or chat.usual then
		local line = kit.el(box, "line", "div", { class = "line" })
		kit.el(line, "says", "span", { class = "says", text = chat.line or "", title = if chat.mood == "ask" then chat.line else nil })
		span(line, "usual", "usual", chat.usual)
		span(line, "ago", "ago", chat.time)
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
	view.render(ui, box_of_view, nil, function(root)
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

-- When an update fails, Tern drops the list and does not tell the window. So the first failure stays here and leaves the place
-- empty until the next try. A failure soon after that goes to Tern.
local newest: any, failed, rests = nil, false, false
local function show(ui: any, model: any)
	newest = model
	if rests then
		return
	elseif failed then
		draw(ui, model)
		return
	end
	if pcall(draw, ui, model) then
		return
	end
	failed, rests = true, true
	ui.remove(box_of_view)
	new_view(ui)
	ui.after(RETRY_MS, function(later)
		rests = false
		show(later, newest)
	end)
	ui.after(FORGET_MS, function()
		failed = false
	end)
end

return {
	mount = function(ui, model)
		failed, rests = false, false
		new_view(ui)
		show(ui, model)
	end,
	update = show,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
