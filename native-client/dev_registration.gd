extends VBoxContainer

var game: Control
var pending := ""
var panel: VBoxContainer
var status: Label
var mode := "skin"
var revision: Variant
var registration: Dictionary
var card_entries: Dictionary
var catalogue: Array
var catalogue_edit: OptionButton
var selected_skin := ""
var selected_card := ""
var skin_id: LineEdit
var skin_name: LineEdit
var artwork: LineEdit
var english_name: LineEdit
var card_fields: Dictionary
var classification: Dictionary
var classification_defaults: Dictionary
var skin_gender: OptionButton
var skin_score: SpinBox
var skin_english: LineEdit


func setup(controller: Control) -> void:
	game = controller
	var content := VBoxContainer.new()
	game._scroll(self, content)
	var actions := HFlowContainer.new()
	content.add_child(actions)
	_button(actions, "牌手皮肤登记", _switch.bind("skin"))
	_button(actions, "卡牌文案", _switch.bind("card"))
	_button(actions, "重新读取", _switch.bind(""))
	status = game._label("", 14, game.TEXT)
	content.add_child(status)
	panel = VBoxContainer.new()
	content.add_child(panel)
	_switch("skin")


func _button(parent: Control, title: String, action: Callable) -> void:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(action)


func _entry(parent: Control, title: String, limit: int) -> LineEdit:
	parent.add_child(game._label(title, 14, game.TEXT))
	var field := LineEdit.new()
	field.max_length = limit
	field.custom_minimum_size.x = 150
	parent.add_child(field)
	return field


func _send(command: String, fields: Dictionary) -> void:
	if game.waiting:
		return
	pending = command
	game._send("/development/online-release", HTTPClient.METHOD_POST, fields.merged({"command": command}))


func _switch(next: String) -> void:
	if game.waiting:
		return
	if not next.is_empty():
		mode = next
	status.text = "正在读取登记草稿…"
	_send("skin-registration-backup" if mode == "skin" else "card-text-draft", {"catalogue": mode == "card"})


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		status.text = str(payload.get("error", "无法读取登记草稿。"))
		return
	if pending == "skin-artwork-revisions":
		_choose_artwork(payload.get("revisions", {}).keys())
		return
	if pending in ["shared-skin-classifications", "save-shared-skin-classifications"]:
		classification = payload.get("classifications", {})
		classification_defaults = payload.get("defaults", classification_defaults)
		_fill_classification()
		status.text = "皮肤资料已保存。" if pending.begins_with("save-") else ""
		return
	revision = payload.get("revision")
	status.text = "草稿已保存，联机发布时生效。" if pending.begins_with("save-") else ""
	if mode == "skin":
		registration = payload.get("registration", {"skins": [], "removedIds": [], "order": []})
		if registration.get("removedIds") == null: registration.removedIds = []
		if registration.get("order") == null: registration.order = []
		_skin_form()
	else:
		card_entries = payload.get("entries", {})
		catalogue = payload.get("cards", catalogue)
		_card_form()


func _skin_form() -> void:
	game._clear(panel)
	var row := HFlowContainer.new()
	panel.add_child(row)
	var list := OptionButton.new()
	list.add_item("新建皮肤")
	list.set_item_metadata(0, "")
	var order: Array = registration.order.duplicate()
	for skin: Dictionary in registration.skins:
		if skin.id not in order:
			order.append(skin.id)
	for id: String in order:
		var found := _skin(id)
		if found.is_empty():
			continue
		list.add_item(found.name)
		list.set_item_metadata(list.item_count - 1, id)
		if id == selected_skin:
			list.select(list.item_count - 1)
	row.add_child(list)
	list.item_selected.connect(func(index: int) -> void:
		selected_skin = str(list.get_item_metadata(index))
		_fill_skin())
	_button(row, "排序上移", _move_skin.bind(-1))
	_button(row, "排序下移", _move_skin.bind(1))
	_button(row, "读取可登记卡绘", _send.bind("skin-artwork-revisions", {}))
	var fields := HFlowContainer.new()
	panel.add_child(fields)
	skin_id = _entry(fields, "编号", 120)
	skin_name = _entry(fields, "皮肤名称", 60)
	artwork = _entry(fields, "卡绘文件名", 120)
	var edits := HFlowContainer.new()
	panel.add_child(edits)
	_button(edits, "保存登记", _save_skin)
	_button(edits, "移除登记", _confirm_removal)
	var details := HFlowContainer.new()
	panel.add_child(details)
	_button(details, "读取皮肤资料", _send.bind("shared-skin-classifications", {"defaults": true}))
	skin_english = _entry(details, "英文名称", 60)
	skin_gender = OptionButton.new()
	details.add_child(skin_gender)
	for pair: Array in [["未分类", ""], ["男", "male"], ["女", "female"], ["男和女", "mixed"], ["非人类", "nonHuman"]]:
		skin_gender.add_item(pair[0])
		skin_gender.set_item_metadata(skin_gender.item_count - 1, pair[1])
	details.add_child(game._label("尺度", 14, game.TEXT))
	skin_score = SpinBox.new()
	skin_score.min_value = 1
	skin_score.max_value = 10
	details.add_child(skin_score)
	_button(details, "保存皮肤资料", _save_classification)
	_fill_skin()


func _skin(id: String) -> Dictionary:
	for skin: Dictionary in registration.skins:
		if skin.id == id: return skin
	return {}


func _fill_skin() -> void:
	var selected := _skin(selected_skin)
	skin_id.text = selected_skin
	skin_id.editable = selected_skin.is_empty()
	skin_name.text = str(selected.get("name", ""))
	artwork.text = str(selected.get("artwork", ""))
	_fill_classification()


func _fill_classification() -> void:
	var file := artwork.text.strip_edges()
	var current: Dictionary = classification.get(file, classification_defaults.get(file, {}))
	skin_english.text = str(current.get("englishName", ""))
	skin_score.value = current.get("sexiness", 1)
	skin_gender.select(0)
	for index in range(skin_gender.item_count):
		if skin_gender.get_item_metadata(index) == current.get("gender", ""):
			skin_gender.select(index)


func _save_classification() -> void:
	var file := artwork.text.strip_edges()
	if file.is_empty():
		status.text = "请选择要编辑的牌手皮肤。"
		return
	var next := {"sexiness": int(skin_score.value), "englishName": skin_english.text.strip_edges()}
	if skin_gender.get_selected_metadata() != "":
		next.gender = skin_gender.get_selected_metadata()
	_send("save-shared-skin-classifications", {"classifications": {file: next}})


func _choose_artwork(files: Array) -> void:
	files.sort()
	var dialog := ConfirmationDialog.new()
	dialog.title = "选择牌手皮肤卡绘"
	add_child(dialog)
	var choices := OptionButton.new()
	choices.custom_minimum_size.x = 330
	for file: String in files:
		choices.add_item(file)
	dialog.add_child(choices)
	dialog.confirmed.connect(func() -> void:
		if choices.selected >= 0:
			artwork.text = choices.get_item_text(choices.selected)
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _write_skins(next: Dictionary) -> void:
	_send("save-skin-registration", {"revision": revision, "registration": next})


func _save_skin() -> void:
	var id := skin_id.text.strip_edges()
	var title := skin_name.text.strip_edges()
	var file := artwork.text.strip_edges()
	if id.is_empty() or title.is_empty() or file.is_empty() or id == "Steven":
		status.text = "请填写有效的皮肤编号、名称和卡绘。史蒂文的默认皮肤不能覆盖。"
		return
	if selected_skin.is_empty() and not _skin(id).is_empty():
		status.text = "此皮肤编号已存在。"
		return
	var next := registration.duplicate(true)
	var new_skin := {"id": id, "name": title, "artwork": file}
	var found: bool = false
	for index in range(next.skins.size()):
		if next.skins[index].id == id:
			next.skins[index] = new_skin
			found = true
	if not found: next.skins.append(new_skin)
	next.removedIds.erase(id)
	selected_skin = id
	_write_skins(next)


func _move_skin(direction: int) -> void:
	if selected_skin.is_empty():
		return
	var next := registration.duplicate(true)
	for skin: Dictionary in next.skins:
		if skin.id not in next.order: next.order.append(skin.id)
	var index: int = next.order.find(selected_skin)
	var target := index + direction
	if target < 0 or target >= next.order.size():
		return
	next.order[index] = next.order[target]
	next.order[target] = selected_skin
	_write_skins(next)


func _confirm_removal() -> void:
	if selected_skin.is_empty() or selected_skin == "Steven":
		return
	var id := selected_skin
	var dialog := ConfirmationDialog.new()
	dialog.title = "移除皮肤登记？"
	dialog.dialog_text = str(_skin(id).get("name", id))
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		var next := registration.duplicate(true)
		next.skins = next.skins.filter(func(skin: Dictionary) -> bool: return skin.id != id)
		next.order.erase(id)
		if id not in next.removedIds: next.removedIds.append(id)
		selected_skin = ""
		_write_skins(next)
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _card_form() -> void:
	game._clear(panel)
	var query := _entry(panel, "搜索卡名或编号", 100)
	catalogue_edit = OptionButton.new()
	panel.add_child(catalogue_edit)
	query.text_changed.connect(_filter_cards)
	catalogue_edit.item_selected.connect(func(index: int) -> void:
		selected_card = str(catalogue_edit.get_item_metadata(index))
		_fill_card())
	english_name = _entry(panel, "英文名称", 120)
	card_fields.clear()
	for locale: String in ["zh", "en"]:
		var section: VBoxContainer = game._settings_section(panel, "简体中文描述" if locale == "zh" else "英文描述")
		var description := TextEdit.new()
		description.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
		description.custom_minimum_size.y = 95
		section.add_child(description)
		var links := TextEdit.new()
		links.placeholder_text = "衍生牌链接 JSON，可留空。每项填写 start、end、targetId。"
		links.custom_minimum_size.y = 58
		section.add_child(links)
		card_fields[locale] = {"text": description, "links": links}
	_button(panel, "保存卡牌文案", _save_card)
	_filter_cards("")


func _filter_cards(filter: String) -> void:
	catalogue_edit.clear()
	for card: Dictionary in catalogue:
		if not filter.is_empty() and not (str(card.name) + " " + str(card.id)).to_lower().contains(filter.to_lower()):
			continue
		catalogue_edit.add_item(str(card.name) + " · " + str(card.id))
		var index := catalogue_edit.item_count - 1
		catalogue_edit.set_item_metadata(index, card.id)
		if card.id == selected_card: catalogue_edit.select(index)
	selected_card = str(catalogue_edit.get_selected_metadata()) if catalogue_edit.selected >= 0 else ""
	_fill_card()


func _fill_card() -> void:
	var current: Dictionary = card_entries.get(selected_card, {})
	english_name.text = current.get("englishName", "")
	for locale: String in card_fields:
		var values: Dictionary = current.get(locale, {})
		card_fields[locale].text.text = str(values.get("text", ""))
		var links: Array = values.get("links", [])
		card_fields[locale].links.text = "" if links.is_empty() else JSON.stringify(links, "  ")


func _save_card() -> void:
	if selected_card.is_empty():
		return
	var entry := {"englishName": english_name.text}
	for locale: String in card_fields:
		var description: String = card_fields[locale].text.text
		var raw: String = card_fields[locale].links.text.strip_edges()
		var links: Variant = [] if raw.is_empty() else JSON.parse_string(raw)
		if not links is Array:
			status.text = "衍生牌链接必须是 JSON 数组。"
			return
		if not description.is_empty() or not links.is_empty():
			entry[locale] = {"text": description, "links": links}
	_send("save-card-text", {"id": selected_card, "entry": entry, "revision": revision})
