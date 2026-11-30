local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")

-- User data lives outside the .star so rebuilding / reinstalling the plugin never touches it.
local function data_dir()
    local appdata = utils.getenv("APPDATA")
    if appdata and appdata ~= "" then
        return fs.join(appdata, "SteamSorter")
    end
    return fs.join(millennium.get_install_path(), "plugin-data", "steam_sorter")
end

local DATA_DIR  = data_dir()
local DATA_FILE = fs.join(DATA_DIR, "data.json")
local BAK_FILE  = fs.join(DATA_DIR, "data.json.bak")
local TMP_FILE  = fs.join(DATA_DIR, "data.json.tmp")

---@ffi
--- Raw JSON of the saved properties/values, or an empty string on first run.
---@return string
function load_data()
    if not fs.exists(DATA_FILE) then
        return ""
    end
    local content = utils.read_file(DATA_FILE)
    if content == nil then
        -- Throw instead of returning "": the frontend must not mistake this for a first run.
        error("Failed to read " .. DATA_FILE)
    end
    return content
end

---@ffi
--- Persist the JSON produced by the frontend store. Keeps the previous file as .bak.
---@param content string
---@return boolean
function save_data(content)
    if not fs.exists(DATA_DIR) then
        fs.create_directories(DATA_DIR)
    end
    if not utils.write_file(TMP_FILE, content) then
        logger:error("Failed to write " .. TMP_FILE)
        return false
    end
    if fs.exists(DATA_FILE) then
        -- fs.copy does not overwrite, so the old backup has to go first.
        fs.remove(BAK_FILE)
        fs.copy(DATA_FILE, BAK_FILE)
    end
    if not fs.rename(TMP_FILE, DATA_FILE) then
        -- Renaming over an existing file can fail on Windows; fall back to a plain overwrite.
        if not utils.write_file(DATA_FILE, content) then
            logger:error("Failed to write " .. DATA_FILE)
            return false
        end
        fs.remove(TMP_FILE)
    end
    return true
end

---@ffi
---@return string
function get_data_path()
    return DATA_FILE
end

---@ffi
--- Open the data folder in Explorer.
---@return boolean
function open_data_folder()
    if not fs.exists(DATA_DIR) then
        fs.create_directories(DATA_DIR)
    end
    utils.exec('explorer "' .. DATA_DIR .. '"')
    return true
end

---@ffi
--- Append a diagnostic line to debug.log next to the data file (Steam has no visible console).
---@param line string
---@return boolean
function debug_log(line)
    if not fs.exists(DATA_DIR) then
        fs.create_directories(DATA_DIR)
    end
    return utils.append_file(fs.join(DATA_DIR, "debug.log"), os.date("%Y-%m-%d %H:%M:%S ") .. line .. "\n")
end

logger:info("Data file: " .. DATA_FILE)
