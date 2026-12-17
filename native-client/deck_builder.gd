extends PanelContainer

const GOLD := Color("#ebc78a")
const TEXT := Color("#e0e9f2")
const MUTED := Color("#9eb7c9")
const RED := Color("#faa0af")
const EDGE := Color("#456985")
const LANES := ["左路", "中路", "右路"]
const KINDS := {"unit": "随从", "audio": "音轨", "image": "影像", "cipher": "密文", "plugin": "插件"}

var game: Control
var decks: Array
var examples: Array
var cards: Dictionary
var small_art: Dictionary
var gallery_art: Dictionary
var draft: Dictionary
var saved: Dictionary
var selected_card: String
var filtered_ids: Array[String]
var library: OptionButton
var search: LineEdit
var kind: OptionButton
var pack: OptionButton
var gallery: VBoxContainer
var gallery_scroll: ScrollContainer
var gallery_count: Label
var gallery_collection: Label
var pack_names: Dictionary
var gallery_tiles: Dictionary
var art_targets: Array[Dictionary] = []
var artwork_dialog: ColorRect
var picture: TextureRect
var card_art_trigger: Button
var card_art_hint: Label
var card_name: Label
var card_info: Label
var add_card: Button
var composition: VBoxContainer
var name_field: LineEdit
var skin_field: OptionButton
var notice: Label
var save_button: Button
var deck_state: Label
var form_controls: VBoxContainer
var form_footer: Container
var form_hint: Label
var has_draft := false
var delete_button: Button
var copy_button: Button
var use_button: Button
var confirmation: ColorRect
var catalogue: Dictionary
var builder_ids: Dictionary
var market: VBoxContainer
var trade_buttons: HBoxContainer
var balance: Label
var liquidate: Button
var thumbnail_shader: Shader
var online_account := false


func setup(owner_game: Control, data: Dictionary) -> void:
	game = owner_game
	online_account = data.get("online", false)
	decks = data.decks
	examples = data.examples
	pack_names = data.packs
	thumbnail_shader = Shader.new()
	thumbnail_shader.code = """
		shader_type canvas_item;
		uniform vec2 origin = vec2(0.5);
		uniform float zoom = 1.0;
		uniform bool dimmed = false;
		void fragment() {
			vec2 dimensions = 1.0 / TEXTURE_PIXEL_SIZE;
			vec2 fit = vec2(min(1.0, dimensions.y / dimensions.x), min(1.0, dimensions.x / dimensions.y));
			vec2 sample_at = origin + (UV - origin) * fit / zoom;
			vec4 portrait = texture(TEXTURE, sample_at);
			if (dimmed) {
				portrait.rgb = vec3(dot(portrait.rgb, vec3(0.2126, 0.7152, 0.0722))) * 0.72;
			}
			if (any(lessThan(sample_at, vec2(0.0))) || any(greaterThan(sample_at, vec2(1.0)))) {
				portrait.a = 0.0;
			}
			COLOR = portrait;
		}"""
	for card: Dictionary in data.cards:
		builder_ids[card.id] = card.playable
	catalogue = data.get("catalogue", {})
	for card: Dictionary in catalogue.get("cards", data.cards):
		cards[card.id] = card
	add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	var surface := Control.new()
	add_child(surface)
	var background: TextureRect = game._picture(game._portrait(game.ui_theme.asset("hall", "battlefield")), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	surface.add_child(background)
	background.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var backdrop := ColorRect.new()
	var hall_color: Color = game.ui_theme.color("plaza_table", Color("#22324e"))
	backdrop.color = Color(hall_color.darkened(0.76), 0.75) if game.ui_theme.selected.get("id") != "paper" else Color("#f5eadad4")
	backdrop.mouse_filter = MOUSE_FILTER_IGNORE
	surface.add_child(backdrop)
	backdrop.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	surface.add_child(margin)
	margin.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 16)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	margin.add_child(page)
	var header := HBoxContainer.new()
	var header_panel: PanelContainer = game._panel(page, Color("#16273a"), EDGE, 9)
	var header_style: StyleBoxFlat = game._style(Color("#16273a"), EDGE, 8, 1, 9)
	header_style.bg_color = hall_color.darkened(0.14)
	header_panel.add_theme_stylebox_override("panel", header_style)
	game._dress_window(header_panel)
	header_panel.add_child(header)
	var title: Label = game._label("◇ 次元召唤", 21, GOLD)
	title.add_theme_color_override("font_color", Color("#fff4ed"))
	header.add_child(title)
	_button(header, "返回大厅" if is_instance_valid(game.offline_menu) else "返回", request_close)
	var spacer := Control.new()
	spacer.size_flags_horizontal = SIZE_EXPAND_FILL
	header.add_child(spacer)
	balance = _text(header, "", 15, GOLD)
	balance.add_theme_color_override("font_color", Color("#ffe4a0"))
	balance.autowrap_mode = TextServer.AUTOWRAP_OFF
	var heading := _text(page, "套牌构筑", 27, GOLD)
	heading.add_theme_color_override("font_color", game.ui_theme.readable_ink(TEXT, backdrop.color))

	var tabs := HBoxContainer.new()
	page.add_child(tabs)
	var workspace := VBoxContainer.new()
	workspace.name = "CardAndDeckWorkspace"
	workspace.size_flags_vertical = SIZE_EXPAND_FILL
	workspace.add_theme_constant_override("separation", 8)
	page.add_child(workspace)
	var cards_tab := _button(tabs, "卡牌与构筑", func() -> void:
		workspace.show()
		var current := page.get_node_or_null("DeckSkinCatalogue")
		if current:
			current.hide())
	var skins_tab := _button(tabs, "牌手皮肤", func() -> void:
		var current := page.get_node_or_null("DeckSkinCatalogue")
		if not current:
			current = _skin_catalogue(page)
		current.show()
		workspace.hide())
	skins_tab.name = "DeckSkinCatalogueTab"
	var tab_group := ButtonGroup.new()
	for tab in [cards_tab, skins_tab]:
		tab.toggle_mode = true
		tab.button_group = tab_group
		tab.add_theme_stylebox_override("pressed", game._style(Color("#203b51"), game.CYAN, 6, 2, 7))
	workspace.visibility_changed.connect(func() -> void:
		cards_tab.set_pressed_no_signal(workspace.visible)
		skins_tab.set_pressed_no_signal(not workspace.visible))
	cards_tab.button_pressed = true
	var load_thumbnails := Timer.new()
	load_thumbnails.wait_time = 0.08
	load_thumbnails.timeout.connect(_load_visible_art)
	add_child(load_thumbnails)
	load_thumbnails.start()

	market = VBoxContainer.new()
	workspace.add_child(market)
	var guidance := _text(market, "随从按构筑中的左、中、右顺序放置。", 13, MUTED)
	guidance.size_flags_horizontal = SIZE_EXPAND_FILL
	guidance.add_theme_color_override("font_color", game.ui_theme.readable_ink(TEXT, backdrop.color))
	liquidate = _button(market, "一键出售多余卡牌", func() -> void:
		_confirm("只出售超过构筑所需份数的卡牌。", "出售",
			_post.bind("/deck-editor/trade", {"action": "trade-surplus"})))
	liquidate.size_flags_horizontal = SIZE_SHRINK_BEGIN
	_refresh_market()
	var toolbar := HBoxContainer.new()
	workspace.add_child(toolbar)
	_button(toolbar, "新建套牌", _new_deck).name = "NewNativeDeck"
	library = OptionButton.new()
	library.custom_minimum_size.x = 235
	library.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	library.item_selected.connect(_select_saved)
	var preset := OptionButton.new()
	preset.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	preset.add_item("创建示例套牌")
	for example: Dictionary in examples:
		preset.add_item(example.name)
	preset.item_selected.connect(func(index: int) -> void:
		preset.select(0)
		if index > 0:
			_import_code(examples[index - 1].code))
	toolbar.add_child(preset)
	_button(toolbar, "导入套牌", _show_import)
	toolbar.add_child(library)

	var columns := HBoxContainer.new()
	columns.size_flags_vertical = SIZE_EXPAND_FILL
	columns.add_theme_constant_override("separation", 10)
	workspace.add_child(columns)
	var collection := _column(columns, 1.4, 310)
	var collection_heading := HBoxContainer.new()
	collection.add_child(collection_heading)
	_text(collection_heading, "卡牌收藏", 21, GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
	gallery_count = _text(collection_heading, "", 13, MUTED)
	gallery_count.autowrap_mode = TextServer.AUTOWRAP_OFF
	_button(collection_heading, "关键词", func() -> void:
		game._open_glossary()
		if is_instance_valid(game.panels.glossary_layer):
			game.panels.glossary_layer.z_index = 20)
	var filters := HBoxContainer.new()
	collection.add_child(filters)
	kind = OptionButton.new()
	kind.add_item("全部类别")
	kind.set_item_metadata(0, "")
	kind.add_item("游戏牌")
	kind.set_item_metadata(1, "game")
	for id: String in KINDS:
		kind.add_item(KINDS[id])
		kind.set_item_metadata(kind.item_count - 1, id)
	kind.item_selected.connect(func(_index: int) -> void: _filter())
	filters.add_child(kind)
	pack = OptionButton.new()
	pack.size_flags_horizontal = SIZE_EXPAND_FILL
	pack.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	pack.add_item("全部卡包")
	pack.set_item_metadata(0, "")
	for id: String in data.packs:
		pack.add_item(data.packs[id])
		pack.set_item_metadata(pack.item_count - 1, id)
	pack.item_selected.connect(func(_index: int) -> void: _filter())
	filters.add_child(pack)
	search = LineEdit.new()
	search.placeholder_text = "卡名、效果或技能说明"
	_input_style(search)
	search.text_changed.connect(func(_value: String) -> void: _filter())
	collection.add_child(search)
	gallery_collection = _text(collection, "", 13, MUTED)
	_text(collection, "双击牌面可加入套牌", 13, MUTED)
	gallery = VBoxContainer.new()
	gallery.name = "CardCollectionGroups"
	gallery.add_theme_constant_override("separation", 10)
	gallery_scroll = game._scroll(collection, gallery)

	var sidebar := BoxContainer.new()
	sidebar.size_flags_horizontal = SIZE_EXPAND_FILL
	sidebar.size_flags_stretch_ratio = 1.78
	sidebar.add_theme_constant_override("separation", 12)
	columns.add_child(sidebar)
	var preview_shell := VBoxContainer.new()
	var preview_panel: PanelContainer = game._panel(sidebar, Color("#172a40"), EDGE, 11)
	game._dress_window(preview_panel)
	preview_panel.size_flags_horizontal = SIZE_FILL
	preview_panel.size_flags_stretch_ratio = 0.8
	preview_panel.size_flags_vertical = SIZE_EXPAND_FILL
	preview_panel.add_child(preview_shell)
	var details := VBoxContainer.new()
	details.add_theme_constant_override("separation", 8)
	game._scroll(preview_shell, details)
	card_art_trigger = game._button("")
	card_art_trigger.name = "CardArtworkTrigger"
	card_art_trigger.set_meta("ui_feedback", "image")
	card_art_trigger.tooltip_text = "查看完整原画和衍生卡绘"
	card_art_trigger.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
	card_art_trigger.add_theme_stylebox_override("disabled", StyleBoxEmpty.new())
	card_art_trigger.pressed.connect(_show_card_art)
	details.add_child(card_art_trigger)
	picture = game._picture(null, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	card_art_trigger.add_child(picture)
	picture.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	card_art_hint = _text(details, "点击查看原画", 13, MUTED)
	card_art_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	card_name = _text(details, "", 19, GOLD)
	card_info = _text(details, "", 14, TEXT)
	trade_buttons = HBoxContainer.new()
	details.add_child(trade_buttons)
	add_card = _button(details, "加入套牌", func() -> void: _add(selected_card))

	var contents := _column(sidebar, 1.0, 227)
	var composition_heading := HBoxContainer.new()
	contents.add_child(composition_heading)
	_text(composition_heading, "套牌组成", 21, GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
	deck_state = _text(composition_heading, "", 13, MUTED)
	deck_state.autowrap_mode = TextServer.AUTOWRAP_OFF
	form_hint = _text(contents, "新建套牌，或选择已保存的套牌继续编辑。", 14, MUTED)
	composition = VBoxContainer.new()
	composition.add_theme_constant_override("separation", 8)
	var content_body := VBoxContainer.new()
	form_controls = VBoxContainer.new()
	form_controls.size_flags_vertical = SIZE_EXPAND_FILL
	contents.add_child(form_controls)
	game._scroll(form_controls, content_body)
	var footer := HFlowContainer.new()
	contents.add_child(footer)
	form_footer = footer
	name_field = LineEdit.new()
	_input_style(name_field)
	name_field.placeholder_text = "套牌名称"
	name_field.max_length = int(data.maxNameLength)
	name_field.size_flags_horizontal = SIZE_EXPAND_FILL
	name_field.text_changed.connect(_rename)
	name_field.text_submitted.connect(func(_value: String) -> void: _save())
	_text(content_body, "套牌名称", 13, MUTED)
	content_body.add_child(name_field)
	skin_field = OptionButton.new()
	skin_field.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	skin_field.add_item("默认皮肤")
	skin_field.set_item_metadata(0, "")
	for skin: Dictionary in data.get("skins", []):
		var thumbnail: Texture2D = _art("skin-" + str(skin.id), 32)
		if thumbnail:
			skin_field.add_icon_item(thumbnail, skin.name)
		else:
			skin_field.add_item(skin.name)
		skin_field.set_item_metadata(skin_field.item_count - 1, skin.id)
	skin_field.item_selected.connect(func(_index: int) -> void:
		draft.skin = skin_field.get_selected_metadata()
		_refresh_buttons())
	content_body.add_child(skin_field)
	content_body.add_child(composition)
	save_button = _button(footer, "保存套牌", _save)
	copy_button = _button(footer, "复制套牌码", _copy_code)
	delete_button = _button(footer, "删除", _delete)
	use_button = _button(footer, "设为联机选牌" if online_account else "用这套训练", _use)
	notice = _text(contents, "", 14, MUTED)
	var fit := func() -> void:
		sidebar.vertical = size.x <= 860.0
		var horizontal := clampf(size.x * 0.02, 16.0, 52.0)
		var vertical := clampf(size.y * 0.023, 16.0, 32.0)
		margin.offset_left = horizontal
		margin.offset_right = -horizontal
		margin.offset_top = vertical
		margin.offset_bottom = -vertical
		guidance.visible = not sidebar.vertical
		heading.add_theme_font_size_override("font_size", clampi(roundi(size.x * 0.016), 27, 42))
		preview_panel.custom_minimum_size.x = minf(364.0, size.x * 0.23) if not sidebar.vertical else 0.0
		preview_panel.size_flags_vertical = SIZE_EXPAND_FILL if sidebar.vertical else SIZE_SHRINK_BEGIN
		preview_panel.custom_minimum_size.y = 0.0 if sidebar.vertical else clampf(size.y - 324.0, 170.0, 980.0)
		card_art_trigger.custom_minimum_size.y = 136.0 if sidebar.vertical else clampf(size.x * 0.17, 152.0, 308.0)
	resized.connect(fit)
	fit.call()
	_filter()
	_open({}, false)


func _skin_catalogue(page: Container) -> Control:
	var panel: PanelContainer = game._panel(page, Color("#162a40"), EDGE, 14)
	panel.name = "DeckSkinCatalogue"
	panel.size_flags_vertical = SIZE_EXPAND_FILL
	game._dress_window(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 10)
	panel.add_child(column)
	var heading := HBoxContainer.new()
	column.add_child(heading)
	_text(heading, "牌手皮肤", 21, GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
	var count := _text(heading, "", 14, MUTED)
	count.autowrap_mode = TextServer.AUTOWRAP_OFF
	var query := LineEdit.new()
	_input_style(query)
	query.placeholder_text = "搜索牌手皮肤"
	query.custom_minimum_size.x = 250
	query.size_flags_horizontal = SIZE_SHRINK_BEGIN
	column.add_child(query)
	var contents := VBoxContainer.new()
	var scroll: ScrollContainer = game._scroll(column, contents)
	var grid := _grid(contents, scroll, 152)
	var entries: Array = catalogue.get("skins", [])
	var tiles: Array[Button] = []
	for item: Dictionary in entries:
		var tile := _tile(grid, scroll, item.art, item.name, "已解锁" if item.owned else "未解锁", EDGE)
		tile.set_meta("query", (item.id + " " + item.name).to_lower())
		tile.disabled = not item.get("hasArt", true)
		tile.tooltip_text = "查看原画" if not tile.disabled else "暂无原画"
		tile.pressed.connect(_show_skin_art.bind(item))
		var labels: VBoxContainer = tile.get_child(0)
		var hint := _text(labels, tile.tooltip_text, 12, MUTED)
		hint.mouse_filter = MOUSE_FILTER_IGNORE
		hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		tile.custom_minimum_size.y = 213
		var frame: AspectRatioContainer = labels.get_child(0)
		frame.custom_minimum_size.y = 133
		var crop: Dictionary = item.get("crop", {})
		_style_thumbnail(tile, not item.owned, Vector2(float(crop.get("x", 50)), float(crop.get("y", 50))) * 0.01,
			float(crop.get("zoom", 1)))
		tiles.append(tile)
	var none := _text(contents, "没有符合搜索条件的皮肤。", 14, MUTED)
	var filter := func(value: String) -> void:
		var keyword := value.strip_edges().to_lower()
		var matches := 0
		for tile: Button in tiles:
			tile.visible = keyword.is_empty() or keyword in tile.get_meta("query")
			matches += int(tile.visible)
		count.text = "%d 款" % matches
		none.visible = matches == 0
	query.text_changed.connect(filter)
	filter.call("")
	return panel


func _refresh_market() -> void:
	balance.text = "%d 金币" % int(catalogue.get("coins", 0))
	var surplus := int(catalogue.get("surplus", 0))
	liquidate.text = "一键出售多余卡牌 · %d" % surplus
	liquidate.disabled = surplus == 0


func _button(parent: Container, title: String, on_press: Callable) -> Button:
	var button: Button = game._button(title)
	button.pressed.connect(on_press)
	parent.add_child(button)
	return button


func _text(parent: Container, title: String, font_size: int, color: Color) -> Label:
	var label: Label = game._label(title, font_size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _input_style(field: LineEdit) -> void:
	var background := Color("#172942")
	field.add_theme_stylebox_override("normal", game._style(background, EDGE, 6, 1, 7))
	field.add_theme_color_override("font_color", game.ui_theme.readable_ink(TEXT, game.ui_theme.surface(background)))
	field.add_theme_color_override("font_placeholder_color", game.ui_theme.readable_ink(MUTED, game.ui_theme.surface(background)))


func _column(parent: Container, ratio: float, width: float) -> VBoxContainer:
	var panel: PanelContainer = game._panel(parent, Color("#12273e"), EDGE, 8)
	panel.size_flags_horizontal = SIZE_EXPAND_FILL
	panel.size_flags_stretch_ratio = ratio
	panel.size_flags_vertical = SIZE_EXPAND_FILL
	game._dress_window(panel)
	var column := VBoxContainer.new()
	column.custom_minimum_size.x = width
	panel.add_child(column)
	return column


func _filter() -> void:
	filtered_ids.clear()
	var category: String = kind.get_selected_metadata()
	var pack_id: String = pack.get_selected_metadata()
	var query := search.text.strip_edges().to_lower()
	for id: String in cards:
		var card: Dictionary = cards[id]
		if not pack_id.is_empty() and card.pack != pack_id:
			continue
		if not category.is_empty() and card.kind != category and (category != "game" or card.kind == "unit"):
			continue
		if not query.is_empty() and not (str(card.name) + " " + str(card.get("description", ""))).to_lower().contains(query):
			continue
		filtered_ids.append(id)
	_rebuild_card_groups()


func _rebuild_card_groups() -> void:
	art_targets = art_targets.filter(func(target: Dictionary) -> bool: return target.scroll != gallery_scroll)
	game._clear(gallery)
	gallery_tiles.clear()
	gallery_count.text = "%d 张" % filtered_ids.size()
	var sections := {}
	var unit_count := 0
	var owned_units := 0
	var spell_count := 0
	var owned_spells := 0
	for id: String in filtered_ids:
		var card: Dictionary = cards[id]
		if not sections.has(card.pack):
			sections[card.pack] = {"unit": [], "game": []}
		var is_unit: bool = card.kind == "unit"
		sections[card.pack]["unit" if is_unit else "game"].append(id)
		if not card.has("catalogOnly"):
			if is_unit:
				unit_count += 1
				owned_units += int(card.owned > 0)
			else:
				spell_count += 1
				owned_spells += int(card.owned > 0)
	gallery_collection.text = "随从牌 %d/%d，游戏牌 %d/%d" % [owned_units, unit_count, owned_spells, spell_count]
	for id: String in pack_names:
		if not sections.has(id):
			continue
		if sections.size() > 1:
			gallery.add_child(HSeparator.new())
			_text(gallery, pack_names[id], 17, GOLD)
		for category in ["unit", "game"]:
			if sections[id][category].is_empty():
				continue
			_text(gallery, "随从牌" if category == "unit" else "游戏牌", 14, MUTED)
			var grid := _grid(gallery, gallery_scroll, 108)
			for card_id: String in sections[id][category]:
				var card: Dictionary = cards[card_id]
				var caption := ("无法获取" if card.has("catalogOnly") else
					("未拥有" if int(card.get("owned", 0)) == 0 else "持有 %d 张" % int(card.owned)))
				var tile := _tile(grid, gallery_scroll, card_id, card.name, caption, _card_tone(card.kind))
				tile.name = "CollectionCard_" + card_id
				_style_thumbnail(tile, int(card.get("owned", 0)) == 0)
				gallery_tiles[card_id] = tile
				tile.pressed.connect(_inspect.bind(card_id))
				tile.gui_input.connect(func(event: InputEvent) -> void:
					if event is InputEventMouseButton and event.pressed and event.double_click and event.button_index == MOUSE_BUTTON_LEFT:
						_add(card_id))
	if filtered_ids.is_empty():
		_text(gallery, "没有符合条件的卡牌。", 15, MUTED)
	gallery_scroll.scroll_vertical = 0
	_inspect(selected_card if selected_card in filtered_ids else (filtered_ids[0] if not filtered_ids.is_empty() else ""))


func _grid(parent: Container, scroll: ScrollContainer, width: int) -> GridContainer:
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_RESERVE
	var grid := GridContainer.new()
	const GAP := 8
	grid.add_theme_constant_override("h_separation", GAP)
	grid.add_theme_constant_override("v_separation", GAP)
	parent.add_child(grid)
	var fit := func() -> void:
		var padding := scroll.get_theme_stylebox("panel").get_minimum_size().x
		var available := scroll.size.x - padding - scroll.get_v_scroll_bar().get_combined_minimum_size().x
		grid.columns = maxi(1, floori((available + GAP) / float(width + GAP)))
		var cell_width := maxf(0.0, floorf((available + GAP) / grid.columns) - GAP)
		grid.set_meta("cell_width", cell_width)
		for tile: Control in grid.get_children():
			tile.custom_minimum_size.x = cell_width
	scroll.resized.connect(fit)
	grid.tree_exiting.connect(func() -> void:
		if is_instance_valid(scroll) and scroll.resized.is_connected(fit):
			scroll.resized.disconnect(fit))
	fit.call()
	return grid


func _tile(parent: GridContainer, scroll: ScrollContainer, art: String, title: String, caption: String, rim: Color) -> Button:
	var tile: Button = game._button("")
	tile.size_flags_horizontal = SIZE_SHRINK_BEGIN
	tile.custom_minimum_size.x = parent.get_meta("cell_width")
	tile.set_meta("ui_feedback", "image" if art.begins_with("skin-") else "button")
	tile.add_theme_stylebox_override("normal", game._style(Color("#172a40"), rim, 8, 1, 7))
	tile.add_theme_stylebox_override("hover", game._style(Color("#203a54"), game.CYAN, 8, 2, 7))
	parent.add_child(tile)
	var column := VBoxContainer.new()
	column.mouse_filter = MOUSE_FILTER_IGNORE
	tile.add_child(column)
	column.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 7)
	var frame := AspectRatioContainer.new()
	frame.mouse_filter = MOUSE_FILTER_IGNORE
	frame.custom_minimum_size.y = 100
	column.add_child(frame)
	var face: TextureRect = game._picture(null, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	frame.add_child(face)
	for line in [title, caption]:
		var label := _text(column, line, 14 if line == title else 12, TEXT if line == title else MUTED)
		label.mouse_filter = MOUSE_FILTER_IGNORE
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		label.autowrap_mode = TextServer.AUTOWRAP_OFF
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	tile.custom_minimum_size.y = 154
	art_targets.append({"node": face, "scroll": scroll, "id": art})
	return tile


func _style_thumbnail(tile: Button, dimmed: bool, origin := Vector2(0.5, 0.5), zoom := 1.0) -> void:
	var face: TextureRect = tile.get_child(0).get_child(0).get_child(0)
	var material := ShaderMaterial.new()
	material.shader = thumbnail_shader
	material.set_shader_parameter("origin", origin)
	material.set_shader_parameter("zoom", zoom)
	material.set_shader_parameter("dimmed", dimmed)
	face.stretch_mode = TextureRect.STRETCH_SCALE
	face.material = material


func _load_visible_art() -> void:
	for index in range(art_targets.size() - 1, -1, -1):
		var target := art_targets[index]
		var node: Variant = target.node
		if not is_instance_valid(node) or not node.is_inside_tree():
			art_targets.remove_at(index)
		elif node.is_visible_in_tree() and target.scroll.get_global_rect().grow(100).intersects(node.get_global_rect()):
			var id: String = target.id
			if not gallery_art.has(id):
				gallery_art[id] = _art(id, 224)
			node.texture = gallery_art[id]
			art_targets.remove_at(index)


func _card_tone(kind_name: String) -> Color:
	return {"unit": Color("#6a9084"), "audio": Color("#816ba3"), "image": Color("#a97c4f"),
		"cipher": Color("#55876b"), "plugin": Color("#9c596e")}.get(kind_name, EDGE)


func _editor_dialog(title: String, prefix: String) -> VBoxContainer:
	_close_artwork_dialog()
	artwork_dialog = ColorRect.new()
	artwork_dialog.name = prefix
	artwork_dialog.color = Color("#070d17d8")
	add_child(artwork_dialog)
	artwork_dialog.top_level = true
	artwork_dialog.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	artwork_dialog.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			_close_artwork_dialog())
	var center := CenterContainer.new()
	center.mouse_filter = MOUSE_FILTER_IGNORE
	artwork_dialog.add_child(center)
	center.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var panel: PanelContainer = game._panel(center, Color("#162a40"), EDGE, 14)
	game._dress_window(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 10)
	panel.add_child(column)
	var heading := HBoxContainer.new()
	column.add_child(heading)
	_text(heading, title, 20, GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
	var close := _button(heading, "返回图鉴" if prefix == "SkinOriginalPreview" else "关闭", _close_artwork_dialog)
	if prefix != "ImportDeckDialog":
		close.grab_focus()
	return column


func _show_skin_art(item: Dictionary) -> void:
	var panel := _editor_dialog(item.name + " · 原画", "SkinOriginalPreview")
	var picture_full: TextureRect = game._picture(game._original_art(item.art), TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	picture_full.name = "OriginalSkinArt"
	panel.add_child(picture_full)
	artwork_dialog.resized.connect(_fit_original_art.bind(picture_full))
	_fit_original_art(picture_full)


func _fit_original_art(illustration: TextureRect) -> void:
	var edge := minf(720.0, minf(size.x - 70.0, size.y * 0.68))
	illustration.custom_minimum_size = Vector2(edge, edge)


func _show_card_art() -> void:
	var pages: Array = cards.get(selected_card, {}).get("artworkPages", [])
	if pages.is_empty():
		return
	var panel := _editor_dialog("卡绘预览", "CardArtworkPreview")
	var heading := _text(panel, "", 18, GOLD)
	heading.name = "ArtworkName"
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var original: TextureRect = game._picture(null, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	original.name = "OriginalCardArt"
	panel.add_child(original)
	var navigation := HBoxContainer.new()
	panel.add_child(navigation)
	var previous: Button = game._button("上一张")
	navigation.add_child(previous)
	var counter := _text(navigation, "", 14, TEXT)
	counter.size_flags_horizontal = SIZE_EXPAND_FILL
	counter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var following: Button = game._button("下一张")
	navigation.add_child(following)
	following.name = "ArtworkNext"
	navigation.visible = pages.size() > 1
	var show_page := func(index: int) -> void:
		var page: Dictionary = pages[index]
		original.texture = game._original_art(page.id)
		heading.text = "%s · %s" % [page.name, page.kind]
		counter.text = "%d / %d" % [index + 1, pages.size()]
		counter.set_meta("artwork_index", index)
		previous.disabled = index == 0
		following.disabled = index == pages.size() - 1
	previous.pressed.connect(func() -> void:
		show_page.call(int(counter.get_meta("artwork_index")) - 1))
	following.pressed.connect(func() -> void:
		show_page.call(int(counter.get_meta("artwork_index")) + 1))
	artwork_dialog.resized.connect(_fit_original_art.bind(original))
	_fit_original_art(original)
	show_page.call(0)


func _show_import() -> void:
	var panel := _editor_dialog("导入套牌", "ImportDeckDialog")
	panel.custom_minimum_size.x = minf(460.0, size.x - 54.0)
	var import_field := LineEdit.new()
	_input_style(import_field)
	import_field.placeholder_text = "粘贴套牌码"
	import_field.max_length = 1024
	panel.add_child(import_field)
	var submit := func() -> void:
		var code := import_field.text
		if code.strip_edges().is_empty():
			return
		_close_artwork_dialog()
		_import_code(code)
	import_field.text_submitted.connect(func(_value: String) -> void: submit.call())
	_button(panel, "导入", submit)
	import_field.grab_focus()


func _close_artwork_dialog() -> void:
	if is_instance_valid(artwork_dialog):
		remove_child(artwork_dialog)
		artwork_dialog.queue_free()
		artwork_dialog = null


func _art(id: String, thumbnail: int = 0) -> Texture2D:
	var path := "res://generated/art/" + id + ".webp"
	var texture: Texture2D
	if ResourceLoader.exists(path):
		texture = load(path) as Texture2D
	if thumbnail == 0 and texture != null:
		return texture
	var image := texture.get_image() if texture != null else (Image.load_from_file(path) if FileAccess.file_exists(path) else null)
	if image == null or image.is_empty():
		return null
	if thumbnail > 0 and maxi(image.get_width(), image.get_height()) > thumbnail:
		var scale := float(thumbnail) / maxi(image.get_width(), image.get_height())
		image.resize(maxi(1, roundi(image.get_width() * scale)), maxi(1, roundi(image.get_height() * scale)), Image.INTERPOLATE_LANCZOS)
	return ImageTexture.create_from_image(image)


func _inspect(id: String) -> void:
	if gallery_tiles.has(selected_card):
		var old: Button = gallery_tiles[selected_card]
		old.add_theme_stylebox_override("normal", game._style(Color("#172a40"), _card_tone(cards[selected_card].kind), 8, 1, 7))
		game._sync_button_ink(old)
	selected_card = id
	var card: Dictionary = cards.get(id, {})
	if gallery_tiles.has(id):
		var selected: Button = gallery_tiles[id]
		selected.add_theme_stylebox_override("normal", game._style(Color("#203a54"), game.CYAN, 8, 2, 7))
		game._sync_button_ink(selected)
	picture.texture = _art(id) if not id.is_empty() else null
	var pages: Array = card.get("artworkPages", [])
	card_art_trigger.disabled = pages.is_empty()
	card_art_trigger.visible = picture.texture != null or not pages.is_empty()
	card_art_hint.visible = not pages.is_empty()
	card_art_hint.text = "点击查看原画和衍生卡绘" if pages.size() > 1 else "点击查看原画"
	card_name.text = card.get("name", "没有符合筛选的牌")
	card_info.text = "" if card.is_empty() else "%s · %s\n\n%s" % [pack_names.get(card.pack, ""), KINDS.get(card.kind, card.kind), card.get("description", "")]
	if card.get("stats") is Dictionary:
		card_info.text = "攻击 %s · 生命 %s · 休眠 %s\n%s" % [_stat(card.stats.attack), _stat(card.stats.health), _stat(card.stats.sleep), card_info.text]
	game._clear(trade_buttons)
	if card.get("catalogOnly") is Dictionary:
		card_info.text += "\n\n无法获取\n" + str(card.catalogOnly.get("appearanceCondition", ""))
	elif not card.is_empty():
		card_info.text += "\n\n持有 %d 张" % int(card.get("owned", 0))
		if card.get("playable", false):
			var buy := _button(trade_buttons, "购买 · %d" % int(card.buy),
				_post.bind("/deck-editor/trade", {"action": "trade", "operation": "buy", "id": id}))
			buy.disabled = catalogue.coins < card.buy or card.owned >= card.limit
			var sell := _button(trade_buttons, "出售 · %d" % int(card.sell),
				_post.bind("/deck-editor/trade", {"action": "trade", "operation": "sell", "id": id}))
			sell.disabled = card.owned <= 0
	for related: Dictionary in card.get("related", []):
		card_info.text += "\n\n%s · %s\n%s" % [related.group, related.name, related.description]
	add_card.disabled = not has_draft or not builder_ids.get(id, false)


func _stat(value: Variant) -> String:
	return str(int(value)) if value is float and is_finite(value) else str(value)


func _open(deck: Dictionary, editing := true) -> void:
	has_draft = editing
	form_controls.visible = editing
	form_footer.visible = editing
	form_hint.visible = not editing
	deck_state.visible = editing
	form_controls.get_parent().get_parent().size_flags_vertical = SIZE_EXPAND_FILL if editing else SIZE_SHRINK_BEGIN
	saved = deck.duplicate(true) if deck.has("id") else {}
	draft = {"name": deck.get("name", ""), "units": deck.get("units", []).duplicate(), "cards": deck.get("cards", []).duplicate(),
		"skin": deck.get("skin", "")}
	name_field.text = draft.name
	skin_field.select(0)
	for index in range(skin_field.item_count):
		if skin_field.get_item_metadata(index) == draft.skin:
			skin_field.select(index)
			break
	_refresh_library()
	_refresh_contents()
	_inspect(selected_card)
	_message("")


func _refresh_library() -> void:
	library.clear()
	library.add_item("未保存套牌" if has_draft else "选择套牌")
	for deck: Dictionary in decks:
		library.add_item(deck.name if deck.playable else "%s · 草稿" % deck.name)
	_restore_selection()


func _restore_selection() -> void:
	library.select(0)
	for index in range(decks.size()):
		if decks[index].id == saved.get("id"):
			library.select(index + 1)
			return


func _select_saved(index: int) -> void:
	_restore_selection()
	_leave_draft(_open.bind(decks[index - 1] if index > 0 else {}, index > 0))


func _new_deck() -> void:
	_leave_draft(func() -> void:
		_open({})
		name_field.grab_focus())


func _rename(value: String) -> void:
	draft.name = value
	_refresh_buttons()


func _dirty() -> bool:
	if saved.is_empty():
		return not str(draft.name).strip_edges().is_empty() or not draft.units.is_empty() or not draft.cards.is_empty() or not draft.skin.is_empty()
	return draft.name != saved.name or draft.units != saved.units or draft.cards != saved.cards or draft.skin != saved.get("skin", "")


func _refresh_contents() -> void:
	game._clear(composition)
	_text(composition, "随从 · %d / 3" % draft.units.size(), 15, GOLD)
	for index in range(3):
		if index >= draft.units.size():
			var slot: PanelContainer = game._panel(composition, Color("#1b3048"), EDGE, 8)
			var line := HBoxContainer.new()
			slot.add_child(line)
			_text(line, LANES[index], 13, MUTED).size_flags_horizontal = SIZE_EXPAND_FILL
			_text(line, "待选择", 14, TEXT)
			continue
		var row := _entry(draft.units[index], LANES[index] + " · ")
		_button(row, "←", _move.bind(index, -1)).disabled = index == 0
		_button(row, "→", _move.bind(index, 1)).disabled = index + 1 == draft.units.size()
		_button(row, "×", _remove.bind("units", index)).tooltip_text = "移除此随从"
	_text(composition, "游戏牌 · %d / 20" % draft.cards.size(), 15, GOLD)
	if draft.cards.is_empty():
		_text(composition, "双击左侧卡牌加入套牌。", 13, MUTED)
	var counts := {}
	for id: String in draft.cards:
		counts[id] = counts.get(id, 0) + 1
	for id: String in counts:
		var row := _entry(id, "", " ×%d" % counts[id])
		_button(row, "−", _remove.bind("cards", draft.cards.find(id))).tooltip_text = "移除一张"
	_refresh_buttons()


func _entry(id: String, prefix: String, suffix: String = "") -> HBoxContainer:
	var row := HBoxContainer.new()
	composition.add_child(row)
	if not small_art.has(id):
		small_art[id] = _art(id, 32)
	var thumb: TextureRect = game._picture(small_art[id], TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	thumb.custom_minimum_size = Vector2(30, 30)
	row.add_child(thumb)
	var entry := _button(row, prefix + cards[id].name + suffix, _inspect.bind(id))
	entry.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	entry.tooltip_text = entry.text
	entry.size_flags_horizontal = SIZE_EXPAND_FILL
	return row


func _refresh_buttons() -> void:
	var busy: bool = game.waiting
	name_field.editable = not busy
	var usable: bool = saved.get("playable", false) and not _dirty()
	deck_state.text = "可对战" if usable else "草稿"
	save_button.disabled = busy or str(draft.name).strip_edges().is_empty() or (not saved.is_empty() and not _dirty())
	delete_button.disabled = busy or saved.is_empty()
	copy_button.disabled = busy or not usable
	use_button.disabled = busy or not usable
	var problems: Array = saved.get("problems", [])
	use_button.tooltip_text = "先保存改动" if _dirty() else "\n".join(problems)


func _add(id: String) -> void:
	if not has_draft or not builder_ids.get(id, false) or game.waiting:
		return
	var card: Dictionary = cards[id]
	var is_unit: bool = card.kind == "unit"
	var target: Array = draft.units if is_unit else draft.cards
	var limit := 3 if is_unit else 20
	if target.size() >= limit:
		_message("随从已满三名。" if is_unit else "游戏牌已满二十张。", true)
		return
	var copies := 0
	for other: String in target:
		if cards[other].name == card.name:
			copies += 1
	if copies >= (1 if is_unit else 2):
		_message("套牌已有同名随从。" if is_unit else "同名游戏牌最多携带两张。", true)
		return
	target.append(id)
	_refresh_contents()
	_message("")


func _move(index: int, direction: int) -> void:
	if game.waiting:
		return
	var id: String = draft.units.pop_at(index)
	draft.units.insert(index + direction, id)
	_refresh_contents()


func _remove(group: String, index: int) -> void:
	if game.waiting:
		return
	draft[group].remove_at(index)
	_refresh_contents()


func _save() -> void:
	if save_button.disabled:
		return
	_post("/deck-editor/save", {"draft": draft, "id": saved.get("id", ""), "version": saved.get("version", "")})


func _delete() -> void:
	if delete_button.disabled:
		return
	_confirm("删除「%s」？" % saved.name, "删除套牌", func() -> void:
		_post("/deck-editor/delete", {"id": saved.id, "version": saved.version}))


func _copy_code() -> void:
	DisplayServer.clipboard_set(saved.code)
	_message("套牌码已复制。")


func _import_code(code: String) -> void:
	if code.strip_edges().is_empty():
		return
	_leave_draft(func() -> void: _post("/deck-editor/import", {"code": code}))


func _use() -> void:
	if not use_button.disabled:
		game._close_deck_editor(saved.id)


func _post(route: String, payload: Dictionary) -> void:
	if game.waiting:
		return
	if online_account:
		var parameters := payload.duplicate()
		if route.ends_with("/trade") and payload.has("operation"):
			parameters.transaction = parameters.operation
			parameters.erase("operation")
		game._send_online_deck_editor(route.get_file(), parameters)
	else:
		game._send(route, HTTPClient.METHOD_POST, payload)
	_refresh_buttons()
	_message("正在处理…")


func receive(route: String, data: Dictionary, success: bool) -> void:
	if not success:
		_refresh_buttons()
		_message(data.get("error", "操作失败，请重试。"), true)
		return
	match route:
		"/deck-editor/trade":
			catalogue = data.catalogue
			for item: Dictionary in catalogue.cards:
				cards[item.id] = item
			_refresh_market()
			var offset := gallery_scroll.scroll_vertical
			_rebuild_card_groups()
			gallery_scroll.set_deferred("scroll_vertical", offset)
			_message("已更新持有数量。")
		"/deck-editor/save":
			var deck: Dictionary = data.deck
			var index := decks.find_custom(func(item: Dictionary) -> bool: return item.id == deck.id)
			if index < 0:
				decks.append(deck)
			else:
				decks[index] = deck
			_open(deck)
			var ready := "套牌已保存，可以在联机选牌中使用。" if online_account else "套牌已保存，可以开始本地 1v1。"
			_message(ready if deck.playable else "草稿已保存。%s" % " ".join(deck.problems))
		"/deck-editor/delete":
			decks = decks.filter(func(item: Dictionary) -> bool: return item.id != data.id)
			_open({}, false)
			_message("套牌已删除。")
		"/deck-editor/import":
			_open(data.draft)
			_message("套牌已导入，保存后即可选用。")


func request_close() -> void:
	if is_instance_valid(game.panels.glossary_layer):
		game.panels.close_glossary()
		return
	if is_instance_valid(artwork_dialog):
		_close_artwork_dialog()
		return
	if is_instance_valid(confirmation):
		_close_confirmation()
		return
	_leave_draft(game._close_deck_editor)


func cycle_focus(backward: bool, surface: Control) -> bool:
	var controls := surface.find_children("*", "Control", true, false).filter(func(node: Control) -> bool:
		return (node is BaseButton or node is LineEdit or node is ItemList) and node.focus_mode == FOCUS_ALL \
			and node.is_visible_in_tree() and (not node is BaseButton or not node.disabled))
	if controls.is_empty():
		return false
	var current := controls.find(get_viewport().gui_get_focus_owner())
	var next := wrapi(current + (-1 if backward else 1), 0, controls.size()) if current >= 0 else 0
	controls[next].grab_focus()
	return true


func _leave_draft(next: Callable) -> void:
	if game.waiting:
		return
	if _dirty():
		_confirm("当前改动尚未保存。", "放弃改动", next)
	else:
		next.call()


func _confirm(message: String, action: String, next: Callable) -> void:
	if is_instance_valid(confirmation):
		return
	confirmation = ColorRect.new()
	confirmation.color = Color("#070d17dd")
	get_viewport().gui_release_focus()
	add_child(confirmation)
	confirmation.top_level = true
	confirmation.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var center := CenterContainer.new()
	confirmation.add_child(center)
	center.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var panel: PanelContainer = game._panel(center, Color("#12273e"), GOLD, 15)
	var box := VBoxContainer.new()
	panel.add_child(box)
	_text(box, message, 17, TEXT)
	var buttons := HBoxContainer.new()
	box.add_child(buttons)
	_button(buttons, "取消", _close_confirmation).grab_focus()
	_button(buttons, action, func() -> void:
		_close_confirmation()
		next.call())


func _close_confirmation() -> void:
	remove_child(confirmation)
	confirmation.queue_free()
	confirmation = null


func _message(message: String, error: bool = false) -> void:
	notice.text = message
	notice.add_theme_color_override("font_color", RED if error else MUTED)
