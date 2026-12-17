extends VBoxContainer

const MODES := {"classic": "经典", "arena": "传统", "activity": "活动"}
const GAMES := {"four-symbols": "四象数字博弈", "bluff-cards": "诈牌桌", "harbor-signals": "雾港密令", "round-table": "阿瓦隆：圆桌密议"}
const PORTALS := {"casual": "匹配", "ranked": "排位", "arena": "传统", "activity": "活动"}

var game: Control
var layout: Dictionary
var history: Array[Dictionary] = []
var hall := false
var selected: Variant
var map: TextureRect
var markers: Control
var editor: VBoxContainer
var status: Label
var pending := ""
var queue: Dictionary = {}
var queue_source := "联机"


func setup(controller: Control) -> void:
	game = controller
	var content := VBoxContainer.new()
	game._scroll(self, content)
	var actions := HFlowContainer.new()
	content.add_child(actions)
	for pair: Array in [["广场", false], ["游戏厅", true]]:
		_button(actions, pair[0], _area.bind(pair[1]))
	_button(actions, "保存广场布局", func() -> void: _send("save-plaza-draft", {"layout": layout}))
	_button(actions, "重新读取", func() -> void: _send("plaza-draft", {}))
	_button(actions, "撤销", func() -> void:
		if not history.is_empty():
			layout = history.pop_back()
			_redraw())
	_button(actions, "一键整理当前页", _organize)
	_button(actions, "新建桌子", _add_table)
	status = game._label("", 14, game.TEXT)
	content.add_child(status)
	map = game._picture(null, TextureRect.STRETCH_SCALE)
	map.custom_minimum_size = Vector2(550, 330)
	map.mouse_filter = MOUSE_FILTER_STOP
	content.add_child(map)
	map.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and selected != null:
			_move(event.position / map.size))
	markers = Control.new()
	markers.mouse_filter = MOUSE_FILTER_IGNORE
	map.add_child(markers)
	markers.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	map.resized.connect(_draw_markers)
	editor = VBoxContainer.new()
	content.add_child(editor)
	_send("plaza-draft", {})


func _button(parent: Control, title: String, action: Callable) -> Button:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(action)
	return button


func _send(command: String, fields: Dictionary) -> void:
	if game.waiting:
		return
	pending = command
	game._send("/development/online-release", HTTPClient.METHOD_POST, fields.merged({"command": command}))


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", "无法读取广场草稿。"))
		return
	if pending == "plaza-queue-status":
		queue = payload
		queue_source = "联机"
		_redraw()
		return
	if pending == "plaza-queue-set":
		status.text = "联机人机队列已提交。"
		return
	if not payload.get("layout") is Dictionary:
		status.text = "没有可读取的广场布局。"
		return
	if pending == "organize-plaza-layout":
		_remember()
		var other: Array = layout.tables.filter(func(row: Dictionary) -> bool: return (not str(row.get("game", "")).is_empty()) != hall)
		other.append_array(payload.layout.tables)
		layout.tables = other
		if not hall:
			layout.entrances = payload.layout.entrances
	else:
		layout = payload.layout
		history.clear()
		if pending == "plaza-draft": selected = null
	status.text = "广场布局已保存，重启原生测试端后可在本地试玩。" if pending == "save-plaza-draft" else "点击地图可移动所选桌子或传送门。"
	_redraw()


func receive_local_queue(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", "无法读取本地队列。"))
		return
	queue = payload
	queue_source = "本地"
	_redraw()


func _area(value: bool) -> void:
	hall = value
	selected = null
	_redraw()


func _remember() -> void:
	history.append(layout.duplicate(true))
	if history.size() > 60:
		history.pop_front()


func _tables() -> Array:
	return layout.get("tables", []).filter(func(item: Dictionary) -> bool: return (not str(item.get("game", "")).is_empty()) == hall)


func _organize() -> void:
	if not layout.is_empty():
		_send("organize-plaza-layout", {"layout": layout.merged({"tables": _tables()}, true)})


func _add_table() -> void:
	if not layout.has("tables") or layout.tables.size() >= 24:
		return
	_remember()
	var id := 1
	for item: Dictionary in layout.tables:
		id = maxi(id, int(item.id) + 1)
	var table := {"id": id, "x": 0.5, "y": 0.49}
	if hall:
		table.game = "four-symbols"
	layout.tables.append(table)
	selected = id
	_redraw()


func _draw_markers() -> void:
	for child: Node in markers.get_children():
		markers.remove_child(child)
		child.queue_free()
	for item: Dictionary in _tables():
		_marker(int(item.id), str(item.id) + " · " + str(GAMES.get(item.get("game"), MODES.get(item.get("mode", "classic")))), item)
	if not hall:
		for id: String in layout.get("entrances", {}):
			_marker(id, PORTALS.get(id, id), layout.entrances[id])


func _marker(id: Variant, title: String, point: Dictionary) -> void:
	var button := _button(markers, title, func() -> void:
		selected = id
		_redraw())
	button.toggle_mode = true
	button.button_pressed = selected == id
	button.position = (Vector2(float(point.x), float(point.y)) * map.size - button.get_combined_minimum_size() * 0.5).clamp(
		Vector2.ZERO, map.size - button.get_combined_minimum_size())


func _item() -> Dictionary:
	if selected is String:
		return layout.get("entrances", {}).get(selected, {})
	for row: Dictionary in layout.get("tables", []):
		if int(row.id) == selected:
			return row
	return {}


func _move(point: Vector2) -> void:
	var item := _item()
	if item.is_empty():
		return
	_remember()
	item.x = clampf(point.x, 0.0, 1.0)
	item.y = clampf(point.y, 0.0, 1.0)
	_redraw()


func _number(parent: Control, caption: String, initial: float, maximum: float, step: float, changed: Callable, minimum := 0.0) -> void:
	parent.add_child(game._label(caption, 14, game.TEXT))
	var field := SpinBox.new()
	field.min_value = minimum
	field.max_value = maximum
	field.step = step
	field.value = initial
	parent.add_child(field)
	field.value_changed.connect(changed)


func _toggle(parent: Control, caption: String, value: bool, action: Callable) -> void:
	var control := CheckBox.new()
	control.text = caption
	control.button_pressed = value
	control.toggled.connect(action)
	parent.add_child(control)


func _redraw() -> void:
	map.texture = game._portrait("plaza-games" if hall else game.ui_theme.asset("plaza", "plaza-square"))
	_draw_markers()
	game._clear(editor)
	if layout.is_empty():
		return
	var options := HFlowContainer.new()
	editor.add_child(options)
	var field := "gameHallWalkers" if hall else "walkers"
	_number(options, "游荡 AI 数量", layout.get(field, 7 if hall else 3), 20, 1, func(value: float) -> void:
		_remember()
		layout[field] = int(value))
	if not layout.has("dwell"):
		layout.dwell = {"min": 30, "max": 120}
	for key: String in ["min", "max"]:
		_number(options, "最短驻留（秒）" if key == "min" else "最长驻留（秒）", layout.dwell[key], 3600, 1, func(value: float) -> void:
			_remember()
			layout.dwell[key] = int(value), 1)
	var item := _item()
	if not item.is_empty():
		var detail := HFlowContainer.new()
		editor.add_child(detail)
		for axis: String in ["x", "y"]:
			_number(detail, axis.to_upper(), item[axis], 1, 0.01, func(value: float) -> void:
				_remember()
				item[axis] = value
				_draw_markers())
		if selected is int:
			_table_options(detail, item)
	_queue_fields()


func _table_options(parent: Control, item: Dictionary) -> void:
	var key := "game" if hall else "mode"
	var values := GAMES if hall else MODES
	var picker := OptionButton.new()
	parent.add_child(picker)
	for id: String in values:
		picker.add_item(values[id])
		picker.set_item_metadata(picker.item_count - 1, id)
		if id == item.get(key, "classic"):
			picker.select(picker.item_count - 1)
	picker.item_selected.connect(func(index: int) -> void:
		_remember()
		item[key] = picker.get_item_metadata(index)
		if item.get("game") != "four-symbols": item.erase("fourSymbolRules")
		_redraw())
	if not hall:
		for flag: String in ["ai", "team"]:
			_toggle(parent, "AI 桌" if flag == "ai" else "2v2", item.get(flag, false), func(enabled: bool) -> void:
				_remember()
				item[flag] = enabled
				_draw_markers())
	elif item.get("game") == "four-symbols":
		var rules: Dictionary = item.get("fourSymbolRules", {"threshold": 15000, "seconds": 10,
			"showHand": true, "extraTurn": false, "claimWin": true, "recycle": false})
		for flag: String in ["showHand", "extraTurn", "claimWin", "recycle"]:
			_toggle(parent, {"showHand": "展示手牌", "extraTurn": "额外回合", "claimWin": "主动宣告获胜", "recycle": "回收"}[flag], rules[flag], func(enabled: bool) -> void:
				_remember()
				rules[flag] = enabled
				item.fourSymbolRules = rules)
		_number(parent, "胜利分数", rules.threshold, 100000, 1000, func(value: float) -> void:
			_remember()
			rules.threshold = int(value)
			item.fourSymbolRules = rules, 1000)
		_number(parent, "每回合秒数", rules.seconds, 120, 1, func(value: float) -> void:
			_remember()
			rules.seconds = int(value)
			item.fourSymbolRules = rules, 5)
	_button(parent, "移除桌子", func() -> void:
		_remember()
		layout.tables.erase(item)
		selected = null
		_redraw())


func _queue_fields() -> void:
	var row := HFlowContainer.new()
	editor.add_child(row)
	var order := LineEdit.new()
	order.custom_minimum_size.x = 230
	order.placeholder_text = "人机编号，以逗号分隔"
	order.text = ", ".join(layout.get("queueOrder", []))
	row.add_child(order)
	_button(row, "保存开场队列到草稿", func() -> void:
		_remember()
		layout.queueOrder = _queue_order(order.text)
		status.text = "队列已写入草稿，点击保存广场布局后生效。")
	_button(row, "读取联机实时队列", func() -> void: _send("plaza-queue-status", {}))
	_button(row, "应用联机实时队列", func() -> void: _send("plaza-queue-set", {"order": _queue_order(order.text)}))
	_button(row, "读取本地实时队列", func() -> void:
		game._send("/development/local-plaza-queue", HTTPClient.METHOD_POST, {"operation": "list"}))
	_button(row, "应用本地实时队列", func() -> void:
		game._send("/development/local-plaza-queue", HTTPClient.METHOD_POST, {"operation": "set", "order": _queue_order(order.text)}))
	var members: Array = queue.get("queue", [])
	if not members.is_empty():
		var summary := PackedStringArray()
		for member: Dictionary in members:
			var id := str(member.get("skin", ""))
			summary.append(str(member.get("name", id)) + "（" + id + "）")
		_button(row, "复制实时队列", func() -> void:
			var ids := members.map(func(member: Dictionary) -> String: return str(member.get("skin", "")))
			DisplayServer.clipboard_set(", ".join(ids)))
		editor.add_child(game._label("当前%s队列 · " % queue_source + "、".join(summary), 14, game.TEXT))


func _queue_order(value: String) -> Array:
	return Array(value.replace("，", ",").split(",", false)).map(func(id: String) -> String: return id.strip_edges()).filter(func(id: String) -> bool: return not id.is_empty())
