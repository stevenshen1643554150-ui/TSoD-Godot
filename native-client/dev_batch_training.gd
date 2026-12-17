extends VBoxContainer

const TIERS := {"heavy": "重度", "medium": "中度", "light": "轻度"}
var game: Control
var status: Label
var report: RichTextLabel
var formats: OptionButton
var decks: OptionButton
var limits: Dictionary
var depths: Dictionary
var phase := "idle"
var buttons: Dictionary
var result: Dictionary


func setup(controller: Control) -> void:
	game = controller
	var top := HFlowContainer.new()
	add_child(top)
	formats = OptionButton.new()
	formats.add_item("1v1")
	formats.add_item("2v2")
	formats.item_selected.connect(func(_index: int) -> void: _send("status"))
	top.add_child(formats)
	decks = OptionButton.new()
	top.add_child(decks)
	var phases := HFlowContainer.new()
	add_child(phases)
	for tier: String in TIERS:
		var group: VBoxContainer = game._settings_section(phases, TIERS[tier])
		limits[tier] = _field(group, "目标局数", 512)
		depths[tier] = _field(group, "试算深度", 12, 0 if tier == "heavy" else 1)
	var actions := HFlowContainer.new()
	add_child(actions)
	for item: Array in [["start", "补齐训练局数"], ["validate", "验证套牌"], ["pause", "暂停"], ["resume", "继续"], ["restore", "恢复上次任务"], ["stop", "停止"]]:
		buttons[item[0]] = _button(actions, item[1], _send.bind(item[0]))
	_button(actions, "清除选中套牌的训练经验", _forget)
	status = game._label("", 14, game.TEXT)
	add_child(status)
	report = RichTextLabel.new()
	report.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(report)
	var poll := Timer.new()
	poll.wait_time = 1.0
	poll.timeout.connect(func() -> void:
		if phase in ["running", "paused"]: _send("status"))
	add_child(poll)
	poll.start()
	_send("status")


func _field(parent: Control, title: String, maximum: int, minimum := 0) -> SpinBox:
	parent.add_child(game._label(title, 14, game.TEXT))
	var field := SpinBox.new()
	field.min_value = minimum
	field.max_value = maximum
	parent.add_child(field)
	return field


func _button(parent: Control, title: String, action: Callable) -> Button:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(action)
	return button


func _format() -> String:
	return "team" if formats.selected == 1 else "solo"


func _send(operation: String) -> void:
	if game.waiting:
		return
	var goals: Dictionary
	var steps: Dictionary
	for tier: String in TIERS:
		goals[tier] = int(limits[tier].value)
		steps[tier] = int(depths[tier].value)
	game._send("/development/batch-training", HTTPClient.METHOD_POST, {"operation": operation, "format": _format(),
		"deck": decks.get_selected_metadata() if decks.selected > 0 else "", "limits": goals, "depths": steps})


func _forget() -> void:
	if decks.selected <= 0 or phase in ["running", "paused"]:
		return
	var id: String = decks.get_selected_metadata()
	var dialog := ConfirmationDialog.new()
	dialog.title = "清除训练经验？"
	dialog.dialog_text = decks.get_item_text(decks.selected) + " · " + formats.get_item_text(formats.selected)
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		if not game.waiting:
			game._send("/development/batch-training", HTTPClient.METHOD_POST, {"operation": "forget", "format": _format(), "deck": id, "confirmed": true})
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", "无法读取训练进度。"))
		return
	if result.is_empty():
		for tier: String in TIERS:
			limits[tier].value = payload.limits[tier]
			depths[tier].value = payload.depths[tier]
	result = payload
	phase = payload.phase
	formats.select(1 if payload.format == "team" else 0)
	var busy := phase in ["running", "paused"]
	formats.disabled = busy
	decks.disabled = busy
	for key: String in ["start", "validate"]:
		buttons[key].disabled = busy or payload.decks.size() < 2
	buttons.pause.disabled = phase != "running"
	buttons.resume.disabled = phase != "paused"
	buttons.stop.disabled = not busy
	buttons.restore.disabled = busy or not payload.get("canRestore", false)
	var was: Variant = decks.get_selected_metadata() if decks.selected > 0 else null
	decks.clear()
	decks.add_item("全部可用套牌")
	for deck: Dictionary in payload.decks:
		decks.add_item("%s · %d / %d / %d" % [deck.name, deck.counts.heavy, deck.counts.medium, deck.counts.light])
		decks.set_item_metadata(decks.item_count - 1, deck.id)
		if was == deck.id:
			decks.select(decks.item_count - 1)
	status.text = "%s · %d/%d · %s" % [{"idle": "待命", "running": "训练中", "paused": "已暂停", "complete": "已完成", "error": "已中止"}.get(phase, phase),
		payload.finished, payload.total, payload.get("current", "")]
	var lines := PackedStringArray()
	if not str(payload.error).is_empty(): lines.append(payload.error)
	for item: Dictionary in payload.recent:
		lines.append("%s · %s%s" % [item.name, {"win": "胜利", "loss": "失败", "draw": "平局", "limit": "达到行动上限"}.get(item.result, item.result),
			" · %d 回合" % item.turns if item.has("turns") else ""])
	report.text = "\n".join(lines)
