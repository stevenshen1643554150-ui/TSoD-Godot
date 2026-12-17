extends VBoxContainer

const ArenaPackReels = preload("res://arena_pack_reels.gd")

const GAME_NAMES := {"four-symbols": "四象数字博弈", "bluff-cards": "诈牌桌",
	"harbor-signals": "雾港密令", "round-table": "阿瓦隆：圆桌密议"}
const SIDE_NAMES := {"crown": "王庭", "shadow": "暗盟", "wardens": "守灯人", "infiltrator": "潜伏者"}
const PORTALS := {"casual": "匹配", "ranked": "排位", "arena": "传统", "activity": "活动"}
const PORTAL_ICONS := {"casual": "crossedSwords", "ranked": "trophy", "arena": "deck", "activity": "spark"}

var game: Control
var menu: Control
var map: Control
var map_frame: PanelContainer
var window_slot: MarginContainer
var side_frame: PanelContainer
var map_art: TextureRect
var map_nodes: Control
var controls: VBoxContainer
var dock_header: HBoxContainer
var dock_title: Label
var dock_toggle: Button
var dock_contents: ScrollContainer
var dock_minimized := false
var wide_window := false
var message: Label
var area := "square"
var table_id := -1
var restore_table_id := -1
var table_mode := "map"
var selected_table: Dictionary
var selected_choices: Array
var actions: HFlowContainer
var latest: Dictionary
var map_info: Dictionary
var portal: Dictionary
var map_heading: Label
var map_count: Label
var pawn_mask: ShaderMaterial
var roles: Dictionary
var anchors: Dictionary
var table_view: Dictionary
var seat_buttons: Dictionary
var start_size := 5
var optional_roles: Array[String]
var lake := false
var match_revision := -1
var map_structure := ""
var preview_structure := ""
var errors := false
var game_revision := ""
var last_mark := -1
var draft_frame := ""
var playable_decks: Array
var chosen_deck := ""
var watching_room := ""
var pending_watch: Dictionary
var pending_bet: Dictionary
var sent_command := ""
var coins := 0
var wager_amount: LineEdit
var wager_side: OptionButton
var wager_countdown: Label
var awaiting_admission := false


func setup(controller: Control, owner_menu: Control, suspended := false) -> void:
	game = controller
	menu = owner_menu
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 12)
	add_child(top)
	map_heading = _text(top, "广场", 20)
	map_heading.autowrap_mode = TextServer.AUTOWRAP_OFF
	map_count = _text(top, "", 13)
	map_count.autowrap_mode = TextServer.AUTOWRAP_OFF
	map_count.add_theme_stylebox_override("normal", game._style(Color("#132338"), game.EDGE, 6, 1, 7))
	message = _text(top, "")
	message.autowrap_mode = TextServer.AUTOWRAP_OFF
	message.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	message.size_flags_horizontal = SIZE_EXPAND_FILL
	var columns := Control.new()
	columns.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(columns)
	var map_slot := MarginContainer.new()
	columns.add_child(map_slot)
	map_slot.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	map_frame = game._panel(map_slot, Color("#0d2035"), game.EDGE, 8)
	map_frame.size_flags_horizontal = SIZE_EXPAND_FILL
	map_frame.size_flags_vertical = SIZE_EXPAND_FILL
	game._dress_window(map_frame)
	map = Control.new()
	map.size_flags_horizontal = SIZE_EXPAND_FILL
	map.size_flags_vertical = SIZE_EXPAND_FILL
	map.clip_contents = true
	map_frame.add_child(map)
	map_art = game._picture(game._portrait("plaza-square"), TextureRect.STRETCH_SCALE)
	map.add_child(map_art)
	map_art.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	map_nodes = Control.new()
	map_nodes.mouse_filter = MOUSE_FILTER_IGNORE
	map.add_child(map_nodes)
	map_nodes.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	map.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and table_mode == "map":
			portal.clear()
			var point: Vector2 = event.position / map.size
			_send({"command": "plaza-move", "point": {"x": point.x, "y": point.y}}))
	window_slot = MarginContainer.new()
	window_slot.mouse_filter = MOUSE_FILTER_IGNORE
	columns.add_child(window_slot)
	side_frame = game._panel(window_slot, Color("#11243a"), game.EDGE, 11)
	game._dress_window(side_frame)
	var side := VBoxContainer.new()
	side.custom_minimum_size.x = 251
	side_frame.add_child(side)
	dock_header = HBoxContainer.new()
	side.add_child(dock_header)
	dock_title = _text(dock_header, "", 18)
	dock_title.size_flags_horizontal = SIZE_EXPAND_FILL
	dock_title.autowrap_mode = TextServer.AUTOWRAP_OFF
	dock_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	dock_toggle = _button(dock_header, "−", _toggle_dock)
	dock_toggle.name = "PlazaDockMinimize"
	controls = VBoxContainer.new()
	controls.add_theme_constant_override("separation", 9)
	dock_contents = game._scroll(side, controls)
	window_slot.hide()
	columns.resized.connect(func() -> void: _position_window(wide_window))
	controls.minimum_size_changed.connect(func() -> void:
		if not wide_window:
			_position_window(false))
	var shader := Shader.new()
	shader.code = """shader_type canvas_item;
		uniform vec2 origin = vec2(0.5);
		uniform float zoom = 1.0;
		uniform vec3 rim : source_color;
		void fragment() {
			vec2 dimensions = 1.0 / TEXTURE_PIXEL_SIZE;
			vec2 fit = vec2(min(1.0, dimensions.y / dimensions.x), min(1.0, dimensions.x / dimensions.y));
			vec2 sample_uv = origin + (UV - origin) / zoom;
			vec4 portrait = texture(TEXTURE, origin + (sample_uv - origin) * fit);
			float d = length(UV - vec2(0.5));
			COLOR = vec4(mix(portrait.rgb, rim, smoothstep(0.430, 0.465, d)), 1.0 - smoothstep(0.475, 0.5, d));
		}"""
	pawn_mask = ShaderMaterial.new()
	pawn_mask.shader = shader
	var poll := Timer.new()
	poll.wait_time = 0.55
	add_child(poll)
	poll.timeout.connect(_poll)
	if not suspended:
		poll.start()
		_poll()


func _button(parent: Control, caption: String, on_press: Callable) -> Button:
	var button: Button = game._button(caption)
	parent.add_child(button)
	button.pressed.connect(on_press)
	return button


func _text(parent: Control, caption: String, font: int = 14, color: Color = Color("#e0e9f2")) -> Label:
	var label: Label = game._label(caption, font, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.mouse_filter = MOUSE_FILTER_IGNORE
	parent.add_child(label)
	return label


func _send(payload: Dictionary) -> void:
	if not game.waiting:
		sent_command = payload.command
		game._send("/online/plaza" if menu.page_name == "online-plaza" else "/plaza", HTTPClient.METHOD_POST, payload)


func _poll() -> void:
	if not is_visible_in_tree() or game.waiting or game.plaza_battle_active:
		return
	if _dispatch_pending():
		return
	if table_mode == "table":
		_table("watch-poll" if table_view.get("seat", 0) < 0 else "poll")
	else:
		_send({"command": "plaza", "needDecks": playable_decks.is_empty()})


func _table(operation: String, fields: Dictionary = {}) -> void:
	var payload := {"command": "plaza-game", "table": table_id, "operation": operation}
	payload.merge(fields)
	_send(payload)


func _move(payload: Dictionary) -> void:
	if table_view.has("state"):
		_table("act", {"revision": table_view.state.revision, "action": payload})


func _travel(to: String) -> void:
	if table_mode != "map":
		message.text = "请先离开当前桌席。"
		return
	if not game.waiting:
		_send({"command": "plaza-area", "area": to})


func receive(payload: Dictionary, success: bool) -> void:
	var command := sent_command
	sent_command = ""
	var settled := pending_bet if command == "bet" else {}
	if command == "bet":
		pending_bet = {}
		if success and is_instance_valid(wager_amount):
			wager_amount.clear()
	if command == "plaza-approach-watch" and not success:
		watching_room = ""
	if not success:
		message.text = payload.get("error", "广场暂不可用。")
		errors = true
		if command in ["bet", "plaza-approach-watch"]:
			preview_structure = ""
			_render_table_preview()
		return
	errors = false
	coins = maxi(0, int(payload.get("profile", {}).get("coins", coins)))
	if payload.has("decks"):
		playable_decks = payload.decks
	roles = payload.get("roles", {})
	var view: Variant = payload.get("view")
	if view == null:
		table_view = {}
		table_mode = "map"
		match_revision = -1
		_render_table_preview()
		_poll()
		return
	if view is Dictionary and view.has("tables"):
		latest = view
		map_info = payload
		var own: Dictionary = _actor( str(view.get("self", "")))
		var next_area: String = own.get("area", "square")
		if area != next_area:
			selected_table.clear()
			preview_structure = ""
			table_id = -1
		area = next_area
		if view.has("returnedToTable") or restore_table_id >= 0:
			var restored := int(view.get("returnedToTable", restore_table_id))
			restore_table_id = -1
			for table: Dictionary in view.tables:
				if int(table.id) == restored and table.has("game") == (area == "game-hall"):
					table_id = restored
					selected_table = table.duplicate()
					selected_table["_title"] = map_info.tableNames.get(str(table_id), "牌桌")
					break
		_render_map(payload.get("tableNames", {}))
		if not settled.is_empty():
			message.text = game._message_text("下注成功，正在进入观战…")
			_begin_watch(settled.watch_room, settled.team)
			return
		if not watching_room.is_empty() and view.get("watchApproach", {}).get("room", "") == watching_room \
				and view.watchApproach.ready:
			var room := watching_room
			watching_room = ""
			game._open_plaza_battle(true, room, false)
		elif awaiting_admission and view.get("own", {}).get("table", -1) == table_id:
			var own_table: Dictionary = {}
			for table: Dictionary in view.tables:
				if int(table.id) == table_id:
					own_table = table
					break
			if view.own.has("ticket") or own_table.has("teamRoom"):
				awaiting_admission = false
				game._open_plaza_battle(false, own_table.get("teamRoom", ""), own_table.has("teamRoom"))
		elif not pending_bet.is_empty() or not pending_watch.is_empty():
			_dispatch_pending()
	elif view is Dictionary and view.has("members"):
		table_mode = "table"
		table_view = view
		var state: Dictionary = view.get("state", {})
		var revision_key := JSON.stringify([view.get("seat"), view.get("host"), view.get("members"), view.get("roundTableSetup"), state])
		if int(state.get("revision", -1)) != match_revision:
			selected_choices.clear()
			match_revision = int(state.get("revision", -1))
		if revision_key != game_revision:
			game_revision = revision_key
			_render_game()
			var marked := int(state.get("marked", -1))
			if marked >= 0 and last_mark != marked:
				_show_assassination(marked)
			last_mark = marked


func _actor(id: String) -> Dictionary:
	for actor: Dictionary in latest.get("actors", []):
		if actor.id == id:
			return actor
	return {}


func _render_map(names: Dictionary) -> void:
	var background: Texture2D = game._portrait("plaza-games" if area == "game-hall" else game.ui_theme.asset("plaza", "plaza-square"))
	if background and map_art.texture != background:
		map_art.texture = background
	map_heading.text = game._message_text("游戏厅" if area == "game-hall" else "广场")
	var tables: Array = latest.tables.filter(func(table: Dictionary) -> bool: return table.has("game") == (area == "game-hall"))
	var actors: Array = latest.actors.filter(func(actor: Dictionary) -> bool: return actor.get("area", "square") == area)
	map_count.text = "本机玩家 %d　·　AI %d" % [actors.filter(func(actor): return not actor.get("ai", false)).size(),
		actors.filter(func(actor): return actor.get("ai", false)).size()]
	actors = actors.filter(func(actor): return not actor.get("seated", false))
	var structure := JSON.stringify([area, tables.map(func(table: Dictionary) -> Array:
		return [table.id, table.get("playing"), table.get("seats"), table.get("gameSeats"), table.get("gameCapacity"), table.get("locked")]),
		actors.map(func(actor: Dictionary) -> Array: return [actor.id, actor.name, actor.skin])])
	if structure == map_structure:
		for actor: Dictionary in actors:
			anchors[actor.id].motion = actor.motion
		_render_table_preview()
		return
	map_structure = structure
	map_nodes.hide()
	for child in map_nodes.get_children():
		map_nodes.remove_child(child)
		child.queue_free()
	anchors.clear()
	_add_portals()
	for table: Dictionary in tables:
		var title: String = GAME_NAMES.get(table.get("game", ""), names.get(str(int(table.id)), "牌桌"))
		var seats: Dictionary = table.get("seats", {})
		var guests: Array = table.get("gameSeats", [])
		var occupied := guests.filter(func(guest): return guest != null).size() if table.has("game") else seats.size()
		var capacity := int(table.get("gameCapacity", 4)) if table.has("game") else (4 if table.get("team", false) else 2)
		var state := "对局中" if table.get("playing", false) else "%d/%d" % [occupied, capacity]
		if table.get("locked", false):
			state = "未开放"
		var button := _button(map_nodes, "", _approach.bind(table, title))
		button.clip_text = true
		button.tooltip_text = title
		_clear_marker_style(button)
		var dots: Array[bool] = []
		for index in range(capacity):
			dots.append(index < guests.size() and guests[index] != null if table.has("game") else seats.has("p%d" % (index + 1)))
		var availability := "" if table.has("game") or table.get("locked", false) else ("可观战" if table.get("playing", false) else ("等人" if occupied > 0 else "空桌"))
		button.draw.connect(_draw_table_marker.bind(button, table, title, state, availability, dots))
		anchors["table-" + str(int(table.id))] = {"node": button, "point": Vector2(table.x, table.y), "kind": "table",
			"dense": tables.size() > 12}
		var seat_points: Dictionary = map_info.seatPositions.get(str(int(table.id)), {})
		if table.has("game"):
			for index in range(guests.size()):
				if guests[index] is Dictionary:
					_seat_marker(table, str(index), guests[index], seat_points)
		else:
			for seat: String in seats:
				if not seats[seat].get("arriving", false):
					_seat_marker(table, seat, seats[seat], seat_points)
	for actor: Dictionary in actors:
		var marker := Control.new()
		marker.mouse_filter = MOUSE_FILTER_IGNORE
		map_nodes.add_child(marker)
		var side := clampi(roundi(game.size.x * 0.031), 26, 51)
		marker.size = Vector2(side, side)
		_pawn_portrait(marker, actor, side, str(actor.id) == str(latest.get("self", "")))
		var caption := _text(marker, actor.name, 11)
		caption.autowrap_mode = TextServer.AUTOWRAP_OFF
		caption.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		caption.add_theme_stylebox_override("normal", game._style(Color("#142031"), Color.TRANSPARENT, 4, 0, 3))
		caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		caption.set_anchors_and_offsets_preset(PRESET_CENTER_BOTTOM)
		caption.offset_left = -44
		caption.offset_right = 44
		caption.offset_top = 1
		marker.modulate.a = 0.55 if actor.get("clone", false) else 1.0
		anchors[actor.id] = {"node": marker, "motion": actor.motion}
	_position_markers(Time.get_unix_time_from_system() * 1000.0)
	map_nodes.show()
	_render_table_preview()


func _pawn_portrait(parent: Control, pawn: Dictionary, side: int, self_pawn := false) -> void:
	var skin: String = pawn.get("skin", "Steven")
	var texture: TextureRect = game._picture(game._portrait("skin-" + skin), TextureRect.STRETCH_SCALE)
	texture.custom_minimum_size = Vector2(side, side)
	texture.size_flags_horizontal = SIZE_SHRINK_CENTER
	texture.size_flags_vertical = SIZE_SHRINK_CENTER
	var material: ShaderMaterial = pawn_mask.duplicate()
	var crop: Dictionary = map_info.get("avatarCrops", {}).get(skin, {"x": 50, "y": 50, "zoom": 1})
	material.set_shader_parameter("origin", Vector2(crop.x, crop.y) * 0.01)
	material.set_shader_parameter("zoom", float(crop.zoom))
	material.set_shader_parameter("rim", Color("#70fad4") if self_pawn else (Color("#c4a4ef") if pawn.get("ai", false) else Color("#c6e0f3")))
	texture.material = material
	parent.add_child(texture)
	if not parent is Container:
		texture.set_anchors_and_offsets_preset(PRESET_FULL_RECT)


func _seat_marker(table: Dictionary, seat: String, occupant: Dictionary, positions: Dictionary) -> void:
	if not positions.has(seat):
		return
	var marker := VBoxContainer.new()
	marker.mouse_filter = MOUSE_FILTER_IGNORE
	map_nodes.add_child(marker)
	_pawn_portrait(marker, occupant, 28)
	var point: Dictionary = positions[seat]
	anchors["seat-%d-%s" % [int(table.id), seat]] = {"node": marker, "point": Vector2(point.x, point.y)}


func _add_portals() -> void:
	var to := "square" if area == "game-hall" else "game-hall"
	_portal_marker("portal-" + to, "返回广场" if area == "game-hall" else "前往游戏厅", map_info.gates[area], to, true)
	if area == "square":
		_portal_marker("portal-exit", "离开广场", map_info.gates.exit, "exit", false)
		for mode: String in PORTALS:
			_portal_marker("portal-" + mode, PORTALS[mode], map_info.entrances[mode], mode, false)


func _portal_marker(id: String, label: String, point: Dictionary, to: String, edge: bool) -> void:
	var marker := _button(map_nodes, "", _approach_portal.bind(to, point, label))
	marker.name = id
	marker.tooltip_text = game._message_text(label)
	_clear_marker_style(marker)
	if edge:
		var plate: TextureRect = game._picture(game._portrait("plaza-edge-exit"), TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
		marker.add_child(plate)
		plate.show_behind_parent = true
		plate.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
		plate.resized.connect(func() -> void: plate.pivot_offset = plate.size * 0.5)
		plate.rotation_degrees = 90 if to == "game-hall" else -90
	marker.draw.connect(_draw_portal_marker.bind(marker, to, game._message_text(label), edge))
	anchors[id] = {"node": marker, "point": Vector2(point.x, point.y), "kind": "edge" if edge else ("exit" if to == "exit" else "portal")}


func _clear_marker_style(marker: Button) -> void:
	for key in ["normal", "hover", "pressed", "disabled"]:
		marker.add_theme_stylebox_override(key, StyleBoxEmpty.new())
	marker.resized.connect(marker.queue_redraw)
	marker.mouse_entered.connect(marker.queue_redraw)
	marker.mouse_exited.connect(marker.queue_redraw)


func _marker_text(marker: Control, caption: String, y: float, pixels: int, ink: Color, plate := false) -> void:
	if caption.is_empty():
		return
	var font := ThemeDB.fallback_font
	var width := minf(marker.size.x, font.get_string_size(caption, HORIZONTAL_ALIGNMENT_LEFT, -1, pixels).x + 10)
	if plate:
		var background := StyleBoxFlat.new()
		background.bg_color = game.ui_theme.color("plaza_depth", Color("#101927"))
		background.set_corner_radius_all(4)
		marker.draw_style_box(background, Rect2((marker.size.x - width) * 0.5, y - pixels - 1, width, pixels + 5))
	marker.draw_string(font, Vector2(0, y), caption, HORIZONTAL_ALIGNMENT_CENTER, marker.size.x, pixels, ink)


func _marker_texture(role: String) -> Texture2D:
	return game._portrait("plaza-marker-%s-%s" % [game.ui_theme.selected.get("id", "sci-fi"), role])


func _draw_marker_icon(marker: Control, icon: String, center: Vector2, width: float, tint: Color) -> void:
	var texture: Texture2D = game._portrait("plaza-icon-" + icon)
	if texture:
		marker.draw_texture_rect(texture, Rect2(center - Vector2.ONE * width * 0.5, Vector2.ONE * width), false, tint)


func _draw_portal_marker(marker: Button, to: String, caption: String, edge: bool) -> void:
	if to == "exit":
		var rail: StyleBoxFlat = game._style(Color("#152b42"), game.ui_theme.color("plaza_rim", game.EDGE), 18, 1)
		marker.draw_style_box(rail, Rect2(Vector2(1, 1), marker.size - Vector2(2, 2)))
		_marker_text(marker, "↓  " + caption, marker.size.y * 0.5 + 6, 14, game.ui_theme.readable_ink(Color.WHITE, rail.bg_color))
		return
	if edge:
		var font := ThemeDB.fallback_font
		var pixels := clampi(roundi(map.size.x * 0.0115), 11, 15)
		var width := font.get_string_size(caption, HORIZONTAL_ALIGNMENT_LEFT, -1, pixels).x + 16
		var background := StyleBoxFlat.new()
		background.bg_color = Color("#48286c") if marker.is_hovered() or portal.get("to") == to else Color("#261b44")
		background.border_color = Color("#dcbcf7")
		background.set_border_width_all(1)
		background.set_corner_radius_all(6)
		marker.draw_style_box(background, Rect2((marker.size.x - width) * 0.5, marker.size.y - 24, width, 24))
		_marker_text(marker, caption, marker.size.y - 8, pixels, Color("#fff5ed"))
		return
	var rim: Color = game.ui_theme.color("plaza_rim", Color("#b9e8ff"))
	var center := marker.size * 0.5
	var texture := _marker_texture("portal")
	if texture:
		var bright := 1.16 if marker.is_hovered() or portal.get("to") == to else 1.0
		marker.draw_texture_rect(texture, Rect2(Vector2.ZERO, marker.size), false, Color(bright, bright, bright))
	var pixels := clampi(roundi(minf(marker.size.x * 0.19, map.size.y * 0.029)), 9, 16)
	_draw_marker_icon(marker, PORTAL_ICONS[to], center - Vector2(0, pixels * 0.72), clampf(marker.size.x * 0.30, 12, 28), rim)
	_marker_text(marker, caption, center.y + pixels * 1.25, pixels, Color.WHITE)


func _draw_table_marker(marker: Button, table: Dictionary, title: String, status: String, availability: String, occupied: Array[bool]) -> void:
	if marker.size.x <= 10.0 or marker.size.y <= 20.0:
		return
	var rim: Color = game.ui_theme.color("plaza_state_rim", Color("#b9e8ff"))
	var ink: Color = game.ui_theme.color("plaza_light", Color("#d9f3ff"))
	var tabletop: Color = game.ui_theme.color("plaza_depth", Color("#182c41"))
	var role := "table-game" if table.has("game") else "table"
	if availability == "可观战":
		rim = Color("#9af9d8")
		role = "table-watch"
	elif availability == "等人":
		rim = Color("#ffcf8f")
		role = "table-wait"
	var height := maxf(19, marker.size.y - 32)
	var plate := Rect2(0, 0, marker.size.x, height)
	var art := _marker_texture(role)
	if art:
		var bright := 1.13 if marker.is_hovered() or int(table.id) == table_id else 1.0
		marker.draw_texture_rect(art, Rect2(Vector2.ZERO, Vector2(plate.size.x, height * 80.0 / 69.0)), false, Color(bright, bright, bright))
	var game_id: String = table.get("game", "")
	if game_id in ["four-symbols", "bluff-cards"]:
		_marker_text(marker, "四" if game_id == "four-symbols" else "♠", plate.get_center().y + 6, 18, Color("#fff3d4"))
	else:
		var emblem := "spark" if table.has("game") else "deck"
		_draw_marker_icon(marker, emblem, plate.get_center(), clampf(height * 0.41, 11, 26), ink)
	var radius := clampf(map.size.x * 0.005, 2.5, 6)
	for index in range(occupied.size()):
		var angle := (float(index) + 0.5) * TAU / occupied.size()
		if table.get("game", "") == "round-table":
			angle = (float([0, 2, 4, 6, 8, 1, 3, 5, 7, 9][index]) + 0.5) * TAU / 10.0
		var point := plate.get_center() + Vector2.from_angle(angle) * plate.size * 0.48
		if table.get("game", "") != "round-table" and index < 4:
			point = plate.position + plate.size * [Vector2(0, 0.5), Vector2(1, 0.5), Vector2(0.28, 0), Vector2(0.72, 0)][index]
		marker.draw_circle(point + Vector2(0, 1.5), radius + 1.0, Color("#00000069"), true, -1, true)
		marker.draw_circle(point, radius, rim if occupied[index] else tabletop, true, -1, true)
		marker.draw_arc(point, radius, 0, TAU, 16, rim, 1.0, true)
	var title_size := clampi(roundi(map.size.x * 0.012), 9, 14)
	_marker_text(marker, title, height + title_size + 5, title_size, Color("#f8fbff"), true)
	_marker_text(marker, availability if not availability.is_empty() else status, height + title_size + 17, maxi(9, title_size - 3), rim.lightened(0.30), true)


func _approach_portal(to: String, point: Dictionary, label: String) -> void:
	if game.waiting or table_mode != "map" or game.plaza_battle_active:
		return
	selected_table.clear()
	_render_table_preview()
	portal = {"to": to, "point": Vector2(point.x, point.y)}
	message.text = "正在走向%s…" % game._message_text(label)
	_send({"command": "plaza-move", "point": point})


func _process(_delta: float) -> void:
	if not is_instance_valid(map) or not map.visible:
		return
	var now := Time.get_unix_time_from_system() * 1000.0
	if not portal.is_empty() and not game.waiting:
		var actor := _actor(str(latest.get("self", "")))
		var movement: Dictionary = actor.get("motion", {})
		if not movement.is_empty() and now >= float(movement.end) and Vector2(movement.to.x, movement.to.y).distance_to(portal.point) < 0.03:
			var to: String = portal.to
			portal.clear()
			message.text = ""
			match to:
				"square", "game-hall":
					_travel(to)
				"exit":
					menu.open("home")
				_:
					menu.open_plaza_portal("event" if to == "activity" else to)
	_position_markers(now)


func _position_markers(now: float) -> void:
	for mark: Dictionary in anchors.values():
		var node: Control = mark.node
		var point: Vector2 = mark.get("point", Vector2.ZERO)
		match mark.get("kind", ""):
			"table":
				var width := clampf(map.size.x * (0.083 if mark.dense else 0.12), 40.0 if mark.dense else 54.0, 114.0 if mark.dense else 164.0)
				var height := clampf(minf(map.size.x * (0.053 if mark.dense else 0.062), map.size.y * (0.085 if mark.dense else 0.095)),
					23.0 if mark.dense else 26.0, 58.0 if mark.dense else 72.0)
				node.size = Vector2(width, height + 32)
			"portal", "edge":
				if mark.kind == "edge":
					var diameter := clampf(minf(map.size.x * 0.12, map.size.y * 0.24), 58.0, 200.0)
					node.size = Vector2(diameter, diameter)
				else:
					var diameter := clampf(minf(map.size.x * 0.087, map.size.y * 0.13), 34.0, 108.0)
					node.size = Vector2(diameter, diameter / 0.95)
			"exit":
				node.size = Vector2(clampf(map.size.x * 0.16, 130, 220), 34)
		if mark.has("motion"):
			var motion: Dictionary = mark.motion
			var fade := clampf((now - float(motion.start)) / maxf(1, float(motion.end) - float(motion.start)), 0.0, 1.0)
			point = Vector2(motion.from.x, motion.from.y).lerp(Vector2(motion.to.x, motion.to.y), smoothstep(0.0, 1.0, fade))
		var anchor := node.size * 0.5
		if mark.get("kind") == "table":
			anchor.y -= 16.0
		node.position = point * map.size - anchor
		if not mark.has("motion"):
			node.position = node.position.clamp(Vector2.ZERO, (map.size - node.size).max(Vector2.ZERO))
		if mark.get("kind") == "exit":
			node.position.y = maxf(0, map.size.y - node.size.y - 12)


func _approach(table: Dictionary, title: String) -> void:
	if table_mode != "map" or game.plaza_battle_active or not pending_bet.is_empty():
		return
	portal.clear()
	watching_room = ""
	pending_watch.clear()
	table_id = int(table.id)
	selected_table = table.duplicate()
	selected_table["_title"] = title
	dock_minimized = false
	_render_table_preview()
	_send({"command": "plaza-approach-table", "table": table_id})


func _position_window(wide: bool) -> void:
	wide_window = wide
	dock_header.visible = not wide
	dock_contents.visible = wide or not dock_minimized
	var available: Vector2 = window_slot.get_parent().size
	var width := clampf(available.x - 24, 0.0, 1040.0 if wide else 390.0)
	var content_height := clampf(controls.get_combined_minimum_size().y + 28.0, 180.0, 510.0)
	var height := clampf(available.y - 24, 0.0, 780.0 if wide else (52.0 if dock_minimized else content_height + 36.0))
	window_slot.set_anchors_preset(PRESET_CENTER if wide else PRESET_BOTTOM_RIGHT)
	window_slot.offset_left = -width / 2.0 if wide else -width - 12.0
	window_slot.offset_right = width / 2.0 if wide else -12.0
	window_slot.offset_top = -height / 2.0 if wide else -height - 12.0
	window_slot.offset_bottom = height / 2.0 if wide else -12.0


func _render_table_preview() -> void:
	window_slot.visible = not selected_table.is_empty()
	if selected_table.is_empty():
		if preview_structure != "empty":
			game._clear(controls)
			_text(controls, "点击地图移动，或点击一张桌子走过去。")
			preview_structure = "empty"
		return
	_position_window(false)
	var current: Dictionary = selected_table
	for table: Dictionary in latest.get("tables", []):
		if int(table.id) == table_id:
			current = table
			break
	var betting: Dictionary = current.get("match", {}).duplicate()
	if is_instance_valid(wager_countdown):
		wager_countdown.text = _wager_time(betting)
	betting.erase("secondsToClose")
	var stable := current.duplicate()
	if betting.has("players"):
		_refresh_seat_stats(betting.players)
		betting.players = true
	betting.erase("round")
	stable.match = betting
	var signature := JSON.stringify([stable, coins, latest.get("own", {}), latest.get("ownGameTable", -1)])
	if signature == preview_structure:
		return
	preview_structure = signature
	var draft_amount := wager_amount.text if is_instance_valid(wager_amount) and wager_amount.get_meta("room") == betting.get("room") else ""
	var draft_side := wager_side.selected if is_instance_valid(wager_side) and wager_side.get_meta("room") == betting.get("room") else 0
	var editing_amount := is_instance_valid(wager_amount) and wager_amount.has_focus()
	var caret := wager_amount.caret_column if editing_amount else 0
	game._clear(controls)
	wager_amount = null
	wager_side = null
	wager_countdown = null
	var own: Dictionary = latest.get("own", {})
	var at_table := int(own.get("table", -1)) == table_id
	var caption: String = selected_table.get("_title", "桌席")
	dock_title.text = caption + (" · 对战准备" if at_table else (" · 对局中" if current.get("playing", false) else ""))
	dock_title.tooltip_text = dock_title.text
	_update_dock_button()
	if current.has("game"):
		_text(controls, GAME_NAMES[current.game])
		var members: Array = current.get("gameSeats", []).filter(func(item): return item != null)
		_text(controls, "已入座 %d / %d" % [members.size(), int(current.get("gameCapacity", 4))])
		for member: Dictionary in members:
			_text(controls, member.name)
		if latest.get("ownGameTable", -1) == table_id:
			_button(controls, "回到桌席", _table.bind("resume", {}))
			_button(controls, "投降并离桌", _table.bind("surrender", {}))
		else:
			_button(controls, "入座", _table.bind("join", {}))
		if current.get("playing", false):
			_button(controls, "观战", _table.bind("watch", {}))
	else:
		_battle_seats(current, at_table)
		if at_table:
			var own_seat: String = own.seat
			var local: Dictionary = current.seats.get(own_seat, {})
			if local.get("arriving", false):
				_button(controls, "取消入座", _send.bind({"command": "stand"}))
				return
			if latest.own.has("ticket") or current.has("teamRoom"):
				_button(controls, "回到对局", game._open_plaza_battle.bind(false, current.get("teamRoom", ""), current.has("teamRoom")))
				return
			var ready: bool = local.get("ready", false)
			var mode: String = current.get("mode", "classic")
			var rewards: Dictionary = map_info.get("matchRewards", {})
			var gold: Dictionary = rewards.get("plazaArena" if mode == "arena" else ("plazaActivity" if mode == "activity" else "plaza"), {})
			if not gold.is_empty():
				_text(controls, "对局金币 · 胜 %d / 负 %d / 平 %d" % [int(gold.win), int(gold.loss), int(gold.draw)], 13, game.MUTED)
			if current.get("mode", "classic") == "classic" and not playable_decks.is_empty():
				_text(controls, "出战套牌", 13, game.MUTED)
				_select_deck(controls, ready)
			elif current.get("mode", "classic") != "classic":
				_text(controls, "禁选环节临时构筑" if current.mode == "arena" else "活动自动分配套牌", 13, game.MUTED)
			var opponent: Dictionary = current.get("seats", {}).get("p2" if own_seat == "p1" else "p1", {})
			var commands := HFlowContainer.new()
			controls.add_child(commands)
			_button(commands, "取消准备" if ready else "准备", func() -> void:
				awaiting_admission = not ready
				_send({"command": "unprepare" if ready else "prepare", "deckId": chosen_deck if not chosen_deck.is_empty() else "native-sample"}))
			_button(commands, "起立", func() -> void:
				awaiting_admission = false
				_send({"command": "stand"}))
			if opponent.is_empty() and not current.get("team", false):
				_guest_picker(controls)
			if opponent.has("guestId") and current.get("mode", "classic") == "classic":
				_button(commands, "取消邀请" if opponent.get("arriving", false) else "请离人机",
					_send.bind({"command": "plaza-cancel-invite"}))
				_button(controls, "让人机改用所选套牌 · 50 金币", func() -> void:
					if not chosen_deck.is_empty():
						_send({"command": "plaza-change-guest-deck", "guestId": opponent.guestId, "deckId": chosen_deck}))
		elif current.has("match"):
			_render_wager(current, draft_amount, draft_side)
			if editing_amount and is_instance_valid(wager_amount) and wager_amount.editable:
				wager_amount.grab_focus()
				wager_amount.caret_column = caret
		elif current.has("teamRoom"):
			_button(controls, "观战", _begin_watch.bind(current.teamRoom, true))


func _begin_watch(room: String, team: bool) -> void:
	pending_watch = {"room": room, "team": team}
	_dispatch_pending()


func _dispatch_pending() -> bool:
	if game.waiting or game.plaza_battle_active:
		return false
	if not pending_bet.is_empty():
		_send({"command": "bet", "room": pending_bet.room, "side": pending_bet.side, "amount": pending_bet.amount})
		return true
	if pending_watch.is_empty():
		return false
	var room: String = pending_watch.room
	var team: bool = pending_watch.team
	pending_watch = {}
	if team:
		game._open_plaza_battle(true, room, true)
	else:
		watching_room = room
		message.text = game._message_text("正在走向牌桌…")
		_send({"command": "plaza-approach-watch", "room": room})
	return true


func _toggle_dock() -> void:
	dock_minimized = not dock_minimized
	_update_dock_button()
	_position_window(false)


func _update_dock_button() -> void:
	dock_toggle.text = "+" if dock_minimized else "−"
	dock_toggle.tooltip_text = game._message_text("展开牌桌详情" if dock_minimized else "最小化牌桌详情")


func _wager_time(match_state: Dictionary) -> String:
	if match_state.get("open", false):
		if match_state.has("secondsToClose"):
			return game._message_text("下注剩余 %d 秒") % int(match_state.secondsToClose)
		return game._message_text("下注开放 · 第四次回合结束后收盘")
	return game._message_text("已收盘")


func _wager_name(table: Dictionary, seat: String) -> String:
	if table.get("team", false):
		return game._message_text("A 队" if seat == "p1" else "B 队")
	return table.get("seats", {}).get(seat, {}).get("name", seat.to_upper())


func _render_wager(table: Dictionary, draft_amount: String, draft_side: int) -> void:
	var match_state: Dictionary = table.match
	var own: Dictionary = match_state.get("own", {})
	var room: String = match_state.room
	var team: bool = table.has("teamRoom")
	var watch_room: String = table.get("teamRoom", room)
	wager_countdown = _text(controls, _wager_time(match_state), 13, game.GOLD)
	if not own.is_empty():
		_text(controls, game._message_text("已为 %s 下注 %d 金币") % [_wager_name(table, own.side), int(own.amount)], 14)
	if match_state.open:
		_text(controls, game._message_text("当前余额 · %d 金币") % coins, 13)
		wager_side = OptionButton.new()
		wager_side.name = "PlazaWagerSide"
		wager_side.set_meta("room", room)
		for seat in ["p1", "p2"]:
			wager_side.add_item(game._message_text("%s · 已下注 %d") % [_wager_name(table, seat), int(match_state.totals.get(seat, 0))])
		wager_side.select(1 if own.get("side") == "p2" else (0 if own.has("side") else maxi(0, draft_side)))
		wager_side.disabled = not own.is_empty() or not pending_bet.is_empty()
		controls.add_child(wager_side)
		var input := LineEdit.new()
		wager_amount = input
		input.name = "PlazaWagerAmount"
		input.set_meta("room", room)
		input.placeholder_text = game._message_text("下注金额")
		input.text = draft_amount
		input.max_length = 12
		input.editable = coins > 0 and pending_bet.is_empty()
		controls.add_child(input)
		var button := _button(controls, "确认下注并观战" if own.is_empty() else "追加下注并观战",
			func() -> void: _submit_bet(room, watch_room, team))
		button.name = "PlazaWagerSubmit"
		var refresh := func(amount: String) -> void:
			button.disabled = not pending_bet.is_empty() or not amount.is_valid_int() or int(amount) < 1 or int(amount) > coins
		input.text_changed.connect(refresh)
		input.text_submitted.connect(func(_value: String) -> void:
			if not button.disabled:
				button.pressed.emit())
		refresh.call(input.text)
		if coins == 0:
			_text(controls, "金币不足，收盘后仍可观战。", 13, game.MUTED)
	var watch := _button(controls, "下注后可观战" if match_state.open and own.is_empty() else "观战", _begin_watch.bind(watch_room, team))
	watch.disabled = match_state.open and own.is_empty()


func _submit_bet(room: String, watch_room: String, team: bool) -> void:
	var amount := wager_amount.text.strip_edges()
	if not pending_bet.is_empty() or not amount.is_valid_int() or int(amount) < 1 or int(amount) > coins:
		return
	pending_bet = {"room": room, "side": "p2" if wager_side.selected == 1 else "p1", "amount": int(amount),
		"watch_room": watch_room, "team": team}
	wager_amount.editable = false
	wager_side.disabled = true
	var submit: Button = controls.find_child("PlazaWagerSubmit", true, false)
	submit.disabled = true
	message.text = game._message_text("正在提交下注…")
	_dispatch_pending()


func _battle_seats(table: Dictionary, at_table: bool) -> void:
	var occupants: Dictionary = table.get("seats", {})
	for seat: String in (["p1", "p2", "p3", "p4"] if table.get("team", false) else ["p1", "p2"]):
		var panel: PanelContainer = game._panel(controls, Color("#162a40"), game.EDGE, 7)
		var row := HBoxContainer.new()
		panel.add_child(row)
		var occupant: Dictionary = occupants.get(seat, {})
		if not occupant.is_empty():
			_pawn_portrait(row, occupant, 32, at_table and latest.own.seat == seat)
		var details := VBoxContainer.new()
		details.size_flags_horizontal = SIZE_EXPAND_FILL
		row.add_child(details)
		var tag: String = {"p1": "A1", "p2": "B1", "p3": "A2", "p4": "B2"}[seat] if table.get("team", false) else ("左席" if seat == "p1" else "右席")
		_text(details, tag, 12)
		_text(details, str(occupant.get("name", "等待入座")), 14)
		var stats: Dictionary = table.get("match", {}).get("players", {}).get(seat, {})
		if not stats.is_empty():
			_seat_status(row, _seat_stats(stats)).name = "PlazaSeatStats_" + seat
		elif not occupant.is_empty():
			_seat_status(row, "正在入座" if occupant.get("arriving", false) else ("已准备" if occupant.get("ready", false) else "未准备"))
		elif not at_table and not table.get("playing", false) and not table.get("locked", false) and not table.get("ai", false):
			var sit := _button(row, "坐下", _send.bind({"command": "sit", "table": table_id, "seat": seat}))
			sit.disabled = latest.has("own") or latest.has("ownGameTable")


func _refresh_seat_stats(players: Dictionary) -> void:
	for seat: String in players:
		var line: Label = controls.find_child("PlazaSeatStats_" + seat, true, false)
		if is_instance_valid(line):
			line.text = _seat_stats(players[seat])


func _seat_stats(stats: Dictionary) -> String:
	return game._message_text("生命 %d · 牌堆 %d") % [int(stats.hp), int(stats.deck)]


func _seat_status(parent: Control, text: String) -> Label:
	var status := _text(parent, text, 12, game.MUTED)
	status.autowrap_mode = TextServer.AUTOWRAP_OFF
	status.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return status


func _guest_picker(parent: Container) -> void:
	var row := HBoxContainer.new()
	parent.add_child(row)
	var chooser := OptionButton.new()
	chooser.size_flags_horizontal = SIZE_EXPAND_FILL
	row.add_child(chooser)
	chooser.add_item("任意可用人机")
	chooser.set_item_metadata(0, "")
	for actor: Dictionary in latest.get("actors", []):
		if actor.get("ai", false) and actor.get("available", false) and actor.get("area", "square") == "square":
			chooser.add_item(actor.name)
			chooser.set_item_metadata(chooser.item_count - 1, actor.id)
	_button(row, "邀请人机", func() -> void:
		var actor: String = chooser.get_selected_metadata()
		var request := {"command": "plaza-invite"}
		if not actor.is_empty():
			request.actorId = actor
		_send(request))


func _select_deck(parent: Container, locked := false) -> void:
	var picker := OptionButton.new()
	picker.disabled = locked
	parent.add_child(picker)
	picker.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if chosen_deck.is_empty() and menu.page_name == "online-plaza":
		chosen_deck = game.online_preferred_deck
	for deck: Dictionary in playable_decks:
		picker.add_item(deck.name)
		picker.set_item_metadata(picker.item_count - 1, deck.id)
		if deck.id == chosen_deck:
			picker.select(picker.item_count - 1)
	if picker.item_count > 0:
		chosen_deck = str(picker.get_selected_metadata())
	picker.item_selected.connect(func(_index: int) -> void: chosen_deck = picker.get_selected_metadata())


func show_battle_loading(view: Dictionary) -> void:
	_position_window(true)
	window_slot.show()
	var draft_key: Dictionary = view.get("draft", {}).duplicate()
	draft_key.erase("serverTime")
	var key := JSON.stringify([view.get("revision"), draft_key, view.get("loading"), view.get("spectatorDraft"), view.get("intro"), view.get("followWaiting")])
	if draft_frame == key:
		return
	draft_frame = key
	game._clear(controls)
	var exit_caption := "停止追踪观战" if view.get("following", false) else "返回广场"
	if view.has("draft"):
		_show_draft(view)
	elif view.has("spectatorDraft"):
		_text(controls, "传统模式 · 观战构筑", 18)
		for player: Dictionary in view.spectatorDraft:
			_text(controls, "%s · %s" % [player.name, " / ".join(player.units) if not player.units.is_empty() else "等待选取随从"])
		_button(controls, exit_caption, game._close_plaza_battle)
	else:
		var intro: Dictionary = view.get("intro", {})
		if not intro.is_empty():
			_text(controls, "%s  对阵  %s" % [intro.self.name, intro.opponent.name], 19)
		var wait: String = view.get("followWaiting", "")
		_text(controls, "等待好友开始下一场对局" if wait == "match" else "请在广场下注后观战" if wait == "wager" else "正在准备对局…")
		_button(controls, exit_caption, game._close_plaza_battle)


func _show_draft(view: Dictionary) -> void:
	var draft: Dictionary = view.draft
	var header := HBoxContainer.new()
	controls.add_child(header)
	_text(header, "传统模式 · 禁牌与选牌", 18).size_flags_horizontal = SIZE_EXPAND_FILL
	_button(header, "返回广场", game._close_plaza_battle)
	var wait_ms := maxf(0, float(draft.get("revealUntil", 0)) - float(view.get("serverTime", 0)))
	_reels(view.get("packs", draft.packs), wait_ms / 1000.0, view)
	var stage: String = draft.action
	var allowed: bool = wait_ms <= 0.0 and (stage == "card" or draft.get("actor", "") == view.draftSeat)
	if wait_ms > 0.0:
		_text(controls, "正在抽取卡包…")
	elif not allowed or (stage == "card" and draft.offers.is_empty()):
		_text(controls, "等待对手选择")
	else:
		_text(controls, {"ban": "轮到你禁用随从", "pick": "轮到你选择随从", "card": "选择一张游戏牌"}.get(stage, ""))
	var units: Array = draft.units.get(view.draftSeat, [])
	if stage == "card" and units.size() == 3:
		_text(controls, "安排随从站位")
		for index in range(units.size()):
			var row := HFlowContainer.new()
			controls.add_child(row)
			var unit: Dictionary = game.plaza_catalog.get(units[index], {})
			_text(row, unit.get("name", units[index]))
			for offset in [-1, 1]:
				if index + offset in range(units.size()):
					var order := units.duplicate()
					order[index] = units[index + offset]
					order[index + offset] = units[index]
					_button(row, "←" if offset < 0 else "→", game._plaza_draft.bind({"kind": "order", "units": order})).disabled = not allowed
	var pool := HFlowContainer.new()
	pool.name = "ArenaPublicPool"
	pool.add_theme_constant_override("h_separation", 6)
	pool.add_theme_constant_override("v_separation", 6)
	controls.add_child(pool)
	var options: Array = draft.offers if stage == "card" else draft.pool
	for id: String in options:
		var item: Dictionary = game.plaza_catalog.get(id, {})
		var banned: bool = stage != "card" and id in draft.banned
		var picked: bool = stage != "card" and draft.units.values().any(func(lineup: Array) -> bool: return id in lineup)
		var card := _button(pool, "", game._plaza_draft.bind({"kind": stage, "step": draft.step, "id": id}))
		card.disabled = not allowed or banned or picked
		card.custom_minimum_size = Vector2(102, 102)
		card.tooltip_text = "%s\n%s" % [item.get("name", id), item.get("description", "")]
		var face := VBoxContainer.new()
		face.mouse_filter = MOUSE_FILTER_IGNORE
		card.add_child(face)
		face.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 5)
		var artwork: Control = game._card_surface(game._portrait(id), game.EDGE, false, true)
		artwork.custom_minimum_size = Vector2(55, 55)
		artwork.size_flags_horizontal = SIZE_SHRINK_CENTER
		artwork.modulate.a = 0.54 if banned else 1.0
		face.add_child(artwork)
		var title := _text(face, item.get("name", id), 12)
		title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		title.autowrap_mode = TextServer.AUTOWRAP_OFF
		title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		var result := _text(face, "已禁用" if banned else "已选取" if picked else "", 11, game.MUTED)
		result.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER


func _reels(packs: Array, seconds: float, frame: Dictionary) -> void:
	var reels := ArenaPackReels.new()
	reels.name = "ArenaPackReels"
	controls.add_child(reels)
	reels.setup(game, packs, seconds, not game.reduce_motion)
	if seconds <= 0.0:
		reels.set_process(false)
		return
	reels.finished.connect(func() -> void:
		var revealed := frame.duplicate()
		revealed.serverTime = frame.draft.revealUntil
		draft_frame = ""
		show_battle_loading(revealed))


func _render_game() -> void:
	_position_window(true)
	window_slot.show()
	preview_structure = ""
	game._clear(controls)
	var head := HBoxContainer.new()
	controls.add_child(head)
	var heading := _text(head, GAME_NAMES.get(table_view.game, "游戏桌"), 23)
	heading.size_flags_horizontal = SIZE_EXPAND_FILL
	_button(head, "返回地图", _table.bind("leave-watch" if table_view.seat < 0 else "leave", {}))
	var state: Dictionary = table_view.get("state", {})
	_player_seats(state)
	if state.is_empty() or state.phase == "finished":
		if table_view.host:
			if table_view.game == "round-table":
				_round_setup()
			_button(controls, "开局" if state.is_empty() else "再来一局", _table.bind("start", {}))
			_button(controls, "邀请人机", _table.bind("invite", {}))
	if state.is_empty():
		return
	match table_view.game:
		"round-table": _round_table(state)
		"bluff-cards": _bluff(state)
		"four-symbols": _four_symbols(state)
		"harbor-signals": _harbor(state)


func _player_seats(state: Dictionary) -> void:
	var members: Array = table_view.members
	var seats := GridContainer.new()
	seats.name = "PlazaPlayerSeats"
	seats.columns = mini(5, members.size())
	seats.add_theme_constant_override("h_separation", 8)
	seats.add_theme_constant_override("v_separation", 8)
	controls.add_child(seats)
	for index in range(members.size()):
		var actor: Variant = members[index]
		var acting := int(state.get("actor", -1)) == index
		var player: PanelContainer = game._panel(seats, Color("#233850") if actor != null else Color("#11243a"),
			game.GOLD if acting else game.EDGE, 7)
		player.size_flags_horizontal = SIZE_EXPAND_FILL
		var column := VBoxContainer.new()
		column.alignment = BoxContainer.ALIGNMENT_CENTER
		player.add_child(column)
		if actor is Dictionary:
			_pawn_portrait(column, actor, 38)
		var name := _text(column, _name(index) if actor != null else "空位", 14)
		name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		name.autowrap_mode = TextServer.AUTOWRAP_OFF
		name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		if index == int(table_view.seat):
			var own := _text(column, "你", 12)
			own.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER


func _show_assassination(seat: int) -> void:
	if game.reduce_motion or seat < 0 or seat >= table_view.members.size():
		return
	var member: Variant = table_view.members[seat]
	if member == null:
		return
	var portrait: TextureRect = game._picture(game._portrait("skin-" + str(member.skin)), TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	portrait.custom_minimum_size = Vector2(130, 130)
	var stage := PanelContainer.new()
	stage.mouse_filter = MOUSE_FILTER_IGNORE
	stage.add_theme_stylebox_override("panel", game._style(Color("#412331"), game.RED, 10, 2, 8))
	add_child(stage)
	stage.top_level = true
	stage.position = get_global_rect().get_center() - Vector2(75, 75)
	stage.add_child(portrait)
	var strike := ColorRect.new()
	strike.color = Color("#ffc9c6")
	strike.mouse_filter = MOUSE_FILTER_IGNORE
	strike.size = Vector2(164, 6)
	strike.rotation_degrees = -35
	stage.add_child(strike)
	strike.position = Vector2(4, 102)
	game._play_sound("impact", 1.0, 1)
	var fall := stage.create_tween().set_parallel(true)
	fall.tween_property(stage, "rotation_degrees", -58.0, 0.65).set_delay(0.21)
	fall.tween_property(stage, "position:y", stage.position.y + 110.0, 0.75).set_delay(0.23)
	fall.tween_property(strike, "modulate:a", 0.0, 0.28)
	fall.tween_property(stage, "modulate:a", 0.0, 0.37).set_delay(0.5)
	fall.finished.connect(stage.queue_free)


func _name(seat: int) -> String:
	var member: Variant = table_view.members[seat] if seat >= 0 and seat < table_view.members.size() else null
	return str(member.name) if member is Dictionary else "%d 号座" % (seat + 1)


func _round_setup() -> void:
	var setup: Dictionary = table_view.get("roundTableSetup", {})
	start_size = int(setup.get("size", start_size))
	optional_roles.assign(setup.get("optional", optional_roles))
	lake = setup.get("lake", lake)
	var count := OptionButton.new()
	for value in range(5, 11):
		count.add_item("%d 人" % value)
	count.select(start_size - 5)
	count.item_selected.connect(func(index: int) -> void:
		start_size = index + 5
		if start_size < 8:
			lake = false
		if start_size < 7:
			optional_roles.clear()
		_save_round_setup())
	controls.add_child(count)
	for id in ["mordred", "oberon", "lancelot", "lake"]:
		var check := CheckBox.new()
		check.text = "湖中仙女" if id == "lake" else roles[id].name
		check.button_pressed = lake if id == "lake" else id in optional_roles
		check.disabled = start_size < (8 if id == "lake" else 7)
		check.toggled.connect(func(value: bool) -> void:
			if id == "lake":
				lake = value
			elif value:
				optional_roles.append(id)
			else:
				optional_roles.erase(id)
			_save_round_setup())
		controls.add_child(check)


func _save_round_setup() -> void:
	_table("round-table-setup", {"setup": {"size": start_size, "optional": optional_roles, "lake": lake}})


func _round_table(state: Dictionary) -> void:
	_text(controls, "远征 %d / 5 · 王庭 %d : %d 暗盟" % [int(state.round) + 1, int(state.score.crown), int(state.score.shadow)], 16)
	if state.has("role"):
		var role: Dictionary = roles[state.role]
		_text(controls, "%s · %s\n%s" % [role.name, SIDE_NAMES.get(state.side, state.side), role.ability])
		if not state.get("contacts", []).is_empty():
			_text(controls, "线索 · " + "、".join(state.contacts.map(func(seat: float) -> String: return _name(int(seat)))))
	if state.has("result"):
		_text(controls, SIDE_NAMES.get(state.result.winner, state.result.winner) + "获胜")
		for seat in range(state.result.roles.size()):
			_text(controls, "%s · %s" % [_name(seat), roles[state.result.roles[seat]].name])
		return
	var stage: String = state.stage
	_text(controls, {"nominate": "提名远征队伍", "vote": "表决是否出发", "expedition": "选择远征指令",
		"mark": "指定刺杀目标", "inspect": "湖中仙女查验", "allegiance": "决定阵营"}.get(stage, stage))
	var crew: Array = state.get("crew", [])
	if not crew.is_empty():
		_text(controls, "队员 · " + "、".join(crew.map(func(seat: float) -> String: return _name(int(seat)))))
	if state.get("actor", -1) == table_view.seat and table_view.seat >= 0:
		match stage:
			"nominate":
				_seat_selection(range(table_view.members.size()), int(state.crewSize))
				_button(controls, "提交队伍", func() -> void:
					if selected_choices.size() == int(state.crewSize):
						_move({"kind": "round-table", "move": "nominate", "crew": selected_choices.duplicate()}))
			"vote":
				_round_move("赞成", {"move": "vote", "approve": true})
				_round_move("反对", {"move": "vote", "approve": false})
			"expedition":
				_round_move("推进", {"move": "expedition", "order": "advance"})
				if state.get("side", "") == "shadow":
					_round_move("破坏", {"move": "expedition", "order": "sabotage"})
			"mark", "inspect":
				for seat in state.get("privateTargets", []):
					_round_move(_name(int(seat)), {"move": stage, "target": seat})
				if stage == "mark":
					_round_move("跳过", {"move": "mark", "target": null})
			"allegiance":
				_round_move("留在王庭", {"move": "allegiance", "betray": false})
				_round_move("加入暗盟", {"move": "allegiance", "betray": true})
	for expedition: Dictionary in state.expeditions:
		_text(controls, "远征 %d · %s获胜" % [int(expedition.round) + 1, SIDE_NAMES.get(expedition.side, expedition.side)])


func _seat_selection(seats: Array, limit: int) -> void:
	for seat in seats:
		var check := CheckBox.new()
		check.text = _name(int(seat))
		check.button_pressed = seat in selected_choices
		check.toggled.connect(func(value: bool) -> void:
			if value and selected_choices.size() < limit:
				selected_choices.append(seat)
			elif not value:
				selected_choices.erase(seat)
			else:
				check.set_pressed_no_signal(false))
		controls.add_child(check)


func _round_move(caption: String, payload: Dictionary) -> void:
	payload.kind = "round-table"
	_button(controls, caption, _move.bind(payload))


func _bluff(state: Dictionary) -> void:
	_text(controls, "第 %d 轮 · 指定「%s」 · 已扣 %d 张" % [int(state.round), state.suit, int(state.pile)])
	for index in range(state.scores.size()):
		_text(controls, "%s · %d 张手牌 · %d 分" % [_name(index), int(state.counts[index]), int(state.scores[index])])
	if state.has("claim"):
		_text(controls, "%s 声称扣下 %d 张「%s」" % [_name(int(state.claim.seat)), int(state.claim.count), state.suit])
	if state.has("result"):
		_text(controls, "本轮得分 · " + _name(int(state.result.winner)))
		if table_view.host and state.phase == "result":
			_button(controls, "发下一轮", _move.bind({"kind": "next"}))
		return
	if state.get("actor", -1) != table_view.seat:
		return
	if state.has("claim"):
		_button(controls, "质疑", _move.bind({"kind": "bluff", "move": "challenge"}))
		if state.claim.closes:
			_button(controls, "接受", _move.bind({"kind": "bluff", "move": "accept"}))
			return
	for card: Dictionary in state.cards:
		var check := CheckBox.new()
		check.text = card.suit
		check.button_pressed = card.id in selected_choices
		check.toggled.connect(func(value: bool) -> void:
			if value and selected_choices.size() < 3:
				selected_choices.append(card.id)
			elif not value:
				selected_choices.erase(card.id)
			else:
				check.set_pressed_no_signal(false))
		controls.add_child(check)
	_button(controls, "扣下所选牌", func() -> void:
		if not selected_choices.is_empty():
			_move({"kind": "bluff", "move": "play", "cards": selected_choices.duplicate()}))


func _symbol(card: Variant) -> String:
	return "背面" if card == null else "%s%s" % [["绿", "白", "红", "黑"][int(card.color)], str(card.rank)]


func _four_symbols(state: Dictionary) -> void:
	_text(controls, "第 %d 轮 · 牌堆 %d" % [int(state.round), int(state.remaining)])
	_text(controls, "分数 · " + "  /  ".join(state.scores.map(func(score: float) -> String: return str(int(score)))))
	if state.has("result"):
		_text(controls, "本轮结算 · " + str(int(state.result.total)))
		if table_view.host and state.phase == "result":
			_button(controls, "下一轮", _move.bind({"kind": "next"}))
	var own: int = int(table_view.seat)
	if own < 0:
		return
	var turn: bool = state.get("actor", -1) == own
	if state.has("draw"):
		_text(controls, "摸到 " + _symbol(state.draw))
	for slot in range(state.hands[own].size()):
		var cell: Dictionary = state.hands[own][slot]
		var row := HFlowContainer.new()
		controls.add_child(row)
		_text(row, _symbol(cell.card) + " · ")
		if state.phase == "turn":
			_button(row, "查看", _move.bind({"kind": "reveal", "slot": slot}))
			_button(row, "换牌", _move.bind({"kind": "place", "slot": slot, "direct": false})).disabled = not turn
			_button(row, "打出摸牌", _move.bind({"kind": "place", "slot": slot, "direct": true})).disabled = not turn
	if turn and state.phase in ["claim", "win"]:
		for claim: Dictionary in state.claims:
			_button(controls, "从第 %d 位接牌" % (int(claim.slot) + 1), _move.bind({"kind": "claim", "slot": claim.slot}))
		if state.canWin:
			_button(controls, "确认和牌", _move.bind({"kind": "win"}))
		_button(controls, "跳过", _move.bind({"kind": "pass"}))


func _harbor(state: Dictionary) -> void:
	_text(controls, "第 %d 轮 · 信标能量 %d" % [int(state.round), int(state.charge)])
	if state.has("role"):
		_text(controls, "身份 · " + SIDE_NAMES.get(state.role, "守灯人"))
	if state.has("result"):
		_text(controls, SIDE_NAMES.get(state.result.winner, state.result.winner) + "获胜")
		return
	if state.get("actor", -1) != table_view.seat:
		return
	var stage: String = state.stage
	if stage == "operate":
		for order in (["repair", "watch", "sabotage"] if state.role == "infiltrator" else ["repair", "watch"]):
			_button(controls, {"repair": "充能", "watch": "戒备", "sabotage": "破坏"}[order],
				_move.bind({"kind": "harbor", "move": "operate", "order": order}))
	else:
		for index in range(table_view.members.size()):
			if index != table_view.seat:
				_button(controls, _name(index), _move.bind({"kind": "harbor", "move": "partner" if stage == "nominate" else "accuse", "seat": index}))
