extends Control

var game: Control
var layer: ColorRect
var panel: Panel
var source: String
var perspective: String
var heading: Label
var summary: Label
var empty: Label
var tiles: HFlowContainer
var details: VBoxContainer
var listing: ScrollContainer
var selected_id := ""
var rendered: Array
var faces: Dictionary


func setup(controller: Control) -> void:
	game = controller
	mouse_filter = MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)


func open(pile: String, seat: String, frame: Dictionary) -> void:
	close()
	source = pile
	perspective = str(frame.get("handSeat", ""))
	layer = ColorRect.new()
	layer.name = "BattlePileWindow"
	layer.color = Color("#070c16b2")
	layer.mouse_filter = MOUSE_FILTER_STOP
	add_child(layer)
	layer.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	layer.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			close())
	panel = Panel.new()
	panel.mouse_filter = MOUSE_FILTER_STOP
	panel.clip_contents = true
	panel.add_theme_stylebox_override("panel", game._style(Color("#172334"), game.EDGE, 12, 2, 14))
	game._dress_window(panel)
	layer.add_child(panel)
	layer.resized.connect(_position_panel)
	var body := VBoxContainer.new()
	body.add_theme_constant_override("separation", 10)
	panel.add_child(body)
	body.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 14)
	var header := HBoxContainer.new()
	body.add_child(header)
	var titles := VBoxContainer.new()
	titles.size_flags_horizontal = SIZE_EXPAND_FILL
	header.add_child(titles)
	heading = _label(titles, "", 23, game.GOLD)
	summary = _label(titles, "", 13, game.MUTED)
	var back: Button = game._button("关闭")
	back.name = "CloseBattlePile"
	back.pressed.connect(close)
	header.add_child(back)
	tiles = HFlowContainer.new()
	tiles.add_theme_constant_override("h_separation", 8)
	tiles.add_theme_constant_override("v_separation", 8)
	var list_area := Control.new()
	list_area.size_flags_vertical = SIZE_EXPAND_FILL
	list_area.mouse_filter = MOUSE_FILTER_IGNORE
	body.add_child(list_area)
	listing = ScrollContainer.new()
	listing.name = "BattlePileCards"
	listing.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	list_area.add_child(listing)
	listing.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	tiles.size_flags_horizontal = SIZE_EXPAND_FILL
	listing.add_child(tiles)
	empty = _label(body, "", 15, game.MUTED)
	empty.size_flags_vertical = SIZE_EXPAND_FILL
	empty.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	empty.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	details = VBoxContainer.new()
	var detail_scroll: ScrollContainer = game._scroll(body, details)
	detail_scroll.custom_minimum_size.y = 110
	detail_scroll.size_flags_vertical = SIZE_SHRINK_END
	layer.set_meta("seat", seat)
	refresh(frame)
	back.grab_focus()


func refresh(frame: Dictionary) -> void:
	if not is_instance_valid(layer):
		return
	if frame.get("handoff") or frame.get("handSeat", "") != perspective:
		close()
		return
	var player: Dictionary = frame.get("players", {}).get(layer.get_meta("seat"), {})
	var cards: Array
	var count: int
	match source:
		"removed":
			heading.text = game._message_text("移出对局区")
			cards = frame.get("removedCards", []).duplicate()
			cards.reverse()
			count = cards.size()
			empty.text = game._message_text("移出对局区为空。")
		"discard":
			heading.text = game._message_text("%s的弃牌堆") % player.get("name", "")
			var discard: Array = player.get("discard", [])
			count = discard.size()
			cards = discard.slice(maxi(0, count - 40))
			cards.reverse()
			empty.text = game._message_text("弃牌堆为空。")
		"deck":
			heading.text = game._message_text("%s的牌堆") % player.get("name", "")
			count = int(player.get("deck", 0))
			cards = player.get("knownDeck", [])
			empty.text = game._message_text("暂无已知的抽到后释放衍生牌。")
	summary.text = game._message_text("共 %d 张") % count
	if source == "deck":
		summary.text += " · " + game._message_text("已知抽到后释放")
	elif count > cards.size():
		summary.text = game._message_text("显示堆顶 %d 张，共 %d 张") % [cards.size(), count]
	listing.get_parent_control().visible = not cards.is_empty()
	empty.visible = cards.is_empty()
	details.get_parent_control().visible = not cards.is_empty()
	if rendered == cards:
		_position_panel()
		return
	rendered = cards
	var scroll_top := listing.scroll_vertical
	var focus := get_viewport().gui_get_focus_owner()
	var focused_card: String = focus.get_meta("pile_card", "") if is_instance_valid(focus) else ""
	game._clear(tiles)
	faces.clear()
	for index in range(cards.size()):
		_add_card(cards[index], index)
	if not faces.has(selected_id):
		selected_id = "" if cards.is_empty() else str(cards[0].id)
	_select(selected_id)
	if faces.has(focused_card):
		faces[focused_card].grab_focus()
	listing.set_deferred("scroll_vertical", scroll_top)
	_position_panel()


func _position_panel() -> void:
	var width := clampf(layer.size.x - 24.0, 0.0, 900.0)
	var columns := maxi(1, floori((width - 48.0) / 122.0))
	var rows := ceili(float(rendered.size()) / columns)
	var wanted_height := 172.0 if rows == 0 else 205.0 + 155.0 * rows
	panel.size = Vector2(width, clampf(layer.size.y - 24.0, 0.0, wanted_height))
	panel.position = (layer.size - panel.size) * 0.5


func _add_card(card: Dictionary, index: int) -> void:
	var button: Button = game._button("")
	button.custom_minimum_size = Vector2(114, 147)
	button.tooltip_text = card.name
	button.set_meta("pile_card", card.id)
	button.pressed.connect(_select.bind(card.id))
	tiles.add_child(button)
	faces[card.id] = button
	var stack := VBoxContainer.new()
	stack.mouse_filter = MOUSE_FILTER_IGNORE
	button.add_child(stack)
	stack.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 5)
	var surface: Control = game._card_surface(game._portrait(card.art), game._card_kind_rim(card.kind, game.EDGE), false, true)
	surface.custom_minimum_size = Vector2(66, 66)
	surface.size_flags_horizontal = SIZE_SHRINK_CENTER
	stack.add_child(surface)
	var kind := _label(stack, card.kind + game._card_mark_text(card.get("marks", [])), 11, game.MUTED)
	var title := _label(stack, card.name, 14, game.TEXT)
	var caption := _label(stack, _caption(card, index), 12, game.GOLD)
	for line in [kind, title, caption]:
		line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		line.autowrap_mode = TextServer.AUTOWRAP_OFF
		line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS


func _caption(card: Dictionary, index: int) -> String:
	match source:
		"deck":
			return ("×%d" % int(card.count)) + (" （？）" if card.uncertain else "")
		"discard":
			return game._message_text("堆顶") if index == 0 else str(index + 1)
	return game._message_text("所属 · %s") % card.ownerName if card.has("ownerName") else game._message_text("无所属")


func _select(id: String) -> void:
	if faces.has(selected_id):
		var previous: Button = faces[selected_id]
		previous.add_theme_stylebox_override("normal", game._style(Color("#17283f"), game.EDGE, 6, 1, 5))
	selected_id = id
	game._clear(details)
	if not faces.has(id):
		return
	var button: Button = faces[id]
	button.add_theme_stylebox_override("normal", game._style(Color("#24374a"), game.GOLD, 6, 2, 5))
	for card: Dictionary in rendered:
		if card.id != id:
			continue
		_label(details, card.name + " · " + card.kind + game._card_mark_text(card.get("marks", [])), 17, game.GOLD)
		_label(details, card.description, 14, game.TEXT)
		if source == "deck" and card.uncertain:
			_label(details, game._message_text("（？）表示当前数量未确认。"), 13, game.MUTED)
		break


func _label(parent: Container, title: String, pixels: int, color: Color) -> Label:
	var label: Label = game._label(title, pixels, color)
	label.mouse_filter = MOUSE_FILTER_IGNORE
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func close() -> void:
	if is_instance_valid(layer):
		remove_child(layer)
		layer.queue_free()
		layer = null
	rendered = []
	faces.clear()
	selected_id = ""
