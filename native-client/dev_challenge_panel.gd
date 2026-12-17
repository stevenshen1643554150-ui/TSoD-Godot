extends VBoxContainer

const ScenePanel = preload("res://dev_challenge_scene.gd")

var game: Control
var data: Dictionary
var list: ItemList
var editor: TextEdit
var notice: Label
var save: Button
var title_input: LineEdit
var description_input: LineEdit
var seed_input: SpinBox
var tabs: TabContainer
var scene_panel: ScenePanel
var record: Dictionary
var selected_id := ""
var dirty := false
var loading := false
var filter: LineEdit
var pages: OptionButton
var page_name: LineEdit
var kind_picker: OptionButton
var map_options: VBoxContainer
var command_input: TextEdit
var execute_command: Button
var remove_level: Button
var trial: Button
var page_filter := ""
const LEVEL_KINDS := {"duel": "对战", "fixed": "固定套牌对战", "survive": "生存谜题", "lethal": "斩杀谜题", "clear": "清场谜题"}
const ROUTES := {"duel-route": ["duel"], "puzzle-routes": ["survive", "lethal", "clear"],
	"survive-route": ["survive"], "lethal-route": ["lethal"], "clear-route": ["clear"]}
const PRIZE_KINDS := {"coins": "金币", "unit": "随从牌", "card": "游戏牌", "skin": "牌手皮肤",
	"title": "称号", "trail": "广场尾迹", "frame": "头像边框", "pack": "完整卡包"}


func setup(controller: Control) -> void:
	game = controller
	var maps := HFlowContainer.new()
	add_child(maps)
	pages = OptionButton.new()
	pages.custom_minimum_size.x = 170
	maps.add_child(pages)
	page_name = LineEdit.new()
	page_name.placeholder_text = "地图页名称"
	page_name.max_length = 60
	maps.add_child(page_name)
	pages.item_selected.connect(_map_selected)
	for item: Array in [["新建地图页", "create-page"], ["保存页名", "rename-page"], ["删除地图页", "delete-page"]]:
		var map_button: Button = game._button(item[0])
		map_button.pressed.connect(_map_action.bind(item[1]))
		maps.add_child(map_button)
	var preview_map: Button = game._button("地图编辑")
	preview_map.pressed.connect(func() -> void: _confirm_discard(_open_map))
	maps.add_child(preview_map)
	kind_picker = OptionButton.new()
	maps.add_child(kind_picker)
	var new_level: Button = game._button("新建关卡")
	new_level.pressed.connect(_create_level)
	maps.add_child(new_level)
	remove_level = game._button("删除关卡")
	remove_level.disabled = true
	remove_level.pressed.connect(_delete_level)
	maps.add_child(remove_level)
	var toolbar := HBoxContainer.new()
	add_child(toolbar)
	filter = LineEdit.new()
	filter.placeholder_text = "搜索关卡名称或编号"
	filter.size_flags_horizontal = SIZE_EXPAND_FILL
	toolbar.add_child(filter)
	filter.text_changed.connect(func(_value: String) -> void: _levels())
	var reload: Button = game._button("重新加载")
	reload.pressed.connect(func() -> void: _confirm_discard(func() -> void: game._send("/development/challenge-drafts")))
	toolbar.add_child(reload)
	save = game._button("保存关卡草稿")
	save.disabled = true
	save.pressed.connect(_persist)
	toolbar.add_child(save)
	trial = game._button("试跑关卡")
	trial.disabled = true
	trial.pressed.connect(_start_trial)
	toolbar.add_child(trial)
	notice = game._label("", 13, game.GOLD)
	add_child(notice)
	var split := HSplitContainer.new()
	split.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(split)
	list = ItemList.new()
	list.theme_type_variation = "ChallengeList"
	list.custom_minimum_size.x = 200
	split.add_child(list)
	list.item_selected.connect(_choose)
	var form := VBoxContainer.new()
	form.size_flags_horizontal = SIZE_EXPAND_FILL
	split.add_child(form)
	title_input = LineEdit.new()
	title_input.placeholder_text = "关卡名称"
	form.add_child(title_input)
	description_input = LineEdit.new()
	description_input.placeholder_text = "关卡说明"
	form.add_child(description_input)
	var seed_row := HBoxContainer.new()
	form.add_child(seed_row)
	seed_row.add_child(game._label("随机种子", 13, game.MUTED))
	seed_input = SpinBox.new()
	seed_input.custom_minimum_size.x = 174
	seed_input.max_value = 4294967295.0
	seed_row.add_child(seed_input)
	seed_row.hide()
	tabs = TabContainer.new()
	tabs.theme_type_variation = "ChallengeTabs"
	tabs.size_flags_vertical = SIZE_EXPAND_FILL
	form.add_child(tabs)
	scene_panel = ScenePanel.new()
	scene_panel.name = "场面"
	tabs.add_child(scene_panel)
	scene_panel.setup(game)
	scene_panel.changed.connect(_write_record)
	scene_panel.delayed_requested.connect(_request_delayed)
	editor = TextEdit.new()
	editor.theme_type_variation = "ChallengeJson"
	editor.name = "JSON"
	editor.size_flags_vertical = SIZE_EXPAND_FILL
	editor.editable = false
	editor.placeholder_text = "选择一关查看或编辑关卡数据。"
	tabs.add_child(editor)
	map_options = VBoxContainer.new()
	var map_scroll: ScrollContainer = game._scroll(tabs, map_options)
	map_scroll.name = "关卡设置"
	var console := VBoxContainer.new()
	console.name = "场景控制台"
	tabs.add_child(console)
	console.add_child(game._label("每行一条命令。p1 是玩家，p2 是对手。", 14, game.TEXT))
	command_input = TextEdit.new()
	command_input.placeholder_text = "turn 5\nseed 32\nset p1 health 8\nunit p2 middle 巨蟹座 ALIVE\nzone p1 hand 军用无人机 能源解锁"
	command_input.size_flags_vertical = SIZE_EXPAND_FILL
	console.add_child(command_input)
	execute_command = game._button("执行场景命令")
	execute_command.pressed.connect(_execute_scene_command)
	console.add_child(execute_command)
	tabs.tab_changed.connect(func(index: int) -> void:
		if index == 0:
			_load_visual()
		elif index == 2:
			_render_map_options())
	title_input.text_changed.connect(func(value: String) -> void: _change_field("title", value))
	description_input.text_changed.connect(func(value: String) -> void: _change_field("description", value))
	seed_input.value_changed.connect(func(value: float) -> void: _change_field("randomState", int(value)))
	editor.text_changed.connect(func() -> void:
		if not loading and editor.editable:
			dirty = true
			save.disabled = false)
	game._send("/development/challenge-drafts")


func receive(payload: Dictionary) -> void:
	var saved := dirty
	data = payload
	var requested: String = payload.get("selectedId", selected_id)
	for level: Dictionary in data.get("levels", []):
		if level.id == requested:
			page_filter = level.get("pageId", "main")
			break
	_refresh_map_picker()
	_levels()
	_load_selected(requested)
	var trial_draft: Dictionary = game.challenge_trial_draft
	if not selected_id.is_empty() and trial_draft.get("id") == selected_id and editor.editable:
		record = trial_draft
		game.challenge_trial_draft = {}
		_write_record()
		if tabs.current_tab == 0:
			_load_visual()
		_render_map_options()
	if saved:
		notice.text = "草稿已保存。"


func _levels() -> void:
	var search := filter.text.strip_edges().to_lower()
	list.clear()
	for level: Dictionary in data.get("levels", []):
		if not page_filter.is_empty() and level.get("pageId", "main") != page_filter:
			continue
		if not search.is_empty() and not level.title.to_lower().contains(search) and not level.id.contains(search):
			continue
		var title: String = level.title + (" · 作者锁定" if level.id in data.protected else "")
		var index := list.add_item(title)
		list.set_item_metadata(index, level.id)
		list.set_item_tooltip(index, level.id)
		if level.id == selected_id:
			list.select(index)


func _choose(index: int) -> void:
	if game.waiting:
		_levels()
		return
	var next: String = list.get_item_metadata(index)
	if next != selected_id:
		_confirm_discard(_load_selected.bind(next))


func _load_selected(id: String) -> void:
	var matches: Array = data.get("levels", []).filter(func(item: Dictionary) -> bool: return item.id == id)
	selected_id = "" if matches.is_empty() else id
	loading = true
	dirty = false
	editor.text = "" if matches.is_empty() else JSON.stringify(matches[0], "\t", false)
	editor.editable = not matches.is_empty() and id not in data.protected
	remove_level.disabled = not editor.editable
	trial.disabled = matches.is_empty()
	record = matches[0].duplicate(true) if not matches.is_empty() else {}
	title_input.text = record.get("title", "")
	description_input.text = record.get("description", "")
	title_input.editable = editor.editable
	description_input.editable = editor.editable
	seed_input.get_parent_control().visible = record.has("scene")
	seed_input.editable = editor.editable
	seed_input.value = record.get("scene", {}).get("randomState", 0)
	scene_panel.load_scene(record.get("scene", {}), data.get("catalogue", {}), editor.editable)
	tabs.set_tab_disabled(0, not record.has("scene"))
	tabs.set_tab_disabled(3, not record.has("scene"))
	command_input.clear()
	command_input.editable = editor.editable
	execute_command.disabled = not editor.editable or not record.has("scene")
	tabs.current_tab = 0 if record.has("scene") else 1
	save.disabled = true
	notice.text = "" if matches.is_empty() else ("作者锁定 · 只读" if not editor.editable else id)
	_levels()
	loading = false
	_render_map_options()


func _refresh_map_picker() -> void:
	pages.clear()
	pages.add_item(game._message_text("全部地图页"))
	pages.set_item_metadata(0, "")
	for page: Dictionary in data.get("pages", []):
		pages.add_item(page.title)
		var index := pages.item_count - 1
		pages.set_item_metadata(index, page.id)
		if page.id == page_filter:
			pages.select(index)
	if pages.selected < 0:
		pages.select(0)
	_refresh_map_actions()


func _refresh_map_actions() -> void:
	kind_picker.clear()
	page_name.text = ""
	for page: Dictionary in data.get("pages", []):
		if page.id == page_filter:
			page_name.text = page.title
			for kind: String in ROUTES.get(page.get("layout", ""), LEVEL_KINDS.keys()):
				kind_picker.add_item(game._message_text(LEVEL_KINDS[kind]))
				kind_picker.set_item_metadata(kind_picker.item_count - 1, kind)
			break


func _map_selected(index: int) -> void:
	page_filter = pages.get_item_metadata(index)
	_refresh_map_actions()
	_levels()


func _map_action(operation: String) -> void:
	if game.waiting:
		return
	var payload := {"operation": operation, "pageId": page_filter, "title": page_name.text.strip_edges()}
	if operation == "delete-page":
		_confirm_delete("删除当前地图页？", payload)
	else:
		_confirm_discard(_change_catalogue.bind(payload))


func _open_map() -> void:
	var page_id := page_filter
	if page_id.is_empty() and not record.is_empty():
		page_id = record.get("pageId", "main")
	if page_id.is_empty():
		notice.text = game._message_text("请先选择地图页。")
		return
	var current_page: Dictionary = {}
	for page: Dictionary in data.get("pages", []):
		if page.id == page_id:
			current_page = page
			break
	if current_page.is_empty():
		return
	var view := AcceptDialog.new()
	view.title = current_page.title
	add_child(view)
	var map := preload("res://dev_challenge_map.gd").new()
	view.add_child(map)
	map.setup(game, data.get("map", []).filter(func(item: Dictionary) -> bool: return item.pageId == page_id),
		data.get("protected", []), current_page.has("layout"), selected_id)
	map.selected.connect(func(id: String) -> void:
		view.queue_free()
		if not game.waiting:
			_load_selected(id))
	map.moved.connect(func(id: String, position_data: Dictionary) -> void:
		view.queue_free()
		_change_catalogue({"operation": "move-level", "id": id, "position": position_data}))
	view.confirmed.connect(view.queue_free)
	view.canceled.connect(view.queue_free)
	view.popup_centered_ratio(0.82)


func _create_level() -> void:
	if kind_picker.selected < 0:
		notice.text = "请先选择新关卡所在的地图页。"
		return
	_confirm_discard(_change_catalogue.bind({"operation": "create-level", "pageId": page_filter,
		"kind": kind_picker.get_item_metadata(kind_picker.selected)}))


func _delete_level() -> void:
	if editor.editable:
		_confirm_delete("删除这道挑战关卡？", {"operation": "delete-level", "id": selected_id})


func _confirm_delete(title: String, payload: Dictionary) -> void:
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = game._message_text(title)
	add_child(dialog)
	dialog.confirmed.connect(_change_catalogue.bind(payload))
	dialog.confirmed.connect(dialog.queue_free)
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _change_catalogue(payload: Dictionary) -> void:
	if not game.waiting:
		game._send("/development/challenge-drafts", HTTPClient.METHOD_POST,
			payload.merged({"revision": data.get("revision")}))


func _render_map_options() -> void:
	game._clear(map_options)
	if tabs.current_tab == 2 and not editor.text.is_empty():
		var draft: Variant = JSON.parse_string(editor.text)
		if draft is Dictionary:
			record = draft
	if record.is_empty():
		return
	var map_choice := {}
	for page: Dictionary in data.get("pages", []):
		if record.get("kind", "") in ROUTES.get(page.get("layout", ""), LEVEL_KINDS.keys()):
			map_choice[page.id] = page.title
	_map_field("地图页", map_choice, record.get("pageId", "main"), "pageId")
	var prerequisites := {"": "无前置关卡"}
	for level: Dictionary in data.get("levels", []):
		if level.id != selected_id:
			prerequisites[level.id] = level.title
	_map_field("前置关卡", prerequisites, record.get("prerequisiteId", ""), "prerequisiteId")
	var catalogue: Dictionary = data.get("catalogue", {})
	var skins: Dictionary = catalogue.get("skins", {})
	_map_field("敌方牌手皮肤", skins, record.get("opponentSkin", "Daniel"), "opponentSkin")
	if record.has("scene"):
		_map_field("难度", {"": "未标注", "easy": "简单", "medium": "中等", "hard": "困难"}, record.get("difficulty", ""), "difficulty")
	if record.get("kind") == "survive":
		_setting_number("敌方固定伤害", int(record.get("damage", 1)), 1, 99999, _set_fixed_damage)
	var position_data: Dictionary = record.get("position", {"x": 50, "y": 50})
	for axis: String in ["x", "y"]:
		var line := HBoxContainer.new()
		map_options.add_child(line)
		line.add_child(game._label("地图坐标 " + axis.to_upper(), 14, game.TEXT))
		var number := SpinBox.new()
		number.max_value = 100
		number.value = position_data[axis]
		number.editable = editor.editable
		number.value_changed.connect(func(value: float) -> void:
			position_data[axis] = int(value)
			_change_field("position", position_data))
		line.add_child(number)
	if record.get("kind") in ["duel", "fixed"]:
		_deck_template("敌方套牌", catalogue.get("exampleDecks", []), "opponent")
	if record.get("kind") == "fixed":
		_deck_template("己方套牌", catalogue.get("exampleDecks", []), "player")
	_reward_options(catalogue.get("rewardChoices", {}))


func _reward_options(choices: Dictionary) -> void:
	var section: VBoxContainer = game._settings_section(map_options, "首通奖励")
	var reward: Dictionary = record.get("reward", {})
	var prizes: Array = (reward.get("rewards", []) if reward.get("type") == "bundle" else ([] if reward.is_empty() else [reward])).duplicate(true)
	for index in range(prizes.size()):
		var prize: Dictionary = prizes[index]
		var row := HFlowContainer.new()
		section.add_child(row)
		var types := _option(row, PRIZE_KINDS, prize.type)
		types.item_selected.connect(func(selected: int) -> void:
			var kind: String = types.get_item_metadata(selected)
			prizes[index] = {"type": kind, "amount": 1} if kind == "coins" else {"type": kind, "id": "", "amount": 1}
			_store_rewards(prizes, true))
		if prize.type != "coins":
			var ids: Dictionary = {"": "请选择奖励内容"}
			ids.merge(choices.get(prize.type, {}))
			var id := _option(row, ids, prize.get("id", ""))
			id.item_selected.connect(func(selected: int) -> void:
				prize.id = id.get_item_metadata(selected)
				prize.erase("claimLevel")
				_store_rewards(prizes))
		if prize.type in ["coins", "card"]:
			var count := SpinBox.new()
			count.min_value = 1
			count.max_value = 9007199254740991.0
			count.value = int(prize.get("amount", 1))
			count.editable = editor.editable
			count.custom_minimum_size.x = 100
			count.value_changed.connect(func(value: float) -> void:
				prize.amount = int(value)
				_store_rewards(prizes))
			row.add_child(count)
		var remove: Button = game._button("移除奖励")
		remove.disabled = not editor.editable
		remove.pressed.connect(func() -> void:
			prizes.remove_at(index)
			_store_rewards(prizes, true))
		row.add_child(remove)
	var add: Button = game._button("添加奖励")
	add.disabled = not editor.editable
	add.pressed.connect(func() -> void:
		prizes.append({"type": "coins", "amount": 500})
		_store_rewards(prizes, true))
	section.add_child(add)


func _store_rewards(prizes: Array, refresh := false) -> void:
	var reward: Variant = null if prizes.is_empty() else (prizes[0] if prizes.size() == 1 else {"type": "bundle", "rewards": prizes})
	_change_field("reward", reward)
	if refresh:
		_render_map_options.call_deferred()


func _set_fixed_damage(value: float) -> void:
	_change_field("damage", int(value))


func _setting_number(title: String, current: int, low: int, high: int, callback: Callable) -> void:
	var line := HBoxContainer.new()
	map_options.add_child(line)
	line.add_child(game._label(title, 14, game.TEXT))
	var picker := SpinBox.new()
	picker.min_value = low
	picker.max_value = high
	picker.value = current
	picker.editable = editor.editable
	picker.value_changed.connect(callback)
	line.add_child(picker)


func _deck_template(title: String, decks: Array, key: String) -> void:
	var row := HBoxContainer.new()
	map_options.add_child(row)
	row.add_child(game._label(title, 14, game.TEXT))
	var options := {"": "载入样本套牌"}
	for deck: Dictionary in decks:
		options[deck.id] = deck.name
	var picker := _option(row, options, "")
	picker.item_selected.connect(func(index: int) -> void:
		var choice: String = picker.get_item_metadata(index)
		for deck: Dictionary in decks:
			if deck.id == choice:
				_change_field(key, {"units": deck.units, "cards": deck.cards})
				break)


func _map_field(title: String, choices: Dictionary, current: String, key: String) -> void:
	var line := HBoxContainer.new()
	map_options.add_child(line)
	line.add_child(game._label(title, 14, game.TEXT))
	var picker := _option(line, choices, current)
	picker.item_selected.connect(func(index: int) -> void: _change_field(key, picker.get_item_metadata(index)))


func _option(parent: Control, choices: Dictionary, current: String) -> OptionButton:
	var picker := OptionButton.new()
	parent.add_child(picker)
	picker.disabled = not editor.editable
	for value: String in choices:
		picker.add_item(game._message_text(choices[value]))
		var index := picker.item_count - 1
		picker.set_item_metadata(index, value)
		if current == value:
			picker.select(index)
	return picker


func _change_field(field: String, value: Variant) -> void:
	if loading or not editor.editable:
		return
	var parsed: Variant = record if tabs.current_tab == 0 else JSON.parse_string(editor.text)
	if not parsed is Dictionary:
		notice.text = "请先修正关卡 JSON，再修改表单字段。"
		return
	record = parsed
	if field == "randomState":
		if not record.get("scene") is Dictionary:
			return
		record.scene.randomState = value
	elif (value is String and value.is_empty() and field in ["prerequisiteId", "difficulty"]) or (field == "reward" and value == null):
		record.erase(field)
	else:
		record[field] = value
	_write_record()


func _load_visual() -> void:
	if loading:
		return
	var parsed: Variant = JSON.parse_string(editor.text)
	if not parsed is Dictionary or not parsed.get("scene") is Dictionary:
		notice.text = "请在 JSON 页修正场面数据。"
		scene_panel.load_scene({}, data.get("catalogue", {}), false)
		return
	record = parsed
	loading = true
	title_input.text = record.get("title", "")
	description_input.text = record.get("description", "")
	seed_input.set_value_no_signal(record.scene.get("randomState", 0))
	loading = false
	scene_panel.load_scene(record.scene, data.get("catalogue", {}), editor.editable)


func _write_record() -> void:
	editor.text = JSON.stringify(record, "\t", false)
	dirty = true
	save.disabled = false


func _start_trial() -> void:
	if selected_id.is_empty() or game.waiting:
		return
	var draft := {}
	if dirty and editor.editable:
		var parsed: Variant = JSON.parse_string(editor.text)
		if not parsed is Dictionary:
			notice.text = game._message_text("请先修正关卡 JSON，再试跑。")
			return
		draft = parsed
	game._start_offline_level("challenge-trial", selected_id, "", draft)


func _request_delayed(card: String, caster: String, target: String) -> void:
	if game.waiting or not editor.editable or not record.has("scene"):
		return
	var payload := {"id": selected_id, "card": card, "caster": caster, "scene": record.scene}
	if not target.is_empty():
		payload.target = target
	game._send("/development/challenge-delayed", HTTPClient.METHOD_POST, payload)


func receive_delayed(payload: Dictionary) -> void:
	if payload.get("id") != selected_id or not editor.editable:
		return
	if tabs.current_tab == 0:
		scene_panel.apply_delayed(payload.effects)
	else:
		var parsed: Variant = JSON.parse_string(editor.text)
		if parsed is Dictionary and parsed.get("scene") is Dictionary:
			record = parsed
			record.scene.merge(payload.effects, true)
			_write_record()


func _execute_scene_command() -> void:
	if game.waiting or not editor.editable or command_input.text.strip_edges().is_empty():
		return
	var draft: Variant = JSON.parse_string(editor.text)
	if draft is Dictionary and draft.get("scene") is Dictionary:
		game._send("/development/challenge-scene-command", HTTPClient.METHOD_POST,
			{"id": selected_id, "command": command_input.text, "scene": draft.scene})


func receive_scene_command(payload: Dictionary) -> void:
	var draft: Variant = JSON.parse_string(editor.text)
	if payload.get("id") != selected_id or not editor.editable or not draft is Dictionary:
		return
	record = draft
	record.scene = payload.scene
	_write_record()
	notice.text = game._message_text("已更新当前场景。")


func _persist() -> void:
	if not editor.editable or not dirty or game.waiting:
		return
	var parser := JSON.new()
	if parser.parse(editor.text) != OK or not parser.data is Dictionary:
		notice.text = "JSON 格式有误 · 第 %d 行  %s" % [parser.get_error_line() + 1, parser.get_error_message()]
		return
	game._send("/development/challenge-drafts", HTTPClient.METHOD_POST,
		{"id": selected_id, "draft": parser.data, "revision": data.revision})


func _confirm_discard(action: Callable) -> void:
	if not dirty:
		action.call()
		return
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = "放弃当前尚未保存的关卡改动？"
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		action.call()
		dialog.queue_free())
	dialog.canceled.connect(func() -> void:
		_levels()
		dialog.queue_free())
	dialog.popup_centered()
