extends VBoxContainer

var game: Control
var catalogue: Dictionary
var selected: Dictionary = {"units": [], "cards": []}
var pickers: Dictionary
var budget: SpinBox
var replacement: SpinBox
var status: Label
var core: Label
var results: VBoxContainer
var last_results := ""
var running := false
var paused := false


func setup(controller: Control) -> void:
	game = controller
	add_child(game._label("AI 围绕指定核心构筑候选套牌，再与训练过的环境对手复测。", 16, game.TEXT))
	var inputs := HFlowContainer.new()
	add_child(inputs)
	budget = _number(inputs, "对局预算", 60, 2000, 60)
	replacement = _number(inputs, "允许替换核心（%）", 0, 100, 25)
	var search := LineEdit.new()
	search.placeholder_text = "搜索牌名"
	add_child(search)
	search.text_changed.connect(_filter)
	var choices := HBoxContainer.new()
	add_child(choices)
	for entry: Array in [["units", "加入随从核心"], ["cards", "加入游戏牌核心"]]:
		var id: String = entry[0]
		var picker := OptionButton.new()
		picker.size_flags_horizontal = SIZE_EXPAND_FILL
		picker.fit_to_longest_item = false
		choices.add_child(picker)
		pickers[id] = picker
		_button(choices, entry[1], _add_core.bind(id))
	core = game._label("", 15, game.TEXT)
	core.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(core)
	_update_core()
	var actions := HFlowContainer.new()
	add_child(actions)
	_button(actions, "移除最后加入的随从", _remove_core.bind("units"))
	_button(actions, "移除最后加入的游戏牌", _remove_core.bind("cards"))
	_button(actions, "导入网页版训练经验", _import_experience)
	_button(actions, "开始迭代", _start).name = "StartDeckEvolution"
	_button(actions, "暂停／继续", _toggle_pause)
	_button(actions, "停止迭代", _send.bind("stop"))
	status = game._label("", 15, game.GOLD)
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(status)
	results = VBoxContainer.new()
	game._scroll(self, results)
	var poll := Timer.new()
	poll.wait_time = 1.0
	add_child(poll)
	poll.timeout.connect(func() -> void:
		if catalogue.is_empty():
			_send("catalogue")
		elif running:
			_send("view"))
	poll.start()
	_send("catalogue")


func _button(parent: Container, title: String, run: Callable) -> Button:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(run)
	return button


func _number(parent: Container, title: String, low: int, high: int, initial: int) -> SpinBox:
	parent.add_child(game._label(title, 14, game.TEXT))
	var input := SpinBox.new()
	input.min_value = low
	input.max_value = high
	input.value = initial
	parent.add_child(input)
	return input


func _filter(query: String) -> void:
	for id: String in pickers:
		var picker: OptionButton = pickers[id]
		picker.clear()
		for entry: Dictionary in catalogue.get(id, []):
			if query.is_empty() or str(entry.name).containsn(query) or str(entry.id).containsn(query):
				picker.add_item(entry.name)
				picker.set_item_metadata(picker.item_count - 1, entry)
		if picker.item_count:
			picker.select(0)


func _add_core(id: String) -> void:
	var picker: OptionButton = pickers[id]
	if running or picker.selected < 0:
		return
	var entry: Dictionary = picker.get_selected_metadata()
	var copies: Array = selected[id].filter(func(other: Dictionary) -> bool: return other.name == entry.name)
	if (id == "units" and (selected.units.size() >= 3 or not copies.is_empty())) or copies.size() >= 2 or selected[id].size() >= 40:
		return
	selected[id].append(entry)
	_update_core()


func _remove_core(id: String) -> void:
	if not running and not selected[id].is_empty():
		selected[id].pop_back()
		_update_core()


func _update_core() -> void:
	var names := PackedStringArray()
	for entry: Dictionary in selected.units + selected.cards:
		names.append(entry.name)
	core.text = "核心 · " + ("尚未选择" if names.is_empty() else "、".join(names))


func _start() -> void:
	_send("start", {"units": selected.units.map(func(entry: Dictionary) -> String: return entry.id),
		"cards": selected.cards.map(func(entry: Dictionary) -> String: return entry.id),
		"games": int(budget.value), "changePercent": int(replacement.value)})


func _toggle_pause() -> void:
	if running:
		_send("resume" if paused else "pause")


func _send(operation: String, extra := {}) -> void:
	if not game.waiting:
		game._send("/development/evolution", HTTPClient.METHOD_POST, {"operation": operation}.merged(extra))


func _import_experience() -> void:
	var dialog := FileDialog.new()
	dialog.use_native_dialog = false
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*.json", "AI 训练经验")
	add_child(dialog)
	dialog.file_selected.connect(func(path: String) -> void:
		var file := FileAccess.open(path, FileAccess.READ)
		var snapshot: Variant = JSON.parse_string(file.get_as_text()) if file and file.get_length() <= 15 * 1024 * 1024 else null
		if snapshot is Dictionary:
			_send("import", {"snapshot": snapshot})
		else:
			status.text = "无法读取训练经验。"
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered_ratio(0.7)


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", "无法读取构筑迭代。"))
		return
	if payload.has("units"):
		catalogue = {"units": payload.units, "cards": payload.cards}
		_filter("")
	var progress: Dictionary = payload.get("progress", {})
	running = not progress.is_empty()
	paused = progress.get("paused", false)
	if running:
		var stage: String = {"review": "复测环境", "training": "训练套牌", "verification": "独立验证"}.get(progress.stage, "搜索构筑")
		status.text = "%s · %d/%d%s" % [stage, progress.progress, progress.total, " · 已暂停" if paused else ""]
	elif payload.has("error"):
		status.text = str(payload.error)
	else:
		status.text = "训练环境 · %d 套%s" % [payload.pool.size(), " · 需要至少两套各训练 12 局的对手" if payload.pool.size() < 2 else ""]
	var signature := JSON.stringify([payload.get("newest"), payload.studies, payload.environment])
	if signature == last_results:
		return
	last_results = signature
	for node in results.get_children():
		node.queue_free()
	if payload.has("newest"):
		_result(game._settings_section(results, "最新结果"), payload.newest, false)
	for tab: Array in [["studies", "迭代记录"], ["environment", "AI 环境池"]]:
		var section: VBoxContainer = game._settings_section(results, tab[1])
		for entry: Dictionary in payload[tab[0]]:
			_result(section, entry, tab[0] == "environment")


func _result(parent: Container, entry: Dictionary, environment: bool) -> void:
	var row := HFlowContainer.new()
	parent.add_child(row)
	var score: Dictionary = entry.verification
	row.add_child(game._label("%s · 验证 %d 胜 / %d 局%s" % [entry.title, score.wins, score.games,
		" · 已纳入环境池" if entry.admitted else ""], 14, game.TEXT))
	_button(row, "用此套牌构筑", game._open_deck_editor.bind(entry.code))
	_button(row, "复制套牌码", func() -> void: DisplayServer.clipboard_set(entry.code))
	if environment:
		_button(row, "移出环境池", _send.bind("remove", {"id": entry.id}))
