extends Control

signal selected(id: String)
signal moved(id: String, position_data: Dictionary)

var game: Control
var levels: Array
var protected_ids: Array
var route_view: bool
var selected_id: String
var drag_level := ""
var drag_from := Vector2.ZERO
var drag_at := Vector2.ZERO
var tiles: Dictionary = {}
var frame: Control


func setup(controller: Control, entries: Array, locks: Array, route: bool, active: String) -> void:
	game = controller
	levels = entries
	protected_ids = locks
	route_view = route
	selected_id = active
	custom_minimum_size = Vector2(560, 370)
	if route_view:
		var rows := VBoxContainer.new()
		var scroll: ScrollContainer = game._scroll(self, rows)
		scroll.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 8)
		var grid := HFlowContainer.new()
		rows.add_child(grid)
		for level: Dictionary in levels:
			_add_tile(grid, level)
	else:
		frame = Control.new()
		frame.mouse_filter = MOUSE_FILTER_IGNORE
		add_child(frame)
		frame.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 18)
		frame.resized.connect(_arrange)
		frame.draw.connect(_draw_links)
		for level: Dictionary in levels:
			var tile := _add_tile(frame, level)
			tile.gui_input.connect(_handle_tile.bind(level.id))
		_arrange.call_deferred()


func _add_tile(parent: Control, level: Dictionary) -> Button:
	var title := "%s %s" % [str(level.number), str(level.title)]
	var tile: Button = game._button(title if route_view else "")
	tile.custom_minimum_size = Vector2(148, 42) if route_view else Vector2(38, 38)
	tile.tooltip_text = title + (" · 作者锁定" if level.id in protected_ids else "")
	tile.icon = game._portrait("skin-" + str(level.opponentSkin))
	tile.expand_icon = true
	if not route_view:
		tile.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		if not tile.icon:
			tile.text = str(level.number)
	parent.add_child(tile)
	tiles[level.id] = tile
	if level.id == selected_id:
		tile.add_theme_stylebox_override("normal", game._style(Color("#1a3b52"), game.GOLD))
	if route_view:
		tile.pressed.connect(func() -> void: selected.emit(level.id))
	return tile


func _map_span() -> Vector2:
	return (frame.size - Vector2.ONE * 40.0).max(Vector2.ONE)


func _arrange() -> void:
	var span := _map_span()
	for level: Dictionary in levels:
		var point := Vector2(level.position.x, level.position.y).clamp(Vector2.ZERO, Vector2.ONE * 100.0)
		var tile := tiles[level.id] as Button
		tile.size = tile.custom_minimum_size
		tile.position = span * point / 100.0 if drag_level != level.id else (drag_at - tile.size * 0.5).clamp(Vector2.ZERO, span)
	frame.queue_redraw()


func _draw_links() -> void:
	for level: Dictionary in levels:
		var before := tiles.get(level.get("prerequisiteId", "")) as Button
		var after := tiles[level.id] as Button
		if before:
			frame.draw_line(before.position + before.size * 0.5, after.position + after.size * 0.5, game.EDGE, 2.0, true)


func _handle_tile(event: InputEvent, id: String) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			drag_level = id
			drag_from = frame.get_local_mouse_position()
			drag_at = drag_from
		elif drag_level == id:
			drag_level = ""
			if id in protected_ids or drag_from.distance_to(drag_at) < 5.0:
				selected.emit(id)
			else:
				var mapped := ((drag_at - Vector2.ONE * 19.0) / _map_span()).clamp(Vector2.ZERO, Vector2.ONE) * 100.0
				moved.emit(id, {"x": roundi(mapped.x), "y": roundi(mapped.y)})
	elif event is InputEventMouseMotion and drag_level == id and id not in protected_ids:
		drag_at = frame.get_local_mouse_position()
		_arrange()
