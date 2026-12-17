extends HBoxContainer

var game: Control
var play_button: Button
var events_button: Button
var previous: Button
var next: Button
var scrubber: HSlider
var perspective: OptionButton
var label: Label
var current: Dictionary
var playing := false
var updating := false
var timer := Timer.new()


func setup(controller: Control) -> void:
	game = controller
	add_theme_constant_override("separation", 6)
	var close: Button = game._button("返回回放库")
	add_child(close)
	close.pressed.connect(game._end_replay)
	previous = game._button("上一步")
	add_child(previous)
	previous.pressed.connect(_step.bind(-1))
	play_button = game._button("播放")
	add_child(play_button)
	play_button.pressed.connect(_toggle)
	next = game._button("下一步")
	add_child(next)
	next.pressed.connect(_step.bind(1))
	scrubber = HSlider.new()
	scrubber.custom_minimum_size.x = 100
	scrubber.size_flags_horizontal = SIZE_EXPAND_FILL
	scrubber.step = 1
	scrubber.value_changed.connect(func(value: float) -> void:
		if not updating:
			_pause()
			game._request_replay_frame(int(value), _seat(), false))
	add_child(scrubber)
	label = game._label("", 13, game.MUTED)
	add_child(label)
	perspective = OptionButton.new()
	perspective.item_selected.connect(func(_value: int) -> void:
		if not updating:
			_pause()
			game._request_replay_frame(int(current.index), _seat(), false))
	add_child(perspective)
	events_button = game._button("本步事件")
	events_button.pressed.connect(_show_events)
	add_child(events_button)
	timer.one_shot = true
	timer.wait_time = 0.55
	add_child(timer)
	timer.timeout.connect(func() -> void:
		if playing and current.index < current.last:
			game._request_replay_frame(int(current.index) + 1, _seat(), true))
	hide()


func show_frame(frame: Dictionary) -> void:
	updating = true
	current = frame
	show()
	scrubber.max_value = int(frame.last)
	scrubber.value = int(frame.index)
	previous.disabled = frame.index <= 0
	next.disabled = frame.index >= frame.last
	label.text = "%d / %d" % [int(frame.index), int(frame.last)]
	if perspective.item_count != frame.seats.size():
		perspective.clear()
		for seat: String in frame.seats:
			perspective.add_item(frame.players[seat].name)
			perspective.set_item_metadata(perspective.item_count - 1, seat)
	perspective.visible = perspective.item_count > 0
	for index in range(perspective.item_count):
		if perspective.get_item_metadata(index) == frame.perspective:
			perspective.select(index)
	updating = false
	if frame.index >= frame.last:
		_pause()
	elif playing:
		timer.start()


func _seat() -> String:
	return str(perspective.get_selected_metadata()) if perspective.selected >= 0 else str(current.get("perspective", "p1"))


func _pause() -> void:
	timer.stop()
	playing = false
	play_button.text = "播放"


func _toggle() -> void:
	if playing:
		_pause()
	elif not game.waiting and not game.playback:
		playing = true
		play_button.text = "暂停"
		if current.index == current.last:
			game._request_replay_frame(0, _seat(), false)
		else:
			timer.start()


func _step(direction: int) -> void:
	_pause()
	game._request_replay_frame(clampi(int(current.index) + direction, 0, int(current.last)), _seat(), direction > 0)


func reset() -> void:
	_pause()
	hide()


func _show_events() -> void:
	_pause()
	var surface := AcceptDialog.new()
	surface.title = "第 %d 步的事件" % int(current.index)
	surface.ok_button_text = "关闭"
	var rows := VBoxContainer.new()
	var view := ScrollContainer.new()
	view.custom_minimum_size = Vector2(510, 355)
	surface.add_child(view)
	view.add_child(rows)
	if current.has("command"):
		rows.add_child(game._label("操作 · " + str(current.command), 16, game.GOLD))
	if current.events.is_empty():
		rows.add_child(game._label("本步没有规则事件。", 15, game.TEXT))
	for row: Dictionary in current.events:
		var stages := {"numeric": "数值处理", "when": "发生时", "resolve": "结算", "after": "发生后", "post": "事后处理"}
		var kinds := {"stage": "进入", "paused": "暂停", "resumed": "恢复", "resolved": "完成", "skipped": "取消", "value": "调整数值"}
		var title := "#%d  %s · %s %s" % [int(row.id), row.type, kinds.get(row.kind, row.kind), stages.get(row.stage, row.stage)]
		if row.has("before") and row.has("after"):
			title += " · %s → %s" % [str(row.before), str(row.after)]
		rows.add_child(game._label(title, 14, game.TEXT))
	surface.confirmed.connect(surface.queue_free)
	surface.canceled.connect(surface.queue_free)
	add_child(surface)
	surface.popup_centered()
