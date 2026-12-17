extends Control

var training: Control
var outro: Control
var settlement: Control
var confirmation: Control
var replay_notice: Label
var result: Dictionary = {}
var contact_tween: Tween
var outro_tween: Tween


func setup(controller: Control) -> void:
	training = controller
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


func show_outro(data: Dictionary) -> void:
	if not result.is_empty():
		return
	result = data
	outro = _surface("MatchOutro")
	_outro_lighting(outro)
	var column := _column(outro)
	var heading := _centered(result.title, 54, _result_tint())
	column.add_child(heading)
	var line := HBoxContainer.new()
	line.alignment = BoxContainer.ALIGNMENT_CENTER
	line.add_theme_constant_override("separation", 20)
	line.size_flags_vertical = Control.SIZE_EXPAND_FILL
	column.add_child(line)
	var seconds := maxf(0.6, (1.75 if data.kind == "draw" else 3.6) / training.playback_rate)
	var fallen: Control
	var seats := ["p1", "p3", "p2", "p4"] if data.photo.board.get("team", false) else ["p1", "p2"]
	for seat in seats:
		if seat == "p2":
			var versus := _centered("VS", 38, training.MUTED)
			versus.custom_minimum_size.x = 78
			line.add_child(versus)
		var identity: Dictionary = data.photo.board.players[seat]
		var fighter := VBoxContainer.new()
		fighter.alignment = BoxContainer.ALIGNMENT_CENTER
		fighter.add_theme_constant_override("separation", 13)
		line.add_child(fighter)
		var defeated: bool = data.kind != "draw" and data.photo.board.players.has(data.winner) and data.photo.board.players[data.winner].friendly != identity.friendly
		var portrait := _outro_portrait(fighter, seat, identity.avatar, defeated, 120 if seats.size() == 4 else 156)
		if defeated:
			fallen = portrait
		fighter.add_child(_centered(identity.name, 22, training.TEXT))
	var skip: Button = training._button("跳过动画")
	skip.name = "SkipOutro"
	skip.size_flags_horizontal = Control.SIZE_SHRINK_END
	skip.pressed.connect(finish_outro)
	column.add_child(skip)
	outro.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			finish_outro()
	)
	outro.modulate.a = 0.0
	var fade := create_tween()
	fade.tween_property(outro, "modulate:a", 1.0, seconds * 0.07)
	outro_tween = create_tween()
	outro_tween.tween_interval(seconds)
	outro_tween.tween_callback(finish_outro)
	if is_instance_valid(fallen):
		var losing_side := 1.0 if data.winner == "p2" else -1.0
		var drop := clampf(get_viewport_rect().size.y * 0.19, 65, 155)
		var fall := fallen.create_tween()
		fallen.pivot_offset = Vector2(0 if losing_side > 0 else 156, 156)
		fall.tween_interval(seconds * 0.13)
		for beat: Array in [[195.0, 0.18], [88.0, 0.06], [171.0, 0.06], [108.0, 0.06], [154.0, 0.06], [123.0, 0.07]]:
			fall.tween_property(fallen, "rotation_degrees", float(beat[0]) * losing_side, seconds * float(beat[1])).set_trans(Tween.TRANS_CUBIC)
		fall.tween_property(fallen, "rotation_degrees", 90.0 * losing_side, seconds * 0.22).set_trans(Tween.TRANS_CUBIC)
		fall.parallel().tween_property(fallen, "position:y", drop, seconds * 0.22).as_relative()
		fall.parallel().tween_property(fallen, "modulate", Color("#a3a6b0"), seconds * 0.16)
		fall.tween_property(fallen, "position:y", -10.0, seconds * 0.04).as_relative()
		fall.tween_property(fallen, "position:y", 10.0, seconds * 0.06).as_relative()
		contact_tween = create_tween()
		contact_tween.tween_interval(seconds * 0.84)
		contact_tween.tween_callback(training._play_sound.bind("impact", 1.0, 1))


func _outro_portrait(parent: Container, seat: String, art: String, fallen: bool, side: float = 156.0) -> Control:
	var space := Control.new()
	space.custom_minimum_size = Vector2(side, side)
	parent.add_child(space)
	var frame := Panel.new()
	var tint: Color = training.RED if seat == "p2" else training.CYAN
	if fallen:
		tint = Color("#9e9cac")
	frame.add_theme_stylebox_override("panel", training._style(Color("#152b44"), tint, 9, 3, 5))
	space.add_child(frame)
	frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var picture: TextureRect = training._picture(training._portrait(art), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	frame.add_child(picture)
	picture.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 4)
	return frame


func _outro_lighting(surface: Control) -> void:
	for side in [Vector2(0.18, 0.49), Vector2(0.86, 0.51)]:
		var texture := GradientTexture2D.new()
		texture.width = 256
		texture.height = 144
		texture.fill = GradientTexture2D.FILL_RADIAL
		texture.fill_from = side
		texture.fill_to = side + Vector2(0.47, 0)
		texture.gradient = Gradient.new()
		var tint := Color("#376d975c") if side.x < 0.5 else Color("#793e5b54")
		texture.gradient.set_color(0, tint)
		texture.gradient.set_color(1, Color(tint, 0))
		var light: TextureRect = training._picture(texture, TextureRect.STRETCH_SCALE)
		surface.add_child(light)
		light.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


func finish_outro() -> void:
	if not is_instance_valid(outro):
		return
	_clear_outro()
	_show_settlement()


func _clear_outro() -> void:
	if is_instance_valid(outro):
		remove_child(outro)
		outro.queue_free()
		outro = null
	for tween in [outro_tween, contact_tween]:
		if tween and tween.is_valid():
			tween.kill()


func _show_settlement() -> void:
	settlement = _surface("MatchSettlement")
	var viewport := _column(settlement)
	var layout := CenterContainer.new()
	layout.size_flags_vertical = Control.SIZE_EXPAND_FILL
	viewport.add_child(layout)
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", training._style(Color("#172539"), training.EDGE, 15, 1, 16))
	layout.add_child(card)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	card.add_child(page)
	var fit := func() -> void:
		card.custom_minimum_size.x = minf(880.0, viewport.size.x)
	viewport.resized.connect(fit)
	fit.call()
	var heading := _centered(result.title, 28, _result_tint())
	page.add_child(heading)
	var explanation: Label = training._label("\n".join(PackedStringArray(result.details)), 15, training.TEXT)
	explanation.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	explanation.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	page.add_child(explanation)
	_show_photo(page, result.photo)
	replay_notice = _centered("", 13, training.MUTED)
	page.add_child(replay_notice)
	var buttons := HFlowContainer.new()
	buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	buttons.add_theme_constant_override("h_separation", 8)
	page.add_child(buttons)
	var campaign: Dictionary = training.snapshot.get("campaign", {})
	if training.plaza_battle_active:
		var destination: String = training.remote_return if training.remote_battle else "plaza"
		var caption: String = {"plaza": "返回广场", "online-plaza": "返回广场", "challenge": "返回关卡",
			"tutorial": ("下一关" if training.snapshot.get("remoteNextTutorial", false) else "返回关卡")}.get(destination, "返回大厅")
		if training.snapshot.get("following", false):
			caption = "停止追踪观战"
		_action(buttons, caption, "ReturnToPlaza", training._close_plaza_battle)
		if destination == "challenge":
			_action(buttons, "重置关卡", "ReplayTraining", training._restart)
	elif campaign.is_empty():
		_action(buttons, "返回训练", "ReturnToTraining", training._open_deck_picker)
		_action(buttons, "再练一局", "ReplayTraining", training._restart)
	else:
		var next: String = result.get("nextLevel", "")
		var destination: String = "challenge-editor" if campaign.get("trial", false) else campaign.kind
		_action(buttons, "返回挑战编辑器" if campaign.get("trial", false) else "返回关卡",
			"ReturnToCampaign", training._open_offline_menu.bind(destination, campaign.id))
		if not next.is_empty():
			if campaign.kind == "tutorial":
				_action(buttons, "下一关", "NextLesson", training._open_offline_menu.bind("tutorial", next))
			else:
				_action(buttons, "下一关", "NextChallenge", training._start_offline_level.bind("challenge", next, training.campaign_deck_id))
		_action(buttons, "重置关卡", "ReplayTraining", training._restart)
	if not result.get("prizes", []).is_empty():
		replay_notice.text = "获得 · " + "、".join(result.prizes.map(func(prize: Dictionary) -> String: return prize.name))
	_action(buttons, "保存录像", "SaveReplay", training._request_replay.bind(false))
	_action(buttons, "导出录像", "ExportReplay", training._request_replay.bind(true))
	settlement.modulate.a = 0.0
	var fade := settlement.create_tween()
	fade.tween_property(settlement, "modulate:a", 1.0, 0.3 / training.playback_rate).set_trans(Tween.TRANS_CUBIC)


func _show_photo(parent: Container, photo: Dictionary) -> void:
	var frame := AspectRatioContainer.new()
	frame.ratio = 16.0 / 9.0
	frame.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	parent.add_child(frame)
	var fit := func() -> void:
		var available: float = maxf(0, minf(parent.size.x, get_viewport_rect().size.x - 78))
		var width := minf(available, minf(720.0, maxf(400.0, get_viewport_rect().size.y * 0.8)))
		frame.custom_minimum_size = Vector2(width, width / frame.ratio)
	parent.resized.connect(fit)
	fit.call()
	var shell := PanelContainer.new()
	var mat := StyleBoxFlat.new()
	mat.bg_color = Color("#192734")
	mat.border_color = Color("#eadbb6")
	mat.set_border_width_all(4)
	mat.set_corner_radius_all(4)
	for side in [SIDE_TOP, SIDE_LEFT, SIDE_RIGHT, SIDE_BOTTOM]:
		mat.set_content_margin(side, 8)
	shell.add_theme_stylebox_override("panel", mat)
	frame.add_child(shell)
	shell.name = "FinishPhoto"
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation", 5)
	shell.add_child(board)
	board.add_child(_centered(photo.caption + " · 第 %d 回合" % int(photo.turn), 14, training.GOLD))
	var seats := ["p2", "p4", "p1", "p3"] if photo.board.get("team", false) else ["p2", "p1"]
	for seat in seats:
		var row := HBoxContainer.new()
		row.name = "FinishPhotoRow" + seat
		row.size_flags_vertical = Control.SIZE_EXPAND_FILL
		row.add_theme_constant_override("separation", 5)
		board.add_child(row)
		var player: Dictionary = photo.board.players[seat]
		var hit: bool = photo.get("targetId", "") == seat
		var tint: Color = training.CYAN if player.friendly else training.RED
		var profile: PanelContainer = training._panel(row, Color("#402934") if hit else Color("#1b2c3f"), tint, 5)
		profile.custom_minimum_size.x = 88
		var stats := VBoxContainer.new()
		stats.alignment = BoxContainer.ALIGNMENT_CENTER
		profile.add_child(stats)
		var avatar: TextureRect = training._picture(training._portrait(player.avatar), TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
		avatar.custom_minimum_size.y = 31
		stats.add_child(avatar)
		stats.add_child(_centered(player.name, 13, tint))
		stats.add_child(_centered("生命 %d/%d" % [int(player.health), int(player.maxHealth)], 14, training.TEXT))
		if hit and photo.has("lifeLost"):
			stats.add_child(_centered("−%s" % str(int(photo.lifeLost)), 16, training.RED))
		stats.add_child(_centered("能量 %d/%d" % [int(player.energy), int(player.energyCap)], 12, training.MUTED))
		stats.add_child(_centered("手牌 %d" % int(player.handCount), 12, training.MUTED))
		for unit: Dictionary in player.units:
			_photo_unit(row, unit, unit.get("id", "") == photo.get("sourceId", "."))
		var support: PanelContainer = training._panel(row, Color("#1b2c3f"), training.EDGE, 5)
		support.custom_minimum_size.x = 86
		var zones := VBoxContainer.new()
		zones.alignment = BoxContainer.ALIGNMENT_CENTER
		support.add_child(zones)
		zones.add_child(_centered("牌堆 %d · 弃牌 %d" % [int(player.deck), player.discard.size()], 12, training.MUTED))
		zones.add_child(_centered("密文 %d" % int(player.cipherCount), 12, training.MUTED))
		var image: Dictionary = player.image if player.image is Dictionary else {}
		var caption := _centered(image.get("name", "影像空置"), 12, training.TEXT)
		caption.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		zones.add_child(caption)
		if not image.is_empty():
			zones.add_child(_centered("耐久 " + training._durability(image.durability), 12, training.MUTED))


func _photo_unit(parent: Container, unit: Dictionary, source: bool) -> void:
	var cell: PanelContainer = training._panel(parent, Color("#26394c"), training.GOLD if source else training.EDGE, 4)
	cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var contents := VBoxContainer.new()
	contents.add_theme_constant_override("separation", 1)
	cell.add_child(contents)
	contents.add_child(_centered(unit.lane, 11, training.MUTED))
	var concealed: bool = bool(unit.get("concealed", false)) or unit.get("status", "") == "NOT_DEPLOYED"
	var texture: Texture2D = null if concealed else training._portrait(unit.get("art", ""))
	var art: Control
	if texture:
		var crop := AspectRatioContainer.new()
		crop.ratio = 0.75
		var face: Control = training._card_surface(texture, training.GOLD if source else training.EDGE, false)
		face.art_surface = "board"
		crop.add_child(face)
		art = crop
		if unit.get("status", "") == "DORMANT":
			art.modulate.a = 0.45
	else:
		art = _centered("?" if concealed else "◇", 26, training.MUTED)
	art.size_flags_vertical = Control.SIZE_EXPAND_FILL
	contents.add_child(art)
	var title := _centered("未公开随从" if concealed else unit.name, 12, training.TEXT)
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	contents.add_child(title)
	if not concealed and unit.has("attack"):
		var stat := "休眠 %d" % int(unit.sleep) if unit.status == "DORMANT" else "攻 %s · 生命 %s/%s" % [unit.attack, unit.health, unit.maxHealth]
		contents.add_child(_centered(stat, 11, training.MUTED))


func show_surrender() -> void:
	if is_instance_valid(confirmation):
		return
	confirmation = _surface("SurrenderConfirmation")
	var page := _column(confirmation)
	page.alignment = BoxContainer.ALIGNMENT_CENTER
	page.add_child(_centered("确认投降？", 27, training.RED))
	page.add_child(_centered("投降后，本局将判为战败。", 15, training.TEXT))
	var buttons := HBoxContainer.new()
	buttons.alignment = BoxContainer.ALIGNMENT_CENTER
	page.add_child(buttons)
	_action(buttons, "继续对局", "CancelSurrender", cancel_surrender).grab_focus()
	_action(buttons, "确认投降", "ConfirmSurrender", training._confirm_surrender)


func cancel_surrender() -> void:
	if is_instance_valid(confirmation):
		remove_child(confirmation)
		confirmation.queue_free()
		confirmation = null
	training._resume_ai()


func clear_match() -> void:
	_clear_outro()
	if is_instance_valid(settlement):
		remove_child(settlement)
		settlement.queue_free()
		settlement = null
	replay_notice = null
	result = {}


func set_replay_notice(message: String) -> void:
	if is_instance_valid(replay_notice):
		replay_notice.text = message


func _surface(node_name: String) -> Control:
	var surface := ColorRect.new()
	training._dress_window(surface)
	surface.name = node_name
	surface.color = Color("#091527f7")
	add_child(surface)
	surface.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	surface.mouse_filter = Control.MOUSE_FILTER_STOP
	return surface


func _column(surface: Control) -> VBoxContainer:
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 7)
	page.mouse_filter = Control.MOUSE_FILTER_PASS
	surface.add_child(page)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 20)
	return page


func _centered(text: String, font_size: int, color: Color) -> Label:
	var label: Label = training._label(text, font_size, color)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return label


func _action(parent: Container, title: String, node_name: String, callback: Callable) -> Button:
	var button: Button = training._button(title)
	button.name = node_name
	button.pressed.connect(callback)
	parent.add_child(button)
	return button


func _result_tint() -> Color:
	match str(result.kind):
		"win": return Color("#ff906e")
		"loss": return Color("#bfc8db")
		_: return training.GOLD
