extends VBoxContainer

const BattleFx = preload("res://battle_fx.gd")
const REPLACEMENTS := ["portal", "eject", "earth", "glow", "mist", "rappel", "spotlight", "window"]
var game: Control
var data: Dictionary
var filter: LineEdit
var list: ItemList
var choices: OptionButton
var info: Label
var preview: Panel
var fx: BattleFx
var selected: Dictionary
var timeout: Tween


func setup(controller: Control) -> void:
	game = controller
	filter = LineEdit.new()
	filter.placeholder_text = "搜索卡名、编号或效果"
	add_child(filter)
	filter.text_changed.connect(func(_value: String) -> void: _render())
	var split := HSplitContainer.new()
	split.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(split)
	list = ItemList.new()
	list.custom_minimum_size.x = 230
	split.add_child(list)
	list.item_selected.connect(_select)
	var inspect := VBoxContainer.new()
	inspect.size_flags_horizontal = SIZE_EXPAND_FILL
	split.add_child(inspect)
	info = game._label("", 16, game.GOLD)
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	inspect.add_child(info)
	choices = OptionButton.new()
	inspect.add_child(choices)
	var buttons := HFlowContainer.new()
	inspect.add_child(buttons)
	_button(buttons, "预览", _play)
	_button(buttons, "保存特效", _save.bind(false))
	_button(buttons, "恢复默认", _save.bind(true))
	preview = Panel.new()
	preview.clip_contents = true
	preview.size_flags_vertical = SIZE_EXPAND_FILL
	preview.custom_minimum_size.y = 170
	preview.add_theme_stylebox_override("panel", game._style(Color("#112238"), game.EDGE, 9))
	inspect.add_child(preview)
	fx = BattleFx.new()
	fx.quality = game.graphics_quality
	fx.texture_for = game._portrait
	preview.add_child(fx)
	fx.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	game._send("/development/effects")


func receive(payload: Dictionary) -> void:
	data = payload
	_render()


func _render() -> void:
	var search := filter.text.strip_edges().to_lower()
	var previous: String = selected.get("key", "")
	list.clear()
	for row: Dictionary in data.get("rows", []):
		var title: String = "%s · %s" % [row.name, row.group]
		if not search.is_empty() and not (title + " " + row.art + " " + row.tag + " " + row.selected).to_lower().contains(search):
			continue
		var index := list.add_item(title + (" *" if row.modified else ""))
		list.set_item_metadata(index, row)
		if row.key == previous:
			_select(index)
	if list.item_count > 0 and list.get_selected_items().is_empty():
		_select(0)
	elif list.item_count == 0:
		selected = {}
		choices.clear()
		info.text = "没有匹配的特效条目。"


func _select(index: int) -> void:
	list.select(index)
	selected = list.get_item_metadata(index)
	info.text = "%s · %s\n%s" % [selected.name, selected.kind, selected.tag]
	choices.clear()
	for effect: Dictionary in data.choices:
		if effect.id not in ["portal", "none"] and (effect.id in REPLACEMENTS) != selected.has("replacement"):
			continue
		choices.add_item(game._message_text(effect.name))
		choices.set_item_metadata(choices.item_count - 1, effect)
		if effect.id == selected.selected:
			choices.select(choices.item_count - 1)


func _play() -> void:
	if selected.is_empty() or choices.selected < 0:
		return
	if timeout and timeout.is_valid():
		timeout.kill()
	var effect: Dictionary = choices.get_selected_metadata()
	if effect.id == "none":
		fx.clear_effects()
		return
	var center := preview.size * 0.5
	var origin := Rect2(center - Vector2(135, 40), Vector2(55, 74))
	var target := Rect2(center + Vector2(74, -40), Vector2(55, 74))
	var motions: Array[Dictionary] = []
	var areas: Array[Dictionary] = []
	if effect.area:
		areas.append({"id": "test-effect", "style": effect.id, "phase": "hit", "origin": origin.get_center(),
			"impact": target.get_center(), "bounds": Rect2(Vector2(5, 5), preview.size - Vector2(10, 10))})
	elif selected.has("replacement"):
		var art: Texture2D = game._portrait(selected.art)
		motions.append({"cue": {"kind": "replace", "replacementAnimation": effect.id},
			"source": origin, "target": target, "before_art": game._card_back(), "after_art": art, "texture": art})
	elif effect.id == "crystal-ball":
		motions.append({"cue": {"kind": "rewind-obscure"}, "source": origin, "target": target})
	else:
		var move := {"cue": {"kind": "fx", "visuals": [effect.id]}, "source": origin, "target": target}
		if str(effect.id).begins_with("throw-"):
			move.projectile = game._portrait("fx-" + str(effect.id))
		motions.append(move)
	fx.present(motions, areas, 1.65)
	timeout = fx.create_tween()
	timeout.tween_interval(1.7)
	timeout.tween_callback(fx.clear_effects)


func _save(reset: bool) -> void:
	if selected.is_empty() or choices.selected < 0 or game.waiting:
		return
	var effect: Dictionary = choices.get_selected_metadata()
	game._send("/development/effects", HTTPClient.METHOD_POST,
		{"key": selected.key, "value": "default" if reset else effect.id})


func _button(parent: Container, title: String, action: Callable) -> void:
	var button: Button = game._button(title)
	button.pressed.connect(action)
	parent.add_child(button)
