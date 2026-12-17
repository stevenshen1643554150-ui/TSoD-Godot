extends VBoxContainer

var game: Control
var data: Dictionary
var tabs: Dictionary
var table: Tree
var summary: Label
var cutoff: SpinBox
var include_early: CheckBox
var refresh: Timer
var import_pending := false


func setup(controller: Control) -> void:
	game = controller
	var description: Label = game._label("累计正式开战并正常结算的联机对局。", 15, game.TEXT)
	add_child(description)
	var filters := HFlowContainer.new()
	add_child(filters)
	for id in ["source", "mode", "type"]:
		var selector := OptionButton.new()
		tabs[id] = selector
		filters.add_child(selector)
		_item(selector, "本机联机服" if id == "source" else ("全部模式" if id == "mode" else "全部类型"),
			"local" if id == "source" else "all")
		selector.item_selected.connect(func(_value: int) -> void: _send())
	include_early = CheckBox.new()
	include_early.text = game._message_text("显示提前投降")
	include_early.toggled.connect(func(_value: bool) -> void: _send())
	filters.add_child(include_early)
	cutoff = SpinBox.new()
	cutoff.prefix = "第 "
	cutoff.suffix = " 轮前"
	cutoff.min_value = 1
	cutoff.allow_greater = true
	filters.add_child(cutoff)
	cutoff.value_changed.connect(func(_value: float) -> void: _send())
	var actions := HFlowContainer.new()
	add_child(actions)
	_button(actions, "刷新", _send)
	_button(actions, "导入统计 JSON", _choose_file.bind(false))
	_button(actions, "导出统计 JSON", _choose_file.bind(true))
	_button(actions, "清空所选模式统计", _confirm_reset)
	summary = game._label("", 15, game.GOLD)
	summary.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(summary)
	table = Tree.new()
	table.name = "OnlineMatchStatisticsTable"
	table.columns = 6
	table.column_titles_visible = true
	table.hide_root = true
	table.set_column_expand_ratio(0, 3)
	var titles := ["指标", "样本", "合计", "平均数", "中位数", "方差"]
	for index in range(titles.size()):
		table.set_column_title(index, game._message_text(titles[index]))
	table.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(table)
	refresh = Timer.new()
	refresh.wait_time = 5.0
	add_child(refresh)
	refresh.timeout.connect(func() -> void:
		if _selected("source") == "local" and not game.waiting:
			_send())
	refresh.start()
	_send()


func _button(parent: Container, title: String, run: Callable) -> void:
	var button: Button = game._button(title)
	button.pressed.connect(run)
	parent.add_child(button)


func _item(selector: OptionButton, text: String, id: String) -> void:
	selector.add_item(game._message_text(text))
	selector.set_item_metadata(selector.item_count - 1, id)


func _selected(key: String) -> String:
	var picker: OptionButton = tabs[key]
	return str(picker.get_selected_metadata())


func _send(operation := "read", extra := {}) -> void:
	if game.waiting:
		return
	var filters := {"mode": _selected("mode"), "type": _selected("type"), "includeEarly": include_early.button_pressed}
	if not data.is_empty():
		filters.earlyBefore = int(cutoff.value)
	game._send("/development/match-statistics", HTTPClient.METHOD_POST,
		{"operation": operation, "source": _selected("source"), "filter": filters}.merged(extra, true))


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		import_pending = false
		summary.text = payload.get("error", "无法读取联机对局统计。")
		return
	data = payload
	if import_pending:
		if tabs.source.item_count == 1:
			_item(tabs.source, "已导入的统计", "imported")
		tabs.source.select(1)
		import_pending = false
	for group in [["mode", "modes"], ["type", "types"]]:
		var picker: OptionButton = tabs[group[0]]
		if picker.item_count == 1:
			for id: String in data[group[1]]:
				_item(picker, data[group[1]][id], id)
	cutoff.set_value_no_signal(data.earlyBefore)
	var report: Dictionary = data.summary
	summary.text = "符合筛选的对局 %d 局 · 已排除提前投降 %d 局\n达到轮数上限平局 %d 局 · 达到回合数上限平局 %d 局" % [
		int(report.matches), int(report.earlyExcluded), int(report.limitDraws.rounds), int(report.limitDraws.turns)]
	table.clear()
	var root := table.create_item()
	for metric: Dictionary in data.metrics:
		var row := table.create_item(root)
		var values: Dictionary = metric.values
		row.set_text(0, game._message_text(metric.label))
		row.set_text(1, str(int(values.count)))
		row.set_text(2, _number(values.total if metric.get("showTotal", false) else null))
		row.set_text(3, _number(values.mean, metric.get("percentage", false)))
		row.set_text(4, _number(values.median, metric.get("percentage", false)))
		row.set_text(5, _number(values.variance, false, 4))
	for group: Dictionary in report.groups:
		var row := table.create_item(root)
		row.set_text(0, "%s · %s" % [data.modes[group.mode], data.types[group.type]])
		row.set_text(1, str(int(group.count)))


func _number(value: Variant, percent := false, precision := 2) -> String:
	if value == null:
		return "—"
	if percent:
		return "%.2f%%" % (float(value) * 100.0)
	return String.num(float(value), precision)


func _confirm_reset() -> void:
	if game.waiting or _selected("source") != "local":
		return
	var mode := _selected("mode")
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = "清空全部联机对局统计？此操作无法撤销。" if mode == "all" else (
		"清空「%s」的联机对局统计？此操作无法撤销。" % data.get("modes", {}).get(mode, mode))
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		_send("reset", {"mode": mode})
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _choose_file(save: bool) -> void:
	if save and not data.has("snapshot"):
		return
	var dialog := FileDialog.new()
	dialog.use_native_dialog = false
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE if save else FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*.json", "统计 JSON")
	if save:
		dialog.current_file = "tsod-online-match-statistics.json"
	add_child(dialog)
	dialog.file_selected.connect(func(path: String) -> void:
		if save:
			var file := FileAccess.open(path, FileAccess.WRITE)
			if file:
				file.store_string(JSON.stringify(data.snapshot))
			else:
				summary.text = "统计文件无法保存。"
		elif not game.waiting:
			var file := FileAccess.open(path, FileAccess.READ)
			if not file or file.get_length() > 15 * 1024 * 1024:
				summary.text = "无法读取此统计文件。"
			else:
				var value: Variant = JSON.parse_string(file.get_as_text())
				if value is Dictionary:
					import_pending = true
					_send("import", {"snapshot": value})
				else:
					summary.text = "无法读取此统计 JSON。"
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered_ratio(0.7)
