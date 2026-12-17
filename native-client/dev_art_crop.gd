extends VBoxContainer

const Surface = preload("res://battle_card_surface.gd")
const SCOPES := {"units": "随从", "cards": "游戏牌", "skins": "牌手皮肤"}
const SURFACES := {"units": ["board", "hover"], "cards": ["card"], "skins": ["avatar", "deck"]}
const CAPTIONS := {"board": "战场", "hover": "悬停", "library": "图鉴", "detail": "详细描述",
	"choice": "选牌", "showcase": "展示", "card": "游戏牌", "avatar": "头像", "deck": "套牌"}

var game: Control
var scope := "units"
var asset: OptionButton
var surface: OptionButton
var filter: LineEdit
var fields: Dictionary
var contain: CheckBox
var preview: Control
var original: TextureRect
var status: Label
var baseline: Dictionary
var saved: Dictionary
var ids: Dictionary
var loading := false
var request_scope := ""
var pending: Dictionary
var preview_art := ""


func setup(controller: Control) -> void:
	game = controller
	var defaults: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://generated/art/artwork-default-framing.json"))
	baseline = defaults if defaults is Dictionary else game.artwork_framing.duplicate(true)
	ids = {"units": [], "cards": [], "skins": []}
	for key: String in baseline:
		if key.begins_with("skin-"):
			ids.skins.append(key.trim_prefix("skin-"))
		elif baseline[key].has("board"):
			ids.units.append(key)
		elif baseline[key].has("card"):
			ids.cards.append(key)
	for file: String in DirAccess.get_files_at("res://generated/art"):
		if not file.begins_with("original-") or not file.ends_with(".webp"):
			continue
		var card := file.trim_prefix("original-").trim_suffix(".webp")
		if card not in ids.cards and card not in ids.units and not card.begins_with("skin-"):
			ids.cards.append(card)
	var top := HFlowContainer.new()
	add_child(top)
	var kind := OptionButton.new()
	top.add_child(kind)
	for key: String in SCOPES:
		kind.add_item(SCOPES[key])
		kind.set_item_metadata(kind.item_count - 1, key)
	kind.item_selected.connect(func(index: int) -> void:
		scope = str(kind.get_item_metadata(index))
		_rebuild())
	filter = LineEdit.new()
	filter.placeholder_text = "按素材编号搜索"
	top.add_child(filter)
	filter.text_changed.connect(func(_value: String) -> void: _fill_assets())
	asset = OptionButton.new()
	top.add_child(asset)
	asset.item_selected.connect(func(_index: int) -> void: _select())
	surface = OptionButton.new()
	top.add_child(surface)
	surface.item_selected.connect(func(_index: int) -> void: _select())
	var images := HFlowContainer.new()
	add_child(images)
	original = game._picture(null, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	original.custom_minimum_size = Vector2(220, 220)
	images.add_child(original)
	preview = Surface.new()
	preview.art_only = true
	preview.custom_minimum_size = Vector2(164, 220)
	images.add_child(preview)
	var edits := HFlowContainer.new()
	add_child(edits)
	for key: String in ["x", "y", "zoom"]:
		edits.add_child(game._label({"x": "水平", "y": "垂直", "zoom": "缩放"}[key], 14, game.TEXT))
		var field := SpinBox.new()
		field.min_value = 1 if key == "zoom" else 0
		field.max_value = 4 if key == "zoom" else 100
		field.step = 0.01 if key == "zoom" else 1
		field.value_changed.connect(func(_value: float) -> void: _preview())
		edits.add_child(field)
		fields[key] = field
	contain = CheckBox.new()
	contain.text = "显示全图"
	contain.toggled.connect(func(_value: bool) -> void: _preview())
	edits.add_child(contain)
	_button(edits, "保存取景", func() -> void: _commit(_crop()))
	_button(edits, "恢复默认取景", func() -> void: _commit(null))
	status = game._label("", 14, game.TEXT)
	add_child(status)
	_rebuild()


func _button(parent: Control, title: String, action: Callable) -> void:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(action)


func _selected(picker: OptionButton) -> String:
	return str(picker.get_selected_metadata()) if picker.selected >= 0 else ""


func _art_id(id: String) -> String:
	return "skin-" + id if scope == "skins" else id


func _rebuild() -> void:
	surface.clear()
	for entry: String in SURFACES[scope]:
		surface.add_item(CAPTIONS[entry])
		surface.set_item_metadata(surface.item_count - 1, entry)
	contain.visible = scope == "units"
	_fill_assets()
	if not saved.has(scope):
		_request({})


func _fill_assets() -> void:
	var previous := _selected(asset)
	asset.clear()
	var keyword := filter.text.strip_edges().to_lower()
	for id: String in ids[scope]:
		if not keyword.is_empty() and not id.to_lower().contains(keyword):
			continue
		asset.add_item(id)
		asset.set_item_metadata(asset.item_count - 1, id)
		if id == previous:
			asset.select(asset.item_count - 1)
	_select()


func _select() -> void:
	var id := _selected(asset)
	var key := _selected(surface)
	var art := _art_id(id)
	var stored: Variant = saved.get(scope, {}).get(id, {}).get(key)
	var crop: Dictionary = stored if stored is Dictionary else baseline.get(art, {}).get(key, {})
	loading = true
	fields.x.value = crop.get("x", 50)
	fields.y.value = crop.get("y", 50)
	fields.zoom.value = crop.get("zoom", 1)
	contain.button_pressed = crop.get("fit") == "contain"
	loading = false
	_preview()


func _crop() -> Dictionary:
	var crop := {"x": fields.x.value, "y": fields.y.value, "zoom": fields.zoom.value}
	if scope == "units":
		crop.fit = "contain" if contain.button_pressed else "cover"
	return crop


func _preview() -> void:
	if loading:
		return
	var id := _selected(asset)
	var key := _selected(surface)
	var art := _art_id(id)
	if preview_art != art:
		preview_art = art
		original.texture = game._original_art(art) if not id.is_empty() else null
	var illustration := original.texture
	var display: AtlasTexture
	if illustration:
		display = AtlasTexture.new()
		display.atlas = illustration
		display.set_meta("framing", {key: _crop()})
	preview.artwork = display
	preview.art_surface = key
	preview.custom_minimum_size = Vector2(220, 220) if key in ["hover", "detail", "avatar", "library"] else Vector2(164, 220)
	preview.queue_redraw()


func _commit(value: Variant) -> void:
	var id := _selected(asset)
	var key := _selected(surface)
	if id.is_empty() or key.is_empty() or game.waiting:
		return
	pending = {"id": id, "key": key, "art": _art_id(id), "value": value}
	_request({id: {key: value}})


func _request(edits: Dictionary) -> void:
	if game.waiting:
		return
	request_scope = scope
	game._send("/development/art-crops", HTTPClient.METHOD_POST, {"scope": scope, "edits": edits})


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		pending.clear()
		status.text = str(payload.get("error", "无法读取卡绘取景。"))
		return
	saved[request_scope] = payload
	if not pending.is_empty():
		var art: String = pending.art
		var key: String = pending.key
		var framing: Dictionary = game.artwork_framing.get(art, {}).duplicate()
		var result: Variant = payload.get(pending.id, {}).get(key)
		if result is Dictionary:
			framing[key] = result
		elif baseline.get(art, {}).has(key):
			framing[key] = baseline[art][key]
		else:
			framing.erase(key)
		game.artwork_framing[art] = framing
		var texture: Texture2D = game._portrait(art)
		if texture:
			texture.set_meta("framing", framing)
		pending.clear()
		status.text = "已保存"
	if request_scope == scope:
		_select()
	elif not saved.has(scope):
		_request({})
