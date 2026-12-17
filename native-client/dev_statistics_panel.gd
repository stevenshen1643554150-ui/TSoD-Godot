extends VBoxContainer

const GROUPS := {
	"training": "本地训练", "ranked": "排位", "casual": "匹配", "arena": "传统", "activity": "活动",
	"plaza-classic": "广场经典", "plaza-arena": "广场传统", "plaza-activity": "广场活动"
}
const HEADERS := ["卡牌", "携带样本", "携带率", "携带胜率", "打出样本", "打出率", "打出胜率", "平均首次轮数"]

var game: Control
var groups: OptionButton
var source_picker: OptionButton
var kind: OptionButton
var search: LineEdit
var show_empty: CheckButton
var table: Tree
var reset_card: Button
var reset_group: Button
var data: Dictionary
var sort_column := 4
var ascending := false


func setup(controller: Control) -> void:
	game = controller
	var toolbar := HFlowContainer.new()
	add_child(toolbar)
	groups = OptionButton.new()
	toolbar.add_child(groups)
	groups.add_item("全部来源")
	groups.set_item_metadata(0, "")
	for id: String in GROUPS:
		groups.add_item(game._message_text(GROUPS[id]))
		groups.set_item_metadata(groups.item_count - 1, id)
	source_picker = OptionButton.new()
	toolbar.add_child(source_picker)
	kind = OptionButton.new()
	toolbar.add_child(kind)
	for caption in ["全部卡牌", "随从", "游戏牌"]:
		kind.add_item(game._message_text(caption))
	search = LineEdit.new()
	search.placeholder_text = "搜索卡名或编号"
	toolbar.add_child(search)
	show_empty = CheckButton.new()
	show_empty.text = "显示无样本卡牌"
	toolbar.add_child(show_empty)
	var refresh: Button = game._button("刷新")
	refresh.pressed.connect(func() -> void: game._send("/development/card-statistics"))
	toolbar.add_child(refresh)
	reset_card = game._button("清除所选卡牌的全部样本")
	reset_card.disabled = true
	reset_card.pressed.connect(_confirm_reset.bind(true))
	toolbar.add_child(reset_card)
	reset_group = game._button("清除当前模式样本")
	reset_group.disabled = true
	reset_group.pressed.connect(_confirm_reset.bind(false))
	toolbar.add_child(reset_group)
	table = Tree.new()
	table.name = "CardStatisticsTable"
	table.columns = HEADERS.size()
	table.hide_root = true
	table.column_titles_visible = true
	table.size_flags_vertical = SIZE_EXPAND_FILL
	table.set_column_custom_minimum_width(0, 130)
	add_child(table)
	for index in range(HEADERS.size()):
		table.set_column_title(index, HEADERS[index])
	table.column_title_clicked.connect(func(column: int, _button_index: int) -> void:
		ascending = not ascending if sort_column == column else column == 0
		sort_column = column
		_render())
	table.item_selected.connect(func() -> void: reset_card.disabled = table.get_selected() == null)
	groups.item_selected.connect(func(_index: int) -> void: _sources())
	source_picker.item_selected.connect(func(_index: int) -> void: _render())
	kind.item_selected.connect(func(_index: int) -> void: _render())
	search.text_changed.connect(func(_text: String) -> void: _render())
	show_empty.toggled.connect(func(_active: bool) -> void: _render())
	_sources()
	game._send("/development/card-statistics")


func receive(payload: Dictionary) -> void:
	data = payload
	_sources()


func _belongs(source: String, group: String) -> bool:
	if group.is_empty():
		return true
	var prefix := "plaza" if group == "plaza-classic" else group
	if group == "plaza-classic" and (source.begins_with("plaza-arena-") or source.begins_with("plaza-activity-")):
		return false
	return source.begins_with(prefix + "-")


func _sources() -> void:
	var group: String = groups.get_selected_metadata()
	var previous: Variant = source_picker.get_selected_metadata()
	source_picker.clear()
	source_picker.add_item("全部类型")
	source_picker.set_item_metadata(0, "")
	for source: String in data.get("sources", {}):
		if _belongs(source, group):
			source_picker.add_item(source)
			source_picker.set_item_metadata(source_picker.item_count - 1, source)
			if source == previous:
				source_picker.select(source_picker.item_count - 1)
	reset_group.disabled = group.is_empty()
	_render()


func _render() -> void:
	table.clear()
	reset_card.disabled = true
	var root := table.create_item()
	var filters: Dictionary = data.get("sources", {})
	var group: String = groups.get_selected_metadata()
	var source_id: String = source_picker.get_selected_metadata()
	var query := search.text.strip_edges().to_lower()
	var rows: Array[Dictionary] = []
	for card: Dictionary in data.get("cards", []):
		if kind.selected > 0 and card.kind != ["", "unit", "card"][kind.selected]:
			continue
		if not query.is_empty() and not card.name.to_lower().contains(query) and not card.id.contains(query):
			continue
		var totals := {"seats": 0, "included": 0, "includedWins": 0, "played": 0, "playedWins": 0, "firstRoundSum": 0}
		for source: String in filters:
			if not _belongs(source, group) or (not source_id.is_empty() and source_id != source):
				continue
			var bucket: Dictionary = filters[source]
			var sample: Dictionary = bucket.cards.get(card.id, {})
			totals.seats += sample.get("seats", bucket.seats)
			for metric in ["included", "includedWins", "played", "playedWins", "firstRoundSum"]:
				totals[metric] += sample.get(metric, 0)
		if not show_empty.button_pressed and query.is_empty() and totals.included == 0 and totals.played == 0:
			continue
		rows.append({"id": card.id, "values": [card.name, totals.included,
			_ratio(totals.included, totals.seats), _ratio(totals.includedWins, totals.included), totals.played,
			_ratio(totals.played, totals.seats), _ratio(totals.playedWins, totals.played), _ratio(totals.firstRoundSum, totals.played)]})
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var left: Variant = a.values[sort_column]
		var right: Variant = b.values[sort_column]
		return a.id < b.id if left == right else (left < right if ascending else left > right))
	for row: Dictionary in rows:
		var item := table.create_item(root)
		item.set_metadata(0, row.id)
		item.set_tooltip_text(0, row.id)
		for column in range(HEADERS.size()):
			var value: Variant = row.values[column]
			var caption := str(value) if column == 0 else str(int(value))
			if column in [2, 3, 5, 6, 7]:
				caption = "—" if value < 0 else ("%.1f" % value if column == 7 else "%.1f%%" % (100.0 * value))
			item.set_text(column, caption)
			item.set_selectable(column, column == 0)


func _ratio(value: float, total: float) -> float:
	return value / total if total > 0 else -1.0


func _confirm_reset(single: bool) -> void:
	if game.waiting:
		return
	var item := table.get_selected()
	if single and item == null:
		return
	var mode: String = groups.get_selected_metadata()
	var name: String = item.get_text(0) if single else GROUPS.get(mode, "")
	var request := {"operation": "reset-card", "id": item.get_metadata(0), "confirmed": true} if single else {"operation": "reset-mode", "mode": mode, "confirmed": true}
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = "确定清除「%s」的历史卡牌统计样本？" % name
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		game._send("/development/card-statistics", HTTPClient.METHOD_POST, request)
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()
