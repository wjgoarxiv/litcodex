-- The last question near the end of a chat's answer, on one line, without Markdown marks and short enough for the sidebar.

local MOST_BYTES = 20000 -- of the answer, from its end
local LAST_LINES = 12
local MOST = 80 -- letters

local SIGNS = { ["？"] = "? ", ["！"] = "! ", ["。"] = ". ", ["“"] = '"', ["”"] = '"', ["‘"] = "'", ["’"] = "'" }
-- What can stand before the words of a line: a quote, a list, a number, a box to tick.
local BEFORE = { "^%s*>%s*", "^%s*[%-%*%+]%s+", "^%s*%d+[%.%)]%s+", "^%s*%[[ xX]%]%s+" }

-- A line without its marks. The code in it is kept aside, because a `?` in there asks nothing.
local function plain(line: string): (string, { string })
	local code = {}
	line = string.gsub(line, "%c", " ")
	line = string.gsub(line, "[\xE2\xE3\xEF][\x80-\xBF][\x80-\xBF]", SIGNS)
	line = string.gsub(line, "(`+)(.-)%1", function(_, words)
		table.insert(code, words)
		return "\1" .. #code .. "\2"
	end)
	for _ = 1, 2 do
		for _, mark in BEFORE do
			line = string.gsub(line, mark, "")
		end
	end
	line = string.gsub(line, "!?%[([^%[%]]*)%]%([^%)]*%)", "%1")
	line = string.gsub(line, "%*%*", "")
	line = string.gsub(line, "~~", "")
	line = string.gsub(line, "%*(%S[^%*]-)%*", "%1")
	line = string.gsub(line, "%f[%w_]__([^_].-)__%f[^%w_]", "%1")
	line = string.gsub(line, "%f[%w_]_([^%s_][^_]*)_%f[^%w_]", "%1")
	line = string.gsub(line, "%s+", " ")
	return line, code
end

-- The last sentence of a line that ends in a question mark. The one in an address (`/?a=1`) ends nothing.
local function asked(line: string): string?
	local found, from, at = nil, 1, 1
	line ..= " "
	while true do
		local first, last, sign = string.find(line, "([%.%?!]+)[\"'%)%]]*%s+", at)
		if not first then
			return found
		end
		at = last + 1
		if string.find(sign, "?", 1, true) then
			found, from = string.sub(line, from, last), at
		elseif not (string.find(line, "^%l", at) or string.find(string.sub(line, from, first - 1), "%f[%a]%a$")) then
			from = at -- not after `e.g.`, which ends no sentence
		end
	end
end

-- Signs that belong to the letter before them.
local function joins(code: number): boolean
	return code == 0x200D or code == 0xFE0F or code >= 0x300 and code <= 0x36F or code >= 0x1160 and code <= 0x11FF or code >= 0x1F3FB and code <= 0x1F3FF
end

local function short(text: string): string?
	local count = utf8.len(text)
	if not count then
		return nil
	elseif count <= MOST then
		return text
	end
	local kept = MOST - 1
	while kept > 1 and (joins(utf8.codepoint(text, utf8.offset(text, kept + 1))) or utf8.codepoint(text, utf8.offset(text, kept)) == 0x200D) do
		kept -= 1
	end
	return string.sub(text, 1, (utf8.offset(text, kept + 1) :: number) - 1) .. "…"
end

--- The question to show of an answer; nil when none is found.
return function(answer: string): string?
	-- The cut may fall inside a letter.
	local text = string.gsub(string.sub(answer, -MOST_BYTES), "^[\x80-\xBF]+", "")
	local lines, fenced = {}, false
	for line in string.gmatch(text, "[^\n]+") do
		if string.match(line, "^%s*```") or string.match(line, "^%s*~~~") then
			fenced = not fenced
		elseif not fenced and string.match(line, "%S") then
			table.insert(lines, line)
		end
	end
	for k = #lines, math.max(1, #lines - LAST_LINES + 1), -1 do
		if not string.match(lines[k], "^%s*#+%s") then -- a heading asks nothing
			local line, code = plain(lines[k])
			local found = asked(line)
			if found and string.find(found, "[%w\1\x80-\xFF]") then
				found = string.gsub(found, "\1(%d+)\2", function(number)
					return code[tonumber(number)]
				end)
				return short((string.match(found, "^%s*(.-)%s*$")))
			end
		end
	end
	return nil
end
