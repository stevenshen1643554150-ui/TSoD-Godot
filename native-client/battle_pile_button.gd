extends Button

const CardSurface = preload("res://battle_card_surface.gd")

var game: Control
var pile: String
var count := 0
var cards: Array
var edge: Color
var thumbnails: Array[Texture2D]
var upright := false
var card_width := 0.0
var empty_icon: TextureRect


func setup(controller: Control, zone: String, player: Dictionary, tint: Color, portrait_pile := false) -> void:
	game = controller
	pile = zone
	edge = tint
	upright = portrait_pile
	var is_deck := pile == "deck"
	count = int(player.deck) if is_deck else player.discard.size()
	cards = player.get("knownDeck", []).slice(0, 6) if is_deck else player.discard.slice(maxi(0, count - 3))
	if is_deck:
		for index in range(mini(count, 4)):
			thumbnails.append(game._card_back())
	else:
		for card: Dictionary in cards:
			thumbnails.append(game._portrait(card.art))
		cards.reverse()
	tooltip_text = game._message_text("%s的牌堆" if is_deck else "%s的弃牌堆") % player.name
	card_width = clampf(game.size.x * 0.0295, 24.0, 50.0) if upright else clampf(game.size.x * 0.018, 18.0, 34.0)
	custom_minimum_size = Vector2(card_width + 10, card_width / 0.75 + 34) if upright else Vector2(card_width + 25, card_width / 0.75)
	for state in ["normal", "hover", "pressed"]:
		add_theme_stylebox_override(state, StyleBoxEmpty.new() if state == "normal" else game._style(Color("#26345280"), tint, 4))
	add_theme_stylebox_override("focus", game._style(Color.TRANSPARENT, game.CYAN))
	if thumbnails.is_empty():
		empty_icon = game._battle_icon("discard" if not is_deck else "hand", tint, roundi(card_width * 0.7))
		empty_icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(empty_icon)
	resized.connect(_layout_art)


func _draw() -> void:
	if not is_instance_valid(game):
		return
	var card := _art_bounds()
	for index in range(thumbnails.size()):
		var placed := Rect2(card.position + Vector2(index * 0.7, index * -0.5), card.size)
		CardSurface.paint(self, placed, thumbnails[index], null, edge, Color("#17283f"), Color("#101c30"),
			Color.TRANSPARENT, 1.0, true, true)
	var font: Font = game.desktop_font
	var pixels := roundi(game._solo_battle_rem() * 0.61) if upright else 11
	if upright:
		var label: String = game._message_text("牌堆" if pile == "deck" else "弃牌")
		draw_string(font, Vector2(0, card.end.y + pixels), label, HORIZONTAL_ALIGNMENT_CENTER, size.x, pixels, game.ui_theme.foreground(edge))
	var value_width := maxf(17.0, font.get_string_size(str(count), HORIZONTAL_ALIGNMENT_LEFT, -1, pixels).x + 6.0)
	var center := Vector2(size.x * 0.5, card.end.y + pixels + 11.0) if upright else Vector2(card.end.x + 3.0 + value_width * 0.5, size.y * 0.5)
	var value_frame := Rect2(center - Vector2(value_width, pixels + 3.0) * 0.5, Vector2(value_width, pixels + 3.0))
	var value_style: StyleBoxFlat = game._style(Color("#172539"), edge, 3)
	draw_style_box(value_style, value_frame)
	var ink: Color = game.ui_theme.readable_ink(game.TEXT, value_style.bg_color)
	draw_string(font, Vector2(value_frame.position.x, center.y + (font.get_ascent(pixels) - font.get_descent(pixels)) * 0.5),
		str(count), HORIZONTAL_ALIGNMENT_CENTER, value_frame.size.x, pixels, ink)


func _art_bounds() -> Rect2:
	var extent := Vector2(card_width, card_width / 0.75)
	return Rect2(Vector2((size.x - card_width) * 0.5, 2.0) if upright else Vector2(1.0, (size.y - extent.y) * 0.5), extent)


func _layout_art() -> void:
	if empty_icon:
		empty_icon.size = empty_icon.custom_minimum_size
		empty_icon.position = _art_bounds().get_center() - empty_icon.size * 0.5
	queue_redraw()


func _make_custom_tooltip(title: String) -> Control:
	if not is_instance_valid(game):
		return null
	var tip := PanelContainer.new()
	tip.name = "BattlePilePreview"
	tip.mouse_filter = MOUSE_FILTER_IGNORE
	tip.add_theme_stylebox_override("panel", game._style(Color("#172334"), edge, 8, 1, 9))
	var body := VBoxContainer.new()
	body.mouse_filter = MOUSE_FILTER_IGNORE
	tip.add_child(body)
	body.add_child(game._label(title, 14, game.GOLD))
	if pile == "deck":
		body.add_child(game._label("已知抽到后释放", 12, game.MUTED))
	if cards.is_empty():
		body.add_child(game._label("暂无已知的抽到后释放衍生牌。" if pile == "deck" else "弃牌堆为空。", 13, game.TEXT))
		return tip
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 6)
	grid.add_theme_constant_override("v_separation", 8)
	grid.mouse_filter = MOUSE_FILTER_IGNORE
	body.add_child(grid)
	for index in range(cards.size()):
		var card: Dictionary = cards[index]
		var column := VBoxContainer.new()
		column.custom_minimum_size.x = 86
		column.mouse_filter = MOUSE_FILTER_IGNORE
		grid.add_child(column)
		var face: Control = game._card_surface(game._portrait(card.art), game._card_kind_rim(card.kind, edge), false, true)
		face.custom_minimum_size = Vector2(52, 52)
		face.size_flags_horizontal = SIZE_SHRINK_CENTER
		column.add_child(face)
		var name_label: Label = game._label(card.name, 12, game.TEXT)
		name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		name_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		column.add_child(name_label)
		var note := ""
		if pile == "deck":
			note = "×%d%s" % [int(card.count), "（？）" if card.uncertain else ""]
		elif index == 0:
			note = "堆顶"
		var caption: Label = game._label(note, 11, game.GOLD)
		caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		column.add_child(caption)
	return tip
