extends Button

var game: Control
var closed: Control
var lid: Panel
var depth: Panel
var chest := false


func setup(controller: Control, is_chest: bool) -> void:
	game = controller
	set_meta("ui_feedback", "")
	chest = is_chest
	custom_minimum_size = Vector2(59, 127)
	size_flags_horizontal = SIZE_EXPAND_FILL
	add_theme_stylebox_override("normal", StyleBoxEmpty.new())
	add_theme_stylebox_override("hover", StyleBoxEmpty.new())
	add_theme_stylebox_override("pressed", StyleBoxEmpty.new())
	add_theme_stylebox_override("disabled", StyleBoxEmpty.new())
	add_theme_stylebox_override("focus", game._style(Color.TRANSPARENT, game.CYAN, 6, 2))
	closed = AspectRatioContainer.new()
	closed.mouse_filter = MOUSE_FILTER_IGNORE
	closed.ratio = 1.15 if chest else 0.75
	add_child(closed)
	closed.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	var shell := Control.new()
	shell.mouse_filter = MOUSE_FILTER_IGNORE
	closed.add_child(shell)
	var surface := Panel.new()
	surface.mouse_filter = MOUSE_FILTER_IGNORE
	shell.add_child(surface)
	surface.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 4)
	surface.offset_bottom -= 6
	var frame: StyleBoxFlat = game._style(Color("#152b48"), game.GOLD, 7, 2, 4)
	frame.shadow_color = Color("#654f31")
	frame.shadow_offset = Vector2(0, 5)
	frame.shadow_size = 2
	surface.add_theme_stylebox_override("panel", frame)
	if chest:
		depth = Panel.new()
		depth.mouse_filter = MOUSE_FILTER_IGNORE
		depth.add_theme_stylebox_override("panel", game._style(Color("#03060c"), game.GOLD, 4, 1))
		shell.add_child(depth)
		depth.set_anchor(SIDE_LEFT, 0.08)
		depth.set_anchor(SIDE_RIGHT, 0.92)
		depth.set_anchor(SIDE_TOP, 0.35)
		depth.set_anchor(SIDE_BOTTOM, 0.59)
		lid = Panel.new()
		lid.mouse_filter = MOUSE_FILTER_IGNORE
		lid.add_theme_stylebox_override("panel", game._style(Color("#294567"), game.GOLD, 7, 2, 2))
		shell.add_child(lid)
		lid.set_anchor(SIDE_RIGHT, 1.0)
		lid.set_anchor(SIDE_BOTTOM, 0.58)
	else:
		var texture: Texture2D = game._portrait(game.ui_theme.asset("back", ""))
		if texture:
			var back: TextureRect = game._picture(texture, TextureRect.STRETCH_SCALE)
			surface.add_child(back)
			back.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
			return
	var seal: Label = game._label("✦", 25, game.GOLD)
	seal.mouse_filter = MOUSE_FILTER_IGNORE
	seal.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	seal.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var seal_parent: Control = lid if chest else surface
	seal_parent.add_child(seal)
	seal.set_anchors_and_offsets_preset(PRESET_FULL_RECT)


func unveil(prize: Dictionary) -> void:
	disabled = true
	var front := AspectRatioContainer.new()
	front.ratio = 1.0 if chest else 0.75
	front.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(front)
	front.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	var face := Panel.new()
	face.mouse_filter = MOUSE_FILTER_IGNORE
	face.clip_contents = true
	face.add_theme_stylebox_override("panel", game._style(Color("#132338"), game.GOLD, 6, 2))
	front.add_child(face)
	var art: TextureRect = game._picture(game._portrait(prize.get("art", "")), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	face.add_child(art)
	art.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	if not art.texture:
		var crest: Label = game._label("◇", 34, game.GOLD)
		crest.mouse_filter = MOUSE_FILTER_IGNORE
		crest.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		crest.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		face.add_child(crest)
		crest.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var caption: Label = game._label(prize.name, 13, game.TEXT)
	caption.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	caption.mouse_filter = MOUSE_FILTER_IGNORE
	caption.add_theme_stylebox_override("normal", game._style(Color("#142337"), game.EDGE, 0, 0, 3))
	face.add_child(caption)
	caption.set_anchors_and_offsets_preset(PRESET_BOTTOM_WIDE, PRESET_MODE_KEEP_SIZE)
	caption.offset_top = -27
	front.modulate.a = 0.0
	var tween := create_tween()
	if chest:
		lid.pivot_offset = Vector2(lid.size.x * 0.5, 0)
		tween.tween_property(lid, "scale:y", -0.62, 0.38).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		tween.tween_interval(0.16)
		tween.tween_property(front, "modulate:a", 1.0, 0.21)
		tween.parallel().tween_property(front, "position:y", front.position.y, 0.34).from(front.position.y + 32).set_trans(Tween.TRANS_CUBIC)
		tween.parallel().tween_property(closed, "modulate:a", 0.0, 0.19)
	else:
		closed.pivot_offset = closed.size * 0.5
		front.pivot_offset = front.size * 0.5
		tween.tween_property(closed, "scale:x", 0.0, 0.17)
		tween.tween_callback(closed.hide)
		tween.tween_property(front, "scale:x", 1.0, 0.22).from(0.0)
		tween.parallel().tween_property(front, "modulate:a", 1.0, 0.06)
