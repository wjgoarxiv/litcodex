-- How the last turn of a chat ended while its tab was not in front, and since when a chat waits for the user. Tern keeps this
-- on disk for the plugin, so it outlives a reload, and all windows share it: every change reads it first.
local tern = require("tern")

local KEY = "chats-marks"
local KEPT_SECONDS = 24 * 60 * 60

-- `ended` is "done" or "failed" and `at` when that was; `ask` is since when the chat waits. Times are in seconds.
export type Mark = { ended: string?, at: number?, ask: number? }

local marks = {}
local unsaved: { [string]: Mark }? = nil -- what Tern could not write

--- All marks by the number of their pane, as text. One older than a day is gone.
function marks.all(now: number): { [string]: Mark }
	local good, saved = pcall(tern.kv.get, KEY)
	local found = {}
	for pane, mark in unsaved or (if good and type(saved) == "table" then saved else {}) do
		if type(mark) == "table" and now - math.max(tonumber(mark.at) or 0, tonumber(mark.ask) or 0) < KEPT_SECONDS then
			found[tostring(pane)] = mark
		end
	end
	return found
end

--- Gives a pane this mark, or none. The same mark again is not written.
function marks.put(pane: number, mark: Mark?, now: number)
	local all, key = marks.all(now), tostring(pane)
	local before: Mark, after: Mark = all[key] or {}, mark or {}
	if before.ended == after.ended and before.at == after.at and before.ask == after.ask then
		return
	end
	all[key] = if after.ended or after.ask then after else nil
	unsaved = if pcall(tern.kv.set, KEY, if next(all) then all else nil) then nil else all
end

return marks
