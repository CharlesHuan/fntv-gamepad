local mp = require 'mp'
local utils = require 'mp.utils'

local overlay = mp.create_osd_overlay('ass-events')
local layer = 'video'
local tab_index = 1
local saved_tabs = {}
local preview = nil
local seek_direction = nil
local seek_started = nil
local seek_timer = nil
local menu = nil
local menu_index = 1
local exit_pressed = nil
local exit_timer = nil
local media_by_guid = {}
local episode_first = 1
local bitmap_overlays = {}
local published_window = nil

local function display_string(value)
    return type(value) == 'string' and value:gsub('[\r\n]+', ' '):gsub('^%s+', ''):gsub('%s+$', '') or ''
end

local function playlist_guid(item)
    local filename = item and item.filename
    if type(filename) ~= 'string' then return nil end
    return filename:gsub('\\', '/'):match('^[^?#]*'):match('/([^/]+)$')
end

local function media_for(item)
    local guid = playlist_guid(item)
    return guid and media_by_guid[guid] or nil
end

local function media_number(value)
    return type(value) == 'number' and value >= 0 and value < math.huge and value == math.floor(value)
end

local function episodic_media(media)
    return display_string(media.seriesTitle) ~= '' or media_number(media.episodeNumber) and media.episodeNumber > 0
end

local function media_heading(item, playlist_position, playlist_count)
    local media = media_for(item)
    if not media then
        return mp.get_property('media-title', '飞牛影视'), playlist_count > 0
            and string.format('播放列表 %d / %d', playlist_position + 1, playlist_count) or '', '选集'
    end
    local series, parent, title = display_string(media.seriesTitle), display_string(media.parentTitle), display_string(media.title)
    local details = {}
    if episodic_media(media) then
        if media_number(media.seasonNumber) then details[#details + 1] = '第 ' .. media.seasonNumber .. ' 季' end
        if media_number(media.episodeNumber) then details[#details + 1] = '第 ' .. media.episodeNumber .. ' 集' end
    end
    local group = series
    if parent ~= '' and parent ~= series then group = group ~= '' and group .. ' · ' .. parent or parent end
    return series ~= '' and series or title ~= '' and title or mp.get_property('media-title', '飞牛影视'),
        table.concat(details, '  '), group ~= '' and group or '选集'
end

local function thumbnail_source(media)
    local image = media and media.thumbnail
    if type(image) ~= 'table' or type(image.file) ~= 'string' or image.file == ''
        or not media_number(image.width) or image.width < 1 or not media_number(image.height) or image.height < 1
        or not media_number(image.stride) or image.stride < image.width * 4 then return nil end
    local info = utils.file_info(image.file)
    return info and info.is_file and info.size >= image.stride * image.height and image or nil
end

local function update_bitmaps(images, scale)
    local wanted = {}
    if scale > 0 then
        for slot, image in ipairs(images) do
            local id = 47 + slot
            wanted[id] = true
            local x, y = math.floor(image.x * scale + 0.5), math.floor(image.y * scale + 0.5)
            local width, height = math.max(1, math.floor(image.width * scale + 0.5)), math.max(1, math.floor(image.height * scale + 0.5))
            local source = image.source
            local crop = math.max(1, math.min(source.width, math.floor(source.width * image.width / 184 + 0.5)))
            local key = table.concat({ source.file, source.width, source.height, source.stride, crop, x, y, width, height }, '|')
            if bitmap_overlays[id] ~= key then
                local _, error = mp.command_native({ name = 'overlay-add', id = id, x = x, y = y,
                    file = source.file, offset = 0, fmt = 'bgra', w = crop, h = source.height, stride = source.stride,
                    dw = width, dh = height })
                if error then
                    mp.commandv('overlay-remove', id)
                    bitmap_overlays[id] = nil
                else bitmap_overlays[id] = key end
            end
        end
    end
    for id in pairs(bitmap_overlays) do
        if not wanted[id] then mp.commandv('overlay-remove', id); bitmap_overlays[id] = nil end
    end
end

local function publish_frame(state, frame)
    state.presentation = { title = frame.title, subtitle = frame.subtitle, group = frame.group,
        episodeTitles = frame.titles, thumbnailGuids = frame.thumbnails, bitmapCount = 0 }
    for _ in pairs(bitmap_overlays) do state.presentation.bitmapCount = state.presentation.bitmapCount + 1 end
    mp.set_property_native('user-data/fntv-gamepad', state)
    local key = table.concat({ tostring(frame.visible), frame.selectedGuid or '', table.concat(frame.guids, ',') }, '|')
    if published_window ~= key then
        published_window = key
        mp.set_property_native('user-data/fntv-gamepad-window', {
            itemGuids = frame.guids, selectedGuid = frame.selectedGuid or '', visible = frame.visible,
        })
    end
end

local function text(value)
    return tostring(value or ''):gsub('[{}\\\r\n]', ' ')
end

local function clock(seconds)
    seconds = math.max(0, math.floor(tonumber(seconds) or 0))
    return string.format('%02d:%02d:%02d', math.floor(seconds / 3600), math.floor(seconds / 60) % 60, seconds % 60)
end

local function duration()
    return mp.get_property_number('duration', 0)
end

local function position()
    return mp.get_property_number('time-pos', 0)
end

local function tabs()
    local result = {}
    if #mp.get_property_native('playlist', {}) > 1 then
        result[#result + 1] = { key = 'episodes', label = '选集' }
    end
    result[#result + 1] = { key = 'sub', label = '字幕' }
    result[#result + 1] = { key = 'audio', label = '音轨' }
    result[#result + 1] = { key = 'speed', label = '倍速' }
    result[#result + 1] = { key = 'settings', label = '设置' }
    return result
end

local function current_tab()
    local available = tabs()
    tab_index = math.min(tab_index, #available)
    return available[tab_index]
end

local assdraw = require 'mp.assdraw'
local WEB_WHITE = 'FFFFFF'

local function render_rect(ass, x, y, width, height, radius, color, opacity, border_color, border_opacity)
    ass:new_event()
    local tags = string.format('\\rDefault\\an7\\pos(0,0)\\bord%d\\shad0\\blur0\\1c&H%s&\\1a&H%02X&',
        border_color and 1 or 0, color, math.floor((1 - opacity) * 255 + 0.5))
    if border_color then
        tags = tags .. string.format('\\3c&H%s&\\3a&H%02X&', border_color,
            math.floor((1 - (border_opacity or opacity)) * 255 + 0.5))
    end
    ass:append('{' .. tags .. '}')
    ass:draw_start()
    if radius > 0 then ass:round_rect_cw(x, y, x + width, y + height, radius)
    else ass:rect_cw(x, y, x + width, y + height) end
    ass:draw_stop()
end

local function render_text(ass, value, x, y, options)
    options = options or {}
    local size = options.size or 14
    local font_size = size * 1.35
    local align = options.align or 4
    local tags = string.format('\\rDefault\\fnMicrosoft YaHei\\q2\\an%d\\pos(%.2f,%.2f)\\fs%.2f\\b%d\\bord0\\shad0\\1c&H%s&\\1a&H%02X&',
        align, x, y, font_size, options.bold and 1 or 0, options.color or WEB_WHITE,
        math.floor((1 - (options.opacity or 1)) * 255 + 0.5))
    if options.width then
        local left = x
        if align == 5 then left = x - options.width / 2
        elseif align == 6 then left = x - options.width end
        tags = tags .. string.format('\\clip(%.2f,%.2f,%.2f,%.2f)', left - 1, y - font_size * 1.2,
            left + options.width + 2, y + font_size * 1.2)
    end
    ass:new_event()
    ass:append('{' .. tags .. '}' .. text(value))
end

local icon_paths = {
    play = 'm 6 3 l 21 12 6 21',
    pause = 'm 5 3 l 10 3 10 21 5 21 m 14 3 l 19 3 19 21 14 21',
    previous = 'm 9 4 b 4 4 1 8 2 13 b 3 18 8 21 13 19 b 17 18 20 14 19 10 l 17 10 b 18 13 16 16 12 17 b 8 19 4 16 4 12 b 3 9 6 6 9 6 l 9 4 m 9 1 l 3 5 9 9',
    next = 'm 15 4 b 20 4 23 8 22 13 b 21 18 16 21 11 19 b 7 18 4 14 5 10 l 7 10 b 6 13 8 16 12 17 b 16 19 20 16 20 12 b 21 9 18 6 15 6 l 15 4 m 15 1 l 21 5 15 9',
    episodes = 'm 3 4 l 7 4 7 8 3 8 m 10 5 l 22 5 22 7 10 7 m 3 10 l 7 10 7 14 3 14 m 10 11 l 22 11 22 13 10 13 m 3 16 l 7 16 7 20 3 20 m 10 17 l 22 17 22 19 10 19',
    sub = 'm 3 4 l 21 4 b 23 4 24 5 24 7 l 24 18 b 24 20 23 21 21 21 l 3 21 b 1 21 0 20 0 18 l 0 7 b 0 5 1 4 3 4 m 3 6 b 2 6 2 6 2 7 l 2 18 b 2 19 2 19 3 19 l 21 19 b 22 19 22 19 22 18 l 22 7 b 22 6 22 6 21 6 l 3 6 m 10 9 l 10 11 b 6 9 5 15 10 14 l 10 16 b 3 18 2 7 10 9 m 19 9 l 19 11 b 15 9 14 15 19 14 l 19 16 b 12 18 11 7 19 9',
    audio = 'm 2 9 l 6 9 12 4 12 20 6 15 2 15 m 15 7 b 20 9 20 15 15 17 l 15 15 b 18 13 18 11 15 9 l 15 7 m 18 3 b 27 8 27 16 18 21 l 18 19 b 24 15 24 9 18 5 l 18 3',
    speed = 'm 3 19 b -2 9 4 1 12 1 b 20 1 26 9 21 19 l 19 18 b 23 10 18 3 12 3 b 6 3 1 10 5 18 l 3 19 m 10 14 l 18 6 14 17 b 12 20 8 17 10 14',
    check = 'm 3 12 l 8 17 20 5 22 7 8 21 1 14',
    chevron = 'm 8 4 l 16 12 8 20 6 18 12 12 6 6',
    back = 'm 16 4 l 8 12 16 20 18 18 12 12 18 6',
}

local function render_icon(ass, name, x, y, size, color, opacity)
    ass:new_event()
    ass:append(string.format('{\\rDefault\\an7\\pos(%.2f,%.2f)\\fscx%.2f\\fscy%.2f\\bord0\\shad0\\1c&H%s&\\1a&H%02X&}',
        x - size / 2, y - size / 2, size / 24 * 100, size / 24 * 100,
        color or WEB_WHITE, math.floor((1 - (opacity or 1)) * 255 + 0.5)))
    ass:draw_start()
    if name == 'settings' then
        for index = 0, 31 do
            local angle = index * math.pi / 16
            local radius = (index % 4 == 0 or index % 4 == 3) and 11 or 9
            local px, py = 12 + math.cos(angle) * radius, 12 + math.sin(angle) * radius
            if index == 0 then ass:move_to(px, py) else ass:line_to(px, py) end
        end
        ass:line_to(23, 12)
        for index = 16, 0, -1 do
            local angle = index * math.pi / 8
            local px, py = 12 + math.cos(angle) * 4, 12 + math.sin(angle) * 4
            if index == 16 then ass:move_to(px, py) else ass:line_to(px, py) end
        end
    else
        ass:append('{\\p1}')
        ass:append(icon_paths[name] or '')
    end
    ass:draw_stop()
    if name == 'previous' or name == 'next' then
        render_text(ass, '10', x, y + size / 8, { size = size * 0.35, align = 5, color = color, opacity = opacity })
    end
end

local function render_gradient(ass, width, top, height, from_opacity, middle_opacity, to_opacity)
    local bands = 96
    for index = 0, bands - 1 do
        local progress = (index + 0.5) / bands
        local opacity
        if progress < 0.5 then opacity = from_opacity + (middle_opacity - from_opacity) * progress * 2
        else opacity = middle_opacity + (to_opacity - middle_opacity) * (progress - 0.5) * 2 end
        render_rect(ass, 0, top + index * height / bands, width, height / bands + 0.2, 0, '000000', opacity)
    end
end

local function player_time(seconds)
    seconds = math.max(0, math.floor(tonumber(seconds) or 0))
    if seconds >= 3600 then return clock(seconds) end
    return string.format('%02d:%02d', math.floor(seconds / 60), seconds % 60)
end

local function current_track_text(kind)
    local id = mp.get_property_native(kind == 'sub' and 'sid' or 'aid')
    if id == false or id == 'no' then return kind == 'sub' and '关闭字幕' or '未选择音轨' end
    for _, track in ipairs(mp.get_property_native('track-list', {})) do
        if track.type == kind and (track.selected or tostring(track.id) == tostring(id)) then
            return track.title or track.lang or track.codec or tostring(track.id)
        end
    end
    return kind == 'sub' and '未选择字幕' or '未选择音轨'
end

local function current_setting_text(index)
    if index == 1 then return current_track_text('sub')
    elseif index == 2 then return current_track_text('audio')
    elseif index == 3 then
        local playlist = mp.get_property_native('playlist', {})
        local position = mp.get_property_number('playlist-pos', -1) + 1
        local entry = playlist[position]
        return entry and (entry.title or mp.get_property('media-title', '视频')) or '当前没有可选剧集'
    elseif index == 4 then return string.format('%g ×', mp.get_property_number('speed', 1))
    elseif index == 5 then
        local ratio = mp.get_property_number('video-aspect-override', -1)
        if ratio <= 0 then return '跟随片源'
        elseif math.abs(ratio - 16 / 9) < 0.001 then return '16:9'
        elseif math.abs(ratio - 4 / 3) < 0.001 then return '4:3' end
        return string.format('%.3g', ratio)
    elseif index == 6 then return mp.get_property_bool('fullscreen') and '全屏' or '窗口'
    end
    return '退出播放'
end

local function render_episode_choices(ass, x, width, frame)
    local top, card_width, gap = 455, 200, 16
    local count = #menu.items
    local full_count = math.max(1, math.floor((width + gap) / (card_width + gap)))
    if menu_index < episode_first then episode_first = menu_index
    elseif menu_index >= episode_first + full_count then episode_first = menu_index - full_count + 1 end
    episode_first = math.max(1, math.min(episode_first, math.max(1, count - full_count + 1)))
    local last = math.min(count, episode_first + math.min(16, math.ceil(width / (card_width + gap))) - 1)
    local playlist = mp.get_property_native('playlist', {})
    local playing = mp.get_property_number('playlist-pos', -1) + 1
    frame.visible = true
    frame.selectedGuid = playlist_guid(playlist[menu_index])
    for index = episode_first, last do
        local card_x = x + (index - episode_first) * (card_width + gap)
        local visible_width = math.min(card_width, x + width - card_x)
        local focused = layer == 'content' and index == menu_index
        local ink = focused and '141110' or WEB_WHITE
        if focused then render_rect(ass, card_x, top, visible_width, 184, 7, WEB_WHITE, 1) end
        local image_width = math.max(0, math.min(184, visible_width - 8))
        if image_width > 0 then render_rect(ass, card_x + 8, 464, image_width, 120, 6, '171717', 1) end
        local item, guid = playlist[index], playlist_guid(playlist[index])
        local media = media_for(item)
        local source = thumbnail_source(media)
        local title = menu.items[index].label:gsub('^✓%s*', '')
        if media then
            local name = display_string(media.title)
            if episodic_media(media) and media_number(media.episodeNumber) then
                title = string.format('%02d.', media.episodeNumber)
                if name ~= '' and name ~= display_string(media.seriesTitle) and name ~= ('第' .. media.episodeNumber .. '集') then
                    title = title .. ' ' .. name
                end
            elseif name ~= '' then title = name end
        end
        frame.titles[#frame.titles + 1] = title
        if guid then frame.guids[#frame.guids + 1] = guid end
        if source and image_width > 0 then
            frame.images[#frame.images + 1] = { source = source, x = card_x + 8, y = 464, width = image_width, height = 120 }
            if guid then frame.thumbnails[#frame.thumbnails + 1] = guid end
        elseif image_width > 12 then
            render_text(ass, '暂无缩略图', card_x + 8 + image_width / 2, 524,
                { size = 14, align = 5, color = 'AAAAAA', width = image_width - 12 })
        end
        local total = media and tonumber(media.duration) or 0
        if total and total > 0 and image_width > 0 then
            local watched = index == playing and position() or tonumber(media.progress) or 0
            local progress = math.max(0, math.min(1, watched / total))
            render_rect(ass, card_x + 8, 584, image_width, 2, 0, 'FFFFFF', 0.24)
            if progress > 0 then render_rect(ass, card_x + 8, 584, image_width * progress, 2, 0, 'DB7433', 1) end
            render_text(ass, string.format('%d 分钟 %d 秒', math.floor(total / 60), math.floor(total) % 60),
                card_x + 8, 618, { size = 12, align = 7, color = ink, width = math.max(0, visible_width - 16) })
        end
        render_text(ass, title, card_x + 8, 592,
            { size = 20, bold = true, align = 7, color = ink, width = math.max(0, visible_width - 24) })
        if index == playing and visible_width == card_width then
            render_rect(ass, card_x + card_width - 18, 602, 6, 6, 3, focused and '141110' or 'DB7433', 1)
        end
    end
end

local function render_choices(ass, x, width, frame)
    if menu.key == 'episodes' then render_episode_choices(ass, x, width, frame); return end
    local top, viewport_height, row_height, row_step = 464, 204, 44, 52
    local count = #menu.items
    local visible_count = math.max(1, math.floor((viewport_height + row_step - row_height) / row_step))
    local first = math.max(1, math.min(menu_index - math.floor(visible_count / 2), count - visible_count + 1))
    local last = math.min(count, first + visible_count - 1)
    local card_width = width - (count > visible_count and 12 or 0)
    for index = first, last do
        local row_y = top + (index - first) * row_step
        local focused = layer == 'content' and index == menu_index
        local label = menu.items[index].label
        local active = label:match('^✓') ~= nil
        if menu.key == 'sub' and index == 1 then
            local sid = mp.get_property_native('sid')
            active = sid == false or sid == 'no'
        elseif menu.key == 'aspect' then
            local ratios = { -1, 16 / 9, 4 / 3 }
            active = math.abs(mp.get_property_number('video-aspect-override', -1) - ratios[index]) < 0.001
        end
        local ink = focused and '141110' or WEB_WHITE
        render_rect(ass, x, row_y, card_width, row_height, 8, focused and WEB_WHITE or '595454', focused and 1 or 0.72)
        render_text(ass, label:gsub('^✓%s*', ''), x + 17, row_y + row_height / 2,
            { size = 21, color = ink, width = card_width - 52 })
        if active then render_rect(ass, x + card_width - 20, row_y + 8, 7, 7, 3.5, ink, 1) end
    end
    if count > visible_count then
        local thumb_height = math.max(24, viewport_height * visible_count / count)
        local thumb_y = top + (viewport_height - thumb_height) * (first - 1) / (count - visible_count)
        render_rect(ass, x + width - 4, top, 4, viewport_height, 2, WEB_WHITE, 0.08)
        render_rect(ass, x + width - 4, thumb_y, 4, thumb_height, 2, WEB_WHITE, 0.45)
    end
end

local function render_panel(ass, width, margin, frame)
    render_rect(ass, 0, 402, width, 282, 0, '000000', 0.85)
    local content_width = width - margin * 2
    if current_tab().key == 'settings' then
        local categories = { '字幕', '音轨', '选集', '播放速度', '画面比例', '切换全屏', '退出播放' }
        local category_width = content_width * 0.23
        local nested = menu.key ~= 'settings'
        local category_index = nested and (menu.return_index or 1) or menu_index
        for index, label in ipairs(categories) do
            local row_y = 418 + (index - 1) * 34
            local focused = not nested and layer == 'content' and index == menu_index
            if menu.key == 'settings' and menu.items[index] then label = menu.items[index].label end
            if focused or index == category_index then
                render_rect(ass, margin, row_y, category_width, 32, 7, WEB_WHITE, focused and 1 or 0.09)
            end
            render_text(ass, label, margin + 20, row_y + 16,
                { size = 21, color = focused and '141110' or WEB_WHITE, width = category_width - 38 })
        end
        local right_x = margin + category_width + 32
        local right_width = content_width - category_width - 32
        if nested then
            render_icon(ass, 'back', right_x + 9, 432, 18, WEB_WHITE, 0.8)
            render_text(ass, menu.title, right_x + 28, 418, { size = 20, align = 7, color = 'CCCCCC', width = right_width - 28 })
            render_choices(ass, right_x, right_width, frame)
        else
            render_text(ass, categories[category_index] or menu.title, right_x, 418,
                { size = 20, align = 7, color = 'CCCCCC', width = right_width })
            render_rect(ass, right_x, 464, right_width, 76, 8, '595454', 0.72)
            render_text(ass, current_setting_text(category_index), right_x + 17, 477,
                { size = 21, align = 7, width = right_width - 42 })
            if category_index < 7 then render_rect(ass, right_x + right_width - 20, 472, 7, 7, 3.5, WEB_WHITE, 1) end
        end
    else
        render_text(ass, menu.key == 'episodes' and frame.group or menu.title, margin + 16, 412,
            { size = 18, bold = true, align = 7, width = content_width - 16 })
        render_rect(ass, margin, 453, content_width, 1, 0, WEB_WHITE, 0.12)
        render_choices(ass, margin, content_width, frame)
    end
end

local function draw()
    local visible = layer ~= 'video'
    local expanded = layer == 'tabs' or layer == 'content'
    local available = tabs()
    local tab = current_tab()
    local labels, tab_labels = {}, {}
    for _, entry in ipairs(menu and menu.items or {}) do labels[#labels + 1] = entry.label end
    for _, entry in ipairs(available) do tab_labels[#tab_labels + 1] = entry.label end
    local playlist = mp.get_property_native('playlist', {})
    local playlist_position = mp.get_property_number('playlist-pos', -1)
    local current_media = media_for(playlist[playlist_position + 1])
    local title, subtitle, group = media_heading(playlist[playlist_position + 1], playlist_position, #playlist)
    local frame = { title = title, subtitle = subtitle, group = group, images = {}, titles = {}, thumbnails = {},
        guids = {}, selectedGuid = playlist_guid(playlist[playlist_position + 1]), visible = false }
    local state = {
        visible = visible, layer = layer, selected = tab_index, tab = tab.key,
        tabs = tab_labels, menu = expanded and menu and menu.title or '',
        menu_index = menu_index, options = labels, seek_preview = preview or -1,
        seeking = seek_direction or '', exit_armed = exit_pressed ~= nil,
    }
    if not visible and preview == nil then
        update_bitmaps({}, 0)
        overlay:remove()
        publish_frame(state, frame)
        return
    end
    local osd_width, osd_height = mp.get_osd_size()
    local width = osd_width > 0 and osd_height > 0 and math.floor(720 * osd_width / osd_height + 0.5) or 1280
    overlay.res_x, overlay.res_y = width, 720
    local ass = assdraw.ass_new()
    if visible then
        local margin = math.floor(width / 24 + 0.5)
        local content_width = width - margin * 2
        local shift = expanded and 284 or 0
        render_gradient(ass, width, expanded and 123 or 398, expanded and 597 or 322, 0, 0.48, 0.96)
        if subtitle ~= '' then
            render_text(ass, subtitle, margin, expanded and 198 or 482,
                { size = 20, align = 7, color = 'CCCCCC', width = content_width })
        end
        render_text(ass, title, margin, expanded and 230 or 514,
            { size = 40, align = 7, width = content_width - 20 })

        local current, total = preview or position(), duration()
        if total <= 0 then
            local fallback = current_media and tonumber(current_media.duration)
            if fallback and fallback > 0 then total = fallback end
        end
        local progress_y = expanded and 295 or 579
        local ratio = total > 0 and math.max(0, math.min(1, current / total)) or 0
        render_rect(ass, margin, progress_y, content_width, 8, 0, WEB_WHITE, 0.34)
        local cache = mp.get_property_native('demuxer-cache-state', {})
        if total > 0 and type(cache) == 'table' then
            for _, range in ipairs(cache['seekable-ranges'] or {}) do
                local first = math.max(0, math.min(1, (range.start or 0) / total))
                local last = math.max(first, math.min(1, (range['end'] or 0) / total))
                render_rect(ass, margin + first * content_width, progress_y, (last - first) * content_width, 8, 0, '9F9D9C', 0.8)
            end
        end
        if ratio > 0 then render_rect(ass, margin, progress_y, ratio * content_width, 8, 0,
            layer == 'seekbar' and WEB_WHITE or '752D00', 1) end
        if layer == 'seekbar' and total > 0 then
            render_rect(ass, margin + ratio * content_width - 7, progress_y - 3, 14, 14, 7, WEB_WHITE, 1)
        end
        render_text(ass, player_time(current) .. ' / ' .. (total > 0 and player_time(total) or '时长未知'),
            margin, expanded and 312 or 596, { size = 18, align = 7, color = 'CCCCCC', width = content_width })

        local slot_width = content_width / #available
        local pill_width = math.min(148, slot_width - 12)
        for index, entry in ipairs(available) do
            local x = margin + (index - 1) * slot_width
            local focused = layer == 'tabs' and index == tab_index
            if focused then render_rect(ass, x, 633 - shift, pill_width, 43, 21.5, WEB_WHITE, 1) end
            render_text(ass, entry.label, x + pill_width / 2, 654.5 - shift,
                { size = math.min(22, math.max(12, pill_width / 6)), align = 5,
                    color = focused and '141110' or index == tab_index and WEB_WHITE or 'CCCCCC',
                    width = pill_width - 16 })
        end
        if expanded and menu then render_panel(ass, width, margin, frame) end
    end
    if preview ~= nil then
        render_rect(ass, width / 2 - 111, 290, 222, 63, 30, '35302F', 0.96)
        if seek_direction then
            render_icon(ass, seek_direction == 'left' and 'previous' or 'next', width / 2 - 73, 321.5, 28, WEB_WHITE, 0.9)
            render_text(ass, player_time(preview), width / 2 + 17, 321.5, { size = 29, align = 5, width = 166 })
        else
            render_text(ass, player_time(preview), width / 2, 321.5, { size = 29, align = 5, width = 190 })
        end
    end
    overlay.data = ass.text
    overlay:update()
    update_bitmaps(frame.images, osd_height > 0 and osd_height / 720 or 0)
    publish_frame(state, frame)
end
local function cancel_seek()
    preview = nil
    seek_direction = nil
    seek_started = nil
    if seek_timer then seek_timer:kill(); seek_timer = nil end
end

local function clear_exit_prompt()
    if exit_pressed then mp.osd_message('') end
    exit_pressed = nil
    if exit_timer then exit_timer:kill(); exit_timer = nil end
end

local function remember_tab()
    if (layer == 'tabs' or layer == 'content') and menu then
        local tab = current_tab()
        saved_tabs[tab.key] = {
            index = menu.key == tab.key and menu_index or menu.return_index or 1,
            layer = layer,
            first = menu.key == 'episodes' and episode_first or nil,
        }
    end
end

local function show_controls()
    cancel_seek()
    layer = 'seekbar'
    draw()
end

local function set_menu(key, title, items)
    menu = { key = key, title = title, items = items }
    menu_index = 1
end

local function choose_track(kind, title)
    local items = {}
    if kind == 'sub' then
        items[#items + 1] = { label = '关闭字幕', run = function() mp.set_property('sid', 'no') end }
    end
    for _, track in ipairs(mp.get_property_native('track-list', {})) do
        if track.type == kind then
            local id = track.id
            local label = (track.selected and '✓ ' or '') .. tostring(id) .. '  '
                .. (track.title or track.lang or track.codec or title)
            items[#items + 1] = { label = label, run = function()
                mp.set_property(kind == 'sub' and 'sid' or 'aid', tostring(id))
            end }
        end
    end
    if #items == 0 then items[1] = { label = '当前没有可选轨道', run = function() end } end
    set_menu(kind, title, items)
end

local function episode_label(value, index)
    local title = tostring(value or ''):gsub('^%s+', ''):gsub('%s+$', '')
    if title:match('^第%d+集') then return title end
    -- Older playlists included the series title and an English missing-title marker.
    local episode, name = title:match('^.+ %- [sS]%d+[eE](%d+)%s*:%s*(.*)$')
    if episode then
        local number = tonumber(episode)
        if number < 1 then number = index end
        local label = '第' .. tostring(number) .. '集'
        if name ~= '' and name:lower() ~= 'notitle' and name ~= label then
            return label .. ' · ' .. name
        end
        return label
    end
    if title == '' or title:lower() == 'notitle' then return '第' .. tostring(index) .. '集' end
    return title
end

local function choose_episode()
    local items = {}
    local current = 1
    for index, item in ipairs(mp.get_property_native('playlist', {})) do
        local pos = index - 1
        if item.current then current = index end
        items[#items + 1] = {
            label = (item.current and '✓ ' or '') .. episode_label(item.title, index),
            run = function() mp.set_property_number('playlist-pos', pos) end,
        }
    end
    if #items == 0 then items[1] = { label = '当前没有可选剧集', run = function() end } end
    set_menu('episodes', '选集', items)
    menu_index = current
    episode_first = current
end

local function choose_speed()
    local items = {}
    for _, speed in ipairs({ 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2 }) do
        local value = speed
        local active = math.abs(mp.get_property_number('speed', 1) - value) < 0.001
        items[#items + 1] = { label = (active and '✓ ' or '') .. tostring(value) .. ' ×',
            run = function() mp.set_property_number('speed', value) end }
    end
    set_menu('speed', '播放速度', items)
end

local function choose_aspect()
    local items = {}
    for _, ratio in ipairs({ { '跟随片源', -1 }, { '16:9', 16 / 9 }, { '4:3', 4 / 3 } }) do
        local value = ratio[2]
        items[#items + 1] = { label = ratio[1], run = function() mp.set_property_number('video-aspect-override', value) end }
    end
    set_menu('aspect', '画面比例', items)
end

local function settings()
    set_menu('settings', '播放设置', {
        { label = '字幕', run = function() choose_track('sub', '字幕') end },
        { label = '音轨', run = function() choose_track('audio', '音轨') end },
        { label = '选集', run = choose_episode },
        { label = '播放速度', run = choose_speed },
        { label = '画面比例', run = choose_aspect },
        { label = '切换全屏', run = function() mp.commandv('cycle', 'fullscreen') end },
        { label = '退出播放', run = function() mp.commandv('quit') end },
    })
end

local menu_builders = {
    sub = function() choose_track('sub', '字幕') end,
    audio = function() choose_track('audio', '音轨') end,
    episodes = choose_episode,
    speed = choose_speed,
    settings = settings,
    aspect = choose_aspect,
}

local function restore_tab(restore_focus)
    local tab = current_tab()
    local saved = saved_tabs[tab.key]
    -- A nested settings page is reopened through its original entry.
    menu_builders[tab.key]()
    if saved then
        menu_index = math.min(saved.index, #menu.items)
        if saved.first then episode_first = saved.first end
    end
    layer = restore_focus and saved and saved.layer or 'tabs'
end

local function hide_controls()
    remember_tab()
    cancel_seek()
    layer = 'video'
    draw()
end

local function back()
    if layer ~= 'video' then
        clear_exit_prompt()
        hide_controls()
    else
        cancel_seek()
        if exit_pressed and mp.get_time() - exit_pressed <= 2 then
            mp.commandv('quit')
        else
            clear_exit_prompt()
            exit_pressed = mp.get_time()
            mp.osd_message('再按一次退出播放器', 2)
            exit_timer = mp.add_timeout(2, function() exit_pressed = nil; exit_timer = nil; draw() end)
        end
        draw()
    end
end

local function confirm()
    cancel_seek()
    if layer == 'video' or layer == 'seekbar' then
        mp.commandv('cycle', 'pause')
    elseif layer == 'content' and menu then
        local before, index = menu, menu_index
        local entry = menu.items[menu_index]
        if entry then entry.run() end
        if menu == before then
            menu_builders[menu.key]()
            menu_index = math.min(index, #menu.items)
            menu.return_index = before.return_index
        elseif before.key == current_tab().key then
            menu.return_index = index
        end
        remember_tab()
    end
    draw()
end

local function seek_preview(action)
    if seek_timer then seek_timer:kill(); seek_timer = nil end
    if not seek_direction then
        seek_started = mp.get_time()
        preview = position()
    end
    seek_direction = action
    local held = mp.get_time() - seek_started
    local step = 10
    if held > 6 then step = 120
    elseif held > 5 then step = 80
    elseif held > 4 then step = 60
    elseif held > 3 then step = 40 end
    preview = math.max(0, math.min(duration(), preview + (action == 'left' and -step or step)))
    draw()
end

local function release_seek(action)
    if action ~= seek_direction then return end
    local target = preview
    seek_direction = nil
    seek_started = nil
    if target ~= nil then mp.commandv('seek', target, 'absolute+exact') end
    seek_timer = mp.add_timeout(0.5, function() preview = nil; seek_timer = nil; draw() end)
    draw()
end

local function direction(action)
    local horizontal = action == 'left' or action == 'right'
    local offset = (action == 'left' or action == 'up') and -1 or 1
    if layer == 'video' or layer == 'seekbar' then
        if horizontal then seek_preview(action); return end
        if action == 'down' then
            if layer == 'video' then show_controls(); return end
            cancel_seek()
            restore_tab(true)
        end
    elseif layer == 'tabs' then
        if horizontal then
            remember_tab()
            tab_index = math.max(1, math.min(#tabs(), tab_index + offset))
            restore_tab(false)
        elseif action == 'up' then
            remember_tab()
            show_controls()
            return
        else
            layer = 'content'
        end
    elseif layer == 'content' then
        if menu.key == 'episodes' then
            if horizontal then menu_index = math.max(1, math.min(#menu.items, menu_index + offset))
            elseif action == 'up' then layer = 'tabs' end
        elseif action == 'left' and menu.key ~= current_tab().key then
            local parent_index = menu.return_index or 1
            menu_builders[current_tab().key]()
            menu_index = math.min(parent_index, #menu.items)
        elseif action == 'up' and menu_index == 1 then layer = 'tabs'
        elseif not horizontal then menu_index = math.max(1, math.min(#menu.items, menu_index + offset)) end
    end
    remember_tab()
    draw()
end

mp.register_script_message('fntv-gamepad', function(action)
    if action == 'seek-cancel' then cancel_seek(); draw()
    elseif action == 'confirm' then confirm()
    elseif action == 'back' then back()
    elseif action == 'up' or action == 'down' or action == 'left' or action == 'right' then direction(action)
    elseif action == 'left-release' or action == 'right-release' then
        release_seek(action == 'left-release' and 'left' or 'right')
    elseif action == 'previous' or action == 'next' then
        cancel_seek()
        local playlist = mp.get_property_native('playlist', {})
        local position = mp.get_property_number('playlist-pos', -1)
        local destination = position + (action == 'previous' and -1 or 1)
        if position >= 0 and destination >= 0 and destination < #playlist then
            mp.set_property_number('playlist-pos', destination)
        end
        draw()
    elseif action == 'toggle-pause' then cancel_seek(); mp.commandv('cycle', 'pause'); draw()
    elseif action == 'volume-up' or action == 'volume-down' then
        local volume = mp.get_property_number('volume', 100)
        mp.set_property_number('volume', math.max(0, math.min(100, volume + (action == 'volume-up' and 5 or -5))))
        mp.osd_message('音量 ' .. tostring(mp.get_property_number('volume', 100)) .. '%')
    elseif action == 'menu' then show_controls()
    elseif action == 'search' or action == 'help' then
        if layer == 'video' then show_controls() else hide_controls() end
    end
end)

mp.observe_property('time-pos', 'number', function() if layer ~= 'video' then draw() end end)
mp.observe_property('pause', 'bool', function() if layer ~= 'video' then draw() end end)
mp.observe_property('osd-dimensions', 'native', function() if layer ~= 'video' or preview ~= nil then draw() end end)
mp.observe_property('user-data/fntv-gamepad-media', 'native', function(_, value)
    media_by_guid = {}
    for _, item in ipairs(type(value) == 'table' and type(value.items) == 'table' and value.items or {}) do
        if type(item) == 'table' and type(item.itemGuid) == 'string' then media_by_guid[item.itemGuid] = item end
    end
    draw()
end)
mp.register_event('file-loaded', function()
    clear_exit_prompt()
    cancel_seek()
    layer = 'video'
    menu = nil
    menu_index = 1
    tab_index = 1
    saved_tabs = {}
    episode_first = 1
    draw()
end)
mp.register_event('shutdown', function()
    clear_exit_prompt()
    cancel_seek()
    update_bitmaps({}, 0)
    overlay:remove()
end)
draw()
