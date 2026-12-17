extends VBoxContainer

var game: Control
var data: Dictionary
var selected: Dictionary
var followup: CheckBox
var target: CheckBox
var card: Control
var units: OptionButton
var options: HFlowContainer
var buttons: Dictionary
var summary: Label


func setup(controller: Control) -> void:
	game = controller
	var sides := HBoxContainer.new()
	sides.size_flags_vertical = SIZE_EXPAND_FILL
	sides.add_theme_constant_override("separation", 13)
	add_child(sides)
	var stage: VBoxContainer = game._settings_section(sides, "卡绘")
	stage.get_parent().custom_minimum_size.x = 244
	units = OptionButton.new()
	units.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	stage.add_child(units)
	units.item_selected.connect(func(_index: int) -> void: _render())
	var center := CenterContainer.new()
	center.size_flags_vertical = SIZE_EXPAND_FILL
	stage.add_child(center)
	card = game._card_surface(null, game.EDGE, true)
	card.ornament = game._portrait(game.ui_theme.asset("frame", "unit-frame"))
	card.custom_minimum_size = Vector2(214, 285)
	center.add_child(card)
	summary = game._label("", 15, game.GOLD)
	stage.add_child(summary)

	var controls: VBoxContainer = game._settings_section(sides, "选择要查看的关键词")
	controls.get_parent().size_flags_horizontal = SIZE_EXPAND_FILL
	var choose := HFlowContainer.new()
	controls.add_child(choose)
	for id in ["全选", "清空"]:
		var button: Button = game._button(id)
		button.pressed.connect(func() -> void:
			for key: String in selected:
				selected[key] = id == "全选"
				buttons[key].set_pressed_no_signal(selected[key])
			_render())
		choose.add_child(button)
	options = HFlowContainer.new()
	controls.add_child(options)
	followup = _toggle(controls, "模拟已攻击一次且可再次攻击")
	target = _toggle(controls, "模拟用牌寻找目标")
	game._send("/development/keyword-preview")


func _toggle(parent: Container, title: String) -> CheckBox:
	var button := CheckBox.new()
	button.text = game._message_text(title)
	button.button_pressed = true
	button.toggled.connect(func(_enabled: bool) -> void: _render())
	parent.add_child(button)
	return button


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		summary.text = payload.get("error", "无法读取关键词。")
		return
	data = payload
	for unit: Dictionary in data.units:
		units.add_item(unit.name)
		units.set_item_metadata(units.item_count - 1, unit.id)
	for keyword: Dictionary in data.keywords:
		var button: Button = game._button(keyword.name)
		button.toggle_mode = true
		button.tooltip_text = keyword.meaning
		selected[keyword.id] = keyword.id == "taunt"
		button.set_pressed_no_signal(selected[keyword.id])
		button.toggled.connect(func(enabled: bool) -> void:
			selected[keyword.id] = enabled
			_render())
		options.add_child(button)
		buttons[keyword.id] = button
	_render()


func _render() -> void:
	if data.is_empty():
		return
	var keywords: Array = data.keywords.filter(func(keyword: Dictionary) -> bool: return selected.get(keyword.id, false))
	if units.selected >= 0:
		card.artwork = game._portrait(str(units.get_selected_metadata()))
	card.dormant = selected.get("sleep", false)
	card.sleep_count = 3
	card.badges = game._keyword_badges(keywords)
	followup.disabled = not selected.get("frenzy", false)
	target.disabled = not selected.get("cardImmune", false)
	game._set_keyword_layers(card, keywords, followup.button_pressed, target.button_pressed)
	card.queue_redraw()
	var count := keywords.size() - (1 if selected.get("frenzy", false) and not followup.button_pressed else 0)
	summary.text = "%d / %d 个图层" % [count, data.keywords.size()]
