extends VBoxContainer

var game: Control
var decks: Array
var revision := ""
var selected_id := ""
var choices: OptionButton
var title: LineEdit
var english_title: LineEdit
var code: TextEdit
var status: Label
var ready_to_edit := false


func setup(controller: Control) -> void:
	game = controller
	var top := HBoxContainer.new()
	add_child(top)
	choices = OptionButton.new()
	choices.size_flags_horizontal = SIZE_EXPAND_FILL
	choices.item_selected.connect(_select)
	top.add_child(choices)
	_button(top, "重新加载", func() -> void: game._send("/development/example-decks"))
	_button(top, "新建示例套牌", _select.bind(0))
	title = _entry("套牌名称", 60)
	english_title = _entry("英文名称", 80)
	code = TextEdit.new()
	code.placeholder_text = game._message_text("粘贴套牌码")
	code.custom_minimum_size.y = 96
	code.size_flags_vertical = SIZE_EXPAND_FILL
	code.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	add_child(code)
	var actions := HFlowContainer.new()
	add_child(actions)
	_button(actions, "保存示例套牌", _save)
	_button(actions, "复制套牌码", func() -> void: DisplayServer.clipboard_set(code.text))
	_button(actions, "删除示例套牌", _confirm_delete)
	status = game._label("", 14, game.MUTED)
	add_child(status)
	game._send("/development/example-decks")


func _entry(label: String, limit: int) -> LineEdit:
	var field := LineEdit.new()
	field.placeholder_text = game._message_text(label)
	field.max_length = limit
	add_child(field)
	return field


func _button(parent: Control, label: String, action: Callable) -> void:
	var button: Button = game._button(label)
	button.pressed.connect(action)
	parent.add_child(button)


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", game._message_text("无法读取示例套牌。")))
		return
	var saved: bool = ready_to_edit and revision != payload.revision
	ready_to_edit = true
	decks = payload.decks
	revision = payload.revision
	choices.clear()
	choices.add_item(game._message_text("新建示例套牌"))
	var index := 0
	for deck: Dictionary in decks:
		choices.add_item(deck.name)
		if deck.id == selected_id or saved and selected_id.is_empty() and deck.name == title.text.strip_edges():
			index = choices.item_count - 1
	_select(index)
	status.text = game._message_text("已保存") if saved else ""


func _select(index: int) -> void:
	choices.select(index)
	var deck: Dictionary = decks[index - 1] if index > 0 else {}
	selected_id = deck.get("id", "")
	title.text = deck.get("name", "")
	english_title.text = deck.get("englishName", "")
	code.text = deck.get("code", "")


func _save() -> void:
	if ready_to_edit and not game.waiting:
		game._send("/development/example-decks", HTTPClient.METHOD_POST,
			{"operation": "save", "revision": revision, "id": selected_id, "name": title.text,
				"englishName": english_title.text, "code": code.text.strip_edges()})


func _confirm_delete() -> void:
	if not ready_to_edit or game.waiting or selected_id.is_empty():
		return
	var id := selected_id
	var prompt := ConfirmationDialog.new()
	prompt.dialog_text = game._message_text("删除这套示例套牌？")
	add_child(prompt)
	prompt.confirmed.connect(func() -> void:
		game._send("/development/example-decks", HTTPClient.METHOD_POST, {"operation": "delete", "revision": revision, "id": id})
		prompt.queue_free())
	prompt.canceled.connect(prompt.queue_free)
	prompt.popup_centered()
