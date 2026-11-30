local logger     = require("logger")
local millennium = require("millennium")
local json       = require("json")

require("storage")

-- Source patches for Steam's sp.js live in patches.json so tools/check-patches.mjs can
-- dry-run exactly the same definitions against the installed Steam build.
local function load_patches()
    local raw = millennium.assets.read("backend/patches.json")
    if raw == nil then
        logger:error("backend/patches.json is missing from the plugin bundle")
        return {}
    end
    local ok, parsed = pcall(json.decode, raw)
    if not ok or type(parsed) ~= "table" or type(parsed.patches) ~= "table" then
        logger:error("backend/patches.json is not valid: " .. tostring(parsed))
        return {}
    end
    local patches = {}
    for _, p in ipairs(parsed.patches) do
        patches[#patches + 1] = { file = p.file, find = p.find, transforms = p.transforms }
    end
    logger:info("Registered " .. #patches .. " Steam UI patches")
    return patches
end

local function on_load()
    logger:info("Steam Sorter loaded, Millennium " .. millennium.version())
    millennium.ready()
end

local function on_unload()
    logger:info("Steam Sorter unloaded")
end

return {
    on_load = on_load,
    on_unload = on_unload,
    patches = load_patches(),
}
