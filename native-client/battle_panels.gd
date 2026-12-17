extends Control

var training: Control
var choice_layer: Control
var glossary_layer: Control
var choice_description: VBoxContainer
var choice_error: Label
var choice_clock: Label


func setup(controller: Control) -> void:
	training = controller
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


func show_choice(choice: Dictionary) -> void:
	clear_choice()
	if choice.is_empty():
		return
	var view := _overlay()
	choice_layer = view.overlay
	move_child(choice_layer, 0)
	var page: VBoxContainer = view.page
	var header := _header(page, choice.label + " · " + choice.title)
	choice_clock = training._label("", 15, training.GOLD)
	header.add_child(choice_clock)
	var stash: Button = training._button("暂时隐藏")
	stash.name = "HideChoice"
	stash.pressed.connect(training._stash_choice)
	header.add_child(stash)
	stash.grab_focus()
	choice_error = training._label("", 14, training.RED)
	choice_error.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	choice_error.hide()
	page.add_child(choice_error)
	if choice.has("cipher"):
		var context: VBoxContainer = VBoxContainer.new()
		page.add_child(context)
		_paragraph(context, "触发原因　" + str(choice.cipher.cause))
		_paragraph(context, "触发对象　" + str(choice.cipher.target))
	var content := HBoxContainer.new()
	content.add_theme_constant_override("separation", 10)
	content.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_child(content)
	var candidate_frame: PanelContainer = training._panel(content, Color("#142b42"), training.EDGE, 10)
	candidate_frame.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var rows := VBoxContainer.new()
	rows.name = "ChoiceRows"
	rows.add_theme_constant_override("separation", 8)
	candidate_frame.add_child(rows)
	var inspector: PanelContainer = training._panel(content, Color("#11243a"), training.EDGE, 10)
	inspector.custom_minimum_size.x = 205
	choice_description = VBoxContainer.new()
	choice_description.add_theme_constant_override("separation", 8)
	training._scroll(inspector, choice_description)
	_paragraph(choice_description, "将指针移到牌面上查看说明。")

	var actionable: Array = choice.options.filter(func(option: Dictionary) -> bool: return not option.decline)
	var items: Array = actionable.filter(func(option: Dictionary) -> bool: return option.kind != "text" or option.has("art"))
	var commands: Array = actionable.filter(func(option: Dictionary) -> bool: return not items.has(option))
	var per_row := ceili(items.size() / 2.0) if items.size() > 4 else maxi(1, items.size())
	for offset in range(0, items.size(), per_row):
		var row := HBoxContainer.new()
		row.name = "ChoiceFaces"
		row.add_theme_constant_override("separation", 7)
		row.size_flags_vertical = Control.SIZE_EXPAND_FILL
		rows.add_child(row)
		for option: Dictionary in items.slice(offset, offset + per_row):
			_choice_face(row, option)
	if not commands.is_empty():
		var navigation := HFlowContainer.new()
		navigation.name = "ChoiceCommands"
		page.add_child(navigation)
		for option: Dictionary in commands:
			_choice_button(navigation, option, str(option.get("label", option.get("name", ""))))
	if choice.has("cipher"):
		var footer := HBoxContainer.new()
		page.add_child(footer)
		for option: Dictionary in choice.options:
			if option.decline:
				_choice_button(footer, option, "放弃发动")
				_choice_button(footer, option, "本次事件链不再询问", true)
				break


func _choice_face(row: HBoxContainer, option: Dictionary) -> void:
	var title := str(option.get("label", option.get("name", "")))
	var button := _choice_button(row, option, "")
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.size_flags_vertical = Control.SIZE_EXPAND_FILL
	button.tooltip_text = title
	var body := VBoxContainer.new()
	body.mouse_filter = Control.MOUSE_FILTER_IGNORE
	button.add_child(body)
	body.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 6)
	var aspect := AspectRatioContainer.new()
	aspect.ratio = 1.0 if option.kind == "text" else 0.75
	aspect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	aspect.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(aspect)
	var illustration: Texture2D = training._portrait(option.get("art", ""))
	if illustration:
		if option.kind == "text":
			aspect.add_child(training._picture(illustration, TextureRect.STRETCH_KEEP_ASPECT_CENTERED))
		else:
			var face = training._card_surface(illustration, training._card_kind_rim(option.get("typeLabel", ""), training.EDGE),
				option.kind == "unit")
			if option.kind == "unit":
				face.art_surface = "choice"
			aspect.add_child(face)
	else:
		var symbol: Label = training._label("◇", 26, training.CYAN)
		symbol.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		symbol.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		aspect.add_child(symbol)
	var name: Label = training._label(title, 14, training.TEXT)
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	body.add_child(name)
	var metadata := str(option.get("attributes", option.get("typeLabel", "")))
	if option.kind == "text":
		metadata = "展示项"
	elif option.has("target"):
		metadata += " · " + str(option.target)
	metadata += training._card_mark_text(option.get("marks", []))
	var detail: Label = training._label(metadata, 12, training.MUTED)
	detail.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	detail.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	body.add_child(detail)
	button.mouse_entered.connect(_inspect_choice.bind(option))
	button.focus_entered.connect(_inspect_choice.bind(option))


func _choice_button(parent: Container, option: Dictionary, label: String, mute_wave: bool = false) -> Button:
	var button: Button = training._button(label)
	button.set_meta("choice_id", option.id)
	button.set_meta("mute_wave", mute_wave)
	button.pressed.connect(training._choose_option.bind(option.id, mute_wave))
	parent.add_child(button)
	return button


func _inspect_choice(option: Dictionary) -> void:
	training._clear(choice_description)
	var title := str(option.get("name", option.get("label", "")))
	choice_description.add_child(training._label(title, 16, training.GOLD))
	if option.has("target"):
		_paragraph(choice_description, "触发对象　" + str(option.target))
	if option.has("attributes"):
		_paragraph(choice_description, option.attributes)
	if option.has("description"):
		_paragraph(choice_description, option.description)
	var details: Dictionary = option.get("details", {})
	var keywords: Array = details.get("keywords", []) + option.get("keywords", [])
	var seen := {}
	for keyword: Dictionary in keywords:
		if not seen.has(keyword.name):
			seen[keyword.name] = true
			_keyword_definition(choice_description, keyword)


func open_glossary(entries: Array, selected: Dictionary = {}) -> void:
	close_glossary()
	var view := _overlay()
	glossary_layer = view.overlay
	var page: VBoxContainer = view.page
	var header := _header(page, "关键词说明" if selected.is_empty() else str(selected.name))
	var close: Button = training._button("关闭")
	close.name = "CloseGlossary"
	close.pressed.connect(close_glossary)
	header.add_child(close)
	var definitions := VBoxContainer.new()
	definitions.add_theme_constant_override("separation", 10)
	training._scroll(page, definitions)
	if not selected.is_empty():
		_keyword_definition(definitions, selected)
	else:
		for keyword: Dictionary in entries:
			_keyword_definition(definitions, keyword)
	close.grab_focus()


func _keyword_definition(parent: Container, keyword: Dictionary) -> void:
	parent.add_child(training._label(keyword.name, 14, training.GOLD))
	_paragraph(parent, keyword.meaning)


func _paragraph(parent: Container, text: String) -> void:
	if text.is_empty():
		return
	var label: Label = training._label(text, 14, training.TEXT)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)


func _header(parent: Container, title: String) -> HBoxContainer:
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 8)
	parent.add_child(header)
	var heading: Label = training._label(title, 18, training.CYAN)
	heading.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(heading)
	return header


func _overlay() -> Dictionary:
	var overlay := ColorRect.new()
	overlay.color = Color("#060e1bc9")
	overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(overlay)
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", training._style(Color("#0c1a2e"), training.EDGE, 9, 2, 14))
	training._dress_window(panel)
	overlay.add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 22)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 8)
	panel.add_child(page)
	return {"overlay": overlay, "page": page}


func clear_choice() -> void:
	if is_instance_valid(choice_layer):
		remove_child(choice_layer)
		choice_layer.queue_free()
		choice_layer = null
		choice_error = null
		choice_clock = null


func set_choice_seconds(seconds: int) -> void:
	if is_instance_valid(choice_clock):
		choice_clock.text = "%d 秒" % seconds


func show_choice_error(message: String) -> void:
	if is_instance_valid(choice_error):
		choice_error.text = message
		choice_error.show()


func cycle_focus(backward: bool, surface: Control = null) -> bool:
	var layer := surface if is_instance_valid(surface) else (glossary_layer if is_instance_valid(glossary_layer) else choice_layer)
	if not is_instance_valid(layer):
		return false
	var buttons := layer.find_children("*", "Button", true, false).filter(func(node): return not node.disabled and node.is_visible_in_tree())
	if not buttons.is_empty():
		var focus := get_viewport().gui_get_focus_owner()
		var current := buttons.find(focus)
		var next := wrapi(current + (-1 if backward else 1), 0, buttons.size()) if current >= 0 else 0
		buttons[next].grab_focus()
	return true


func close_glossary() -> void:
	if is_instance_valid(glossary_layer):
		remove_child(glossary_layer)
		glossary_layer.queue_free()
		glossary_layer = null
