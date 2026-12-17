extends VBoxContainer

var game: Control
var tool: String
var content: VBoxContainer
var summary: Label
var entries: VBoxContainer
var selection: OptionButton
var ratings: Array[Dictionary] = []
var results: Dictionary = {}
var report_id := ""
var skins: Array = []
var filter: LineEdit
var unlock_filter: OptionButton


func setup(controller: Control) -> void:
	game = controller
	tool = game.offline_menu.page_name
	content = VBoxContainer.new()
	game._scroll(self, content)
	match tool:
		"mission-tester":
			_label(content, "可以管理正式任务和只用于界面测试的占位任务。占位任务不发放奖励。")
			var actions := HFlowContainer.new()
			content.add_child(actions)
			selection = OptionButton.new()
			actions.add_child(selection)
			_button(actions, "获得任务", func() -> void:
				if selection.selected >= 0:
					_send("grant", {"id": selection.get_selected_metadata()}))
		"bug-reports":
			_button(content, "刷新报告", _send.bind("list", {}))
		"rating-tester":
			_label(content, "试算仅使用本面板的数据。")
		"skin-unlocks":
			var actions := HFlowContainer.new()
			content.add_child(actions)
			filter = LineEdit.new()
			filter.placeholder_text = "搜索皮肤"
			actions.add_child(filter)
			filter.text_changed.connect(func(_value: String) -> void: _render_skins())
			unlock_filter = OptionButton.new()
			for label: String in ["全部", "已解锁", "未解锁"]:
				unlock_filter.add_item(label)
			actions.add_child(unlock_filter)
			unlock_filter.item_selected.connect(func(_index: int) -> void: _render_skins())
			_button(actions, "解锁筛选结果", func() -> void:
				var ids := _visible_skins().filter(func(skin: Dictionary) -> bool: return not skin.owned).map(func(skin: Dictionary) -> String: return skin.id)
				if not ids.is_empty(): _send("set", {"ids": ids, "unlocked": true}))
	summary = _label(content, "")
	entries = VBoxContainer.new()
	content.add_child(entries)
	_send("catalogue" if tool == "rating-tester" else "list", {})


func _button(parent: Control, text: String, action: Callable) -> Button:
	var button: Button = game._button(text)
	parent.add_child(button)
	button.pressed.connect(action)
	return button


func _label(parent: Control, text: String) -> Label:
	var label: Label = game._label(text, 14, game.TEXT)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _send(operation: String, input: Dictionary) -> void:
	if game.waiting:
		return
	game._send("/development/" + tool, HTTPClient.METHOD_POST, input.merged({"operation": operation}))


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		summary.text = str(payload.get("error", "无法读取开发测试数据。"))
		return
	match tool:
		"mission-tester": _missions(payload)
		"rating-tester": _rating(payload)
		"bug-reports": _reports(payload)
		"skin-unlocks":
			skins = payload.get("skins", [])
			_render_skins()


func _visible_skins() -> Array:
	var keyword := filter.text.strip_edges().to_lower()
	return skins.filter(func(skin: Dictionary) -> bool:
		return (keyword.is_empty() or (str(skin.name) + " " + str(skin.id)).to_lower().contains(keyword)) and (
			unlock_filter.selected == 0 or bool(skin.owned) == (unlock_filter.selected == 1)))


func _render_skins() -> void:
	if not is_instance_valid(entries):
		return
	game._clear(entries)
	var visible_skins := _visible_skins()
	summary.text = "没有符合筛选条件的皮肤。" if visible_skins.is_empty() else "%d 个皮肤" % visible_skins.size()
	for skin: Dictionary in visible_skins:
		var row := HFlowContainer.new()
		entries.add_child(row)
		var portrait: TextureRect = game._picture(game._portrait("skin-" + str(skin.id)), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
		portrait.custom_minimum_size = Vector2(42, 42)
		row.add_child(portrait)
		_label(row, str(skin.name) + " · " + ("默认" if skin.starter else ("已解锁" if skin.owned else "未解锁")))
		var button := _button(row, "锁定" if skin.owned else "解锁", _send.bind("set", {"ids": [skin.id], "unlocked": not skin.owned}))
		button.disabled = skin.starter


func _missions(payload: Dictionary) -> void:
	summary.text = "当前没有测试任务" if payload.active.is_empty() else "当前测试任务"
	selection.clear()
	for mission: Dictionary in payload.available:
		selection.add_item(mission.name)
		selection.set_item_metadata(selection.item_count - 1, mission.id)
	game._clear(entries)
	for mission: Dictionary in payload.active:
		var row := HFlowContainer.new()
		entries.add_child(row)
		_label(row, mission.name)
		_button(row, "删除", _send.bind("remove", {"id": mission.id}))


func _reports(payload: Dictionary) -> void:
	if payload.has("replay"):
		game._send("/replay/open", HTTPClient.METHOD_POST, {"text": payload.replay})
		return
	if payload.has("report"):
		var dialog := FileDialog.new()
		dialog.title = "保存故障报告"
		dialog.access = FileDialog.ACCESS_FILESYSTEM
		dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE
		dialog.add_filter("*.tsod-bug.json", "TSOD")
		dialog.current_file = "event-chain-" + report_id + ".tsod-bug.json"
		add_child(dialog)
		dialog.file_selected.connect(func(path: String) -> void:
			var file := FileAccess.open(path, FileAccess.WRITE)
			if file == null:
				summary.text = "无法保存故障报告。"
			else:
				file.store_string(JSON.stringify(payload.report))
			dialog.queue_free())
		dialog.canceled.connect(dialog.queue_free)
		dialog.popup_centered_ratio(0.65)
		return
	game._clear(entries)
	summary.text = "暂无待处理报告" if payload.reports.is_empty() else "%d 份故障报告待处理" % payload.reports.size()
	for report: Dictionary in payload.reports:
		var group: VBoxContainer = game._settings_section(entries, str(report.names.p1) + " 对阵 " + str(report.names.p2))
		_label(group, "%s · %s · 第 %d 轮 · %d/%d 步" % [Time.get_datetime_string_from_unix_time(int(report.time / 1000)),
			report.mode, ceili(float(report.turn) / 2.0), report.steps, report.limit])
		var row := HFlowContainer.new()
		group.add_child(row)
		_button(row, "查看故障回放", _send.bind("watch", {"id": report.id}))
		_button(row, "下载报告", _download.bind(str(report.id)))
		_button(row, "已修复", _confirm_removal.bind(str(report.id)))


func _download(id: String) -> void:
	report_id = id
	_send("read", {"id": id})


func _confirm_removal(id: String) -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "将此故障标记为已修复？"
	dialog.dialog_text = "服务器上的这份故障报告和回放将被删除。"
	add_child(dialog)
	dialog.confirmed.connect(_send.bind("remove", {"id": id, "confirmed": true}))
	dialog.confirmed.connect(dialog.queue_free)
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _rating(payload: Dictionary) -> void:
	if not payload.has("tiers"):
		results = payload
		var text: PackedStringArray = []
		for key: String in ["self", "opponent"]:
			var result: Dictionary = payload[key]
			text.append("%s · 积分 %d → %d · 变化 %d · 基础 %d · 段位修正 %d · 定级 %d/%d" % [
				"测试牌手" if key == "self" else "测试对手", result.before.points, result.after.points, result.change,
				result.base, result.modifier, result.after.placementWins, result.after.placementMatches])
		summary.text = "\n".join(text)
		return
	for index in range(2):
		var group: VBoxContainer = game._settings_section(entries, "测试牌手" if index == 0 else "测试对手")
		var row := HFlowContainer.new()
		group.add_child(row)
		var tier := OptionButton.new()
		tier.add_item("尚未定级")
		for name: String in payload.tiers:
			tier.add_item(name)
		row.add_child(tier)
		var points := _number(row, "当前积分", 1000000000)
		var matches := _number(row, "已完成定级场次", int(payload.placements))
		var wins := _number(row, "已有定级胜场", int(payload.placements))
		ratings.append({"tier": tier, "points": points, "matches": matches, "wins": wins})
		tier.item_selected.connect(func(rank: int) -> void:
			points.value = maxi(0, rank - 1) * 500
			matches.value = int(payload.placements) if rank else 0
			wins.value = 0)
		matches.value_changed.connect(func(value: float) -> void: wins.max_value = value)
	var actions := HFlowContainer.new()
	entries.add_child(actions)
	for outcome: Array in [["模拟胜利", "win"], ["模拟失败", "loss"], ["模拟平局", "draw"]]:
		_button(actions, outcome[0], _simulate.bind(outcome[1]))
	_button(actions, "沿用赛后数据", func() -> void:
		if not results.is_empty():
			_set_rating(0, results.self.after)
			_set_rating(1, results.opponent.after))
	_button(actions, "恢复默认", _rating_defaults)
	_rating_defaults()


func _number(parent: Control, label: String, maximum: int) -> SpinBox:
	_label(parent, label)
	var field := SpinBox.new()
	field.max_value = maximum
	parent.add_child(field)
	return field


func _set_rating(index: int, state: Dictionary) -> void:
	var controls: Dictionary = ratings[index]
	controls.points.value = state.points
	controls.matches.value = state.placementMatches
	controls.wins.max_value = controls.matches.value
	controls.wins.value = state.placementWins
	controls.tier.select(mini(controls.tier.item_count - 1, floori(float(state.points) / 500.0) + 1) if controls.matches.value == controls.matches.max_value else 0)


func _rating_defaults() -> void:
	results.clear()
	summary.text = ""
	_set_rating(0, {"points": 1380, "placementMatches": ratings[0].matches.max_value, "placementWins": 0})
	_set_rating(1, {"points": 2000, "placementMatches": ratings[1].matches.max_value, "placementWins": 0})


func _rating_values(index: int) -> Dictionary:
	var fields: Dictionary = ratings[index]
	return {"points": int(fields.points.value), "placementMatches": int(fields.matches.value), "placementWins": int(fields.wins.value)}


func _simulate(outcome: String) -> void:
	_send("simulate", {"outcome": outcome, "self": _rating_values(0), "opponent": _rating_values(1)})
