extends VBoxContainer

var game: Control
var send: Callable
var body: VBoxContainer
var sections: Dictionary
var visibility: Dictionary
var restrictions: VBoxContainer
var restriction_data: Dictionary = {}
var restriction_status: Label


func setup(controller: Control, submit: Callable) -> void:
	game = controller
	send = submit
	body = VBoxContainer.new()
	add_child(body)
	var panel: VBoxContainer = game._settings_section(self, "临时禁用")
	_save_button(panel, "读取临时禁用设置", func() -> void: send.call("shared-restriction-policy", {}))
	restriction_status = game._label("", 14, game.TEXT)
	panel.add_child(restriction_status)
	restrictions = VBoxContainer.new()
	panel.add_child(restrictions)


func load_settings(data: Dictionary) -> void:
	game._clear(body)
	for key: String in ["activity", "matchRewards", "missionRewards"]:
		var title: String = {"activity": "活动模式配置", "matchRewards": "对局金币奖励", "missionRewards": "任务金币奖励"}[key]
		sections[key] = game._settings_section(body, title)
		var area := VBoxContainer.new()
		area.visible = visibility.get(key, false)
		var open: Button = game._button("收起" if area.visible else "展开")
		sections[key].add_child(open)
		sections[key].add_child(area)
		open.pressed.connect(func() -> void:
			area.visible = not area.visible
			visibility[key] = area.visible
			open.text = game._message_text("收起" if area.visible else "展开"))
		match key:
			"activity": _activity(area, data)
			"matchRewards": _match_rewards(area, data.get(key, {}))
			"missionRewards": _mission_rewards(area, data.get("missions", []), data.get(key, {}))


func _label(parent: Control, title: String) -> void:
	var label: Label = game._label(title, 14, game.TEXT)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)


func _save_button(parent: Control, title: String, action: Callable) -> void:
	var button: Button = game._button(title)
	button.pressed.connect(action)
	parent.add_child(button)


func _number(parent: Control, title: String, value: float, maximum: float, minimum := 0.0, step := 1.0) -> SpinBox:
	_label(parent, title)
	var field := SpinBox.new()
	field.min_value = minimum
	field.max_value = maximum
	field.step = step
	field.value = value
	parent.add_child(field)
	return field


func _option(options: OptionButton, options_data: Array, selected: String) -> void:
	for item: Dictionary in options_data:
		options.add_item(item.name)
		var index := options.item_count - 1
		options.set_item_metadata(index, item.id)
		if item.id == selected:
			options.select(index)


func _activity(area: Control, payload: Dictionary) -> void:
	var activity: Dictionary = payload.get("activity", {})
	var rules: Dictionary = payload.get("rules", {})
	if rules.is_empty():
		_label(area, "活动配置暂不可用。")
		return
	var open := CheckBox.new()
	open.text = game._message_text("开放活动")
	open.button_pressed = activity.get("open", false)
	area.add_child(open)
	_label(area, "关卡名称")
	var title := LineEdit.new()
	title.max_length = 50
	title.text = activity.get("title", "限时活动")
	area.add_child(title)
	_label(area, "特殊规则")
	var rule := OptionButton.new()
	area.add_child(rule)
	var rule_options: Array = []
	for id: String in rules:
		rule_options.append({"id": id, "name": game._message_text(rules[id])})
	_option(rule, rule_options, activity.get("rule", "emptyHand"))
	_label(area, "人机对手套牌")
	var deck := OptionButton.new()
	area.add_child(deck)
	var choices: Array = [{"id": "", "name": "第一套可用示例套牌"}]
	choices.append_array(payload.get("decks", []))
	_option(deck, choices, activity.get("opponentId", ""))
	_save_button(area, "保存活动", func() -> void:
		var value := {"open": open.button_pressed, "title": title.text.strip_edges(), "rule": rule.get_selected_metadata()}
		if deck.get_selected_metadata() != "":
			value.opponentId = deck.get_selected_metadata()
		send.call("save-native-release-settings", {"settings": {"activity": value}}))


func _match_rewards(area: Control, saved: Dictionary) -> void:
	if saved.is_empty():
		_label(area, "金币奖励配置暂不可用。")
		return
	var modes := {"casual": "匹配", "ranked": "排位", "arena": "传统", "activity": "活动", "plaza": "广场经典",
		"plazaArena": "广场传统", "plazaActivity": "广场活动", "localAi": "本地人机"}
	var outcomes := {"win": "胜利", "loss": "失败", "draw": "平局"}
	var fields: Dictionary = {}
	for mode: String in modes:
		var row := HFlowContainer.new()
		area.add_child(row)
		_label(row, modes[mode])
		fields[mode] = {}
		for outcome: String in outcomes:
			fields[mode][outcome] = _number(row, outcomes[outcome], saved.get(mode, {}).get(outcome, 0), 1000000.0)
	var rules := HFlowContainer.new()
	area.add_child(rules)
	var tip := _number(rules, "广场小费比例（%）", saved.get("plazaTipPercent", 0), 100.0, 0.0, 0.1)
	var reward_round := _number(rules, "主动投降发奖起始轮数", saved.get("surrenderRewardRound", 7), 9007199254740991.0, 1.0)
	_save_button(area, "保存金币奖励", func() -> void:
		var rewards := {"plazaTipPercent": tip.value, "surrenderRewardRound": int(reward_round.value)}
		for mode: String in fields:
			rewards[mode] = {}
			for outcome: String in fields[mode]:
				rewards[mode][outcome] = int(fields[mode][outcome].value)
		send.call("save-native-release-settings", {"settings": {"matchRewards": rewards}}))


func _mission_rewards(area: Control, choices: Array, saved: Dictionary) -> void:
	var fields: Dictionary = {}
	for mission: Dictionary in choices:
		var row := HFlowContainer.new()
		area.add_child(row)
		fields[mission.id] = _number(row, mission.name, saved.get(mission.id, mission.gold), 1000000.0)
	_save_button(area, "保存任务金币奖励", func() -> void:
		var rewards := {}
		for id: String in fields:
			rewards[id] = int(fields[id].value)
		send.call("save-native-release-settings", {"settings": {"missionRewards": rewards}}))


func load_restrictions(data: Dictionary, saved := false) -> void:
	if not saved:
		restriction_data = data
	var found: Variant = data.get("policy")
	var fallback: Dictionary = restriction_data.get("activeRestrictions", {})
	var draft := (found as Dictionary).duplicate(true) if found is Dictionary else {
		"cards": fallback.get("cards", []).duplicate(), "skins": fallback.get("skins", []).duplicate(), "skinSexinessLimit": null}
	game._clear(restrictions)
	var points := HFlowContainer.new()
	restrictions.add_child(points)
	var limit := _number(points, "皮肤尺度上限（0 为不限）", int(draft.skinSexinessLimit) if draft.skinSexinessLimit != null else 0, 10.0)
	limit.value_changed.connect(func(value: float) -> void: draft.skinSexinessLimit = int(value) if value > 0 else null)
	_save_button(points, "保存临时禁用设置", func() -> void:
		send.call("save-shared-restriction-policy", {"policy": draft}))
	restriction_status.text = "已保存，更新联机服后生效。" if saved else "调整后保存，更新联机服后生效。"
	for kind: String in ["cards", "skins"]:
		var group: VBoxContainer = game._settings_section(restrictions, "卡牌" if kind == "cards" else "牌手皮肤")
		var options: Array = restriction_data.get(kind, [])
		var row := HFlowContainer.new()
		group.add_child(row)
		var query := LineEdit.new()
		query.placeholder_text = "搜索名称或编号"
		row.add_child(query)
		var pick := OptionButton.new()
		row.add_child(pick)
		var disabled := HFlowContainer.new()
		group.add_child(disabled)
		var redraw := func() -> void:
			game._clear(disabled)
			for id: String in draft[kind]:
				var names := options.filter(func(option: Dictionary) -> bool: return option.id == id)
				_save_button(disabled, "恢复使用 · " + str(id if names.is_empty() else names[0].name), func() -> void:
					draft[kind].erase(id)
					_fill_restrictions(pick, options, draft[kind], query.text)
					for button: Button in disabled.get_children():
						if button.text.ends_with(str(id if names.is_empty() else names[0].name)): button.queue_free())
			_fill_restrictions(pick, options, draft[kind], query.text)
		query.text_changed.connect(func(value: String) -> void: _fill_restrictions(pick, options, draft[kind], value))
		_save_button(row, "暂时禁用", func() -> void:
			if pick.selected >= 0:
				draft[kind].append(pick.get_selected_metadata())
				redraw.call())
		redraw.call()


func _fill_restrictions(picker: OptionButton, options: Array, disabled: Array, search: String) -> void:
	picker.clear()
	var filter := search.strip_edges().to_lower()
	for item: Dictionary in options:
		if item.id in disabled or (not filter.is_empty() and not (str(item.name) + " " + str(item.id)).to_lower().contains(filter)):
			continue
		picker.add_item(str(item.name))
		picker.set_item_metadata(picker.item_count - 1, item.id)
