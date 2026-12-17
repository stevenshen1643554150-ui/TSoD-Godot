extends SceneTree


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var args := Array(OS.get_cmdline_user_args())
	var fixture: String = args.filter(func(arg: String) -> bool: return arg.begins_with("--fixture="))[0].trim_prefix("--fixture=")
	var output: String = args.filter(func(arg: String) -> bool: return arg.begins_with("--output="))[0].trim_prefix("--output=")
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(fixture))
	var battle: Control = load("res://training.tscn").instantiate()
	if not battle.get_script():
		battle.free()
		push_error("Cannot load the native battle script")
		quit(1)
		return
	root.add_child(battle)
	for _i in range(160):
		if battle.snapshot.has("players") and not battle.waiting:
			break
		await create_timer(0.05).timeout
	if not battle.snapshot.has("players") or battle.waiting:
		push_error("Cannot initialize the native fixture")
		quit(1)
		return
	battle.ai_timer.stop()
	battle._apply_ui_theme(data.theme)
	if data.get("lobby", false):
		await _capture_lobby(battle, output)
		return
	var snapshot: Dictionary = battle.snapshot
	snapshot.erase("opening")
	snapshot.merge(data.board, true)
	snapshot.merge({"phase": "action", "mode": "team" if data.team else "solo",
		"controllers": data.controllers, "round": data.round, "turn": data.turn,
		"active": data.active, "ourDecision": data.active == "p1", "actions": data.actions,
		"playVerdicts": data.playVerdicts, "log": data.log, "presentation": [],
		"turnClock": {"key": "parity", "remainingMs": 15000, "limitMs": 15000, "running": true, "local": true}}, true)
	if data.has("forecast"):
		snapshot.forecast = data.forecast
	if data.get("openingFixture") is String:
		snapshot.phase = "setup"
		snapshot.spectator = str(data.openingFixture).begins_with("spectator")
		if data.openingFixture == "spectator-full":
			snapshot.spectatorOpeningVisibility = "full"
		snapshot.ourDecision = not snapshot.spectator
		for key: String in ["opening", "teamOpening", "spectatorOpening"]:
			if data.get(key) is Dictionary:
				snapshot[key] = data[key]
	battle.reduce_motion = true
	battle._set_log_expanded(false)
	battle._render()
	for _i in range(5):
		await process_frame
	await RenderingServer.frame_post_draw
	var frame := root.get_texture().get_image()
	if frame == null or frame.save_png(output + "-native.png") != OK:
		push_error("Native framebuffer readback failed")
		quit(1)
		return
	var boxes := {}
	for key: String in battle.anchors:
		var rect: Rect2 = battle.anchors[key].get_global_rect()
		if rect.has_area():
			boxes[key] = [rect.position.x, rect.position.y, rect.size.x, rect.size.y]
	for item: Array in [["end-turn", battle.find_child("EndTurnAction", true, false)], ["turn-clock", battle.turn_clock_panel],
			["removed-zone", battle.removed_pile], ["event-log", battle.log_scroll]]:
		var control := item[1] as Control
		if control and control.is_visible_in_tree():
			var bounds := control.get_global_rect()
			boxes[item[0]] = [bounds.position.x, bounds.position.y, bounds.size.x, bounds.size.y]
	var measurements := FileAccess.open(output + "-native.json", FileAccess.WRITE)
	measurements.store_string(JSON.stringify(boxes))
	if data.get("openingFixture") is String:
		var seats: int = battle.opening_view.get_child_count()
		if snapshot.spectator:
			var grid := battle.opening_view.find_child("SpectatorOpeningSeats", true, false) as GridContainer
			seats = grid.get_child_count() if grid else 0
		var area := Rect2(Vector2.ZERO, root.size)
		var opening_bounds: Rect2 = battle.opening_scroll.get_global_rect()
		var faces: Array[Node] = battle.opening_view.find_children("OpeningCardFace", "Control", true, false)
		if seats != int(data.openingSeats) or faces.size() != int(data.openingFaces) or battle.log_rail.is_visible_in_tree() or not area.encloses(opening_bounds):
			push_error("Opening view failed seat/card count, log visibility, or viewport bounds")
			quit(1)
			return
		if snapshot.spectator and not faces.is_empty():
			var source := faces[faces.size() / 2] as Control
			var hover := InputEventMouseMotion.new()
			hover.position = source.get_global_rect().get_center()
			root.push_input(hover, true)
			await process_frame
			await RenderingServer.frame_post_draw
			if not battle.card_detail_scroll.is_visible_in_tree() or root.get_texture().get_image().save_png(output + "-hover-native.png") != OK:
				push_error("Opening card hover preview did not render")
				quit(1)
				return
		quit(0)
		return
	var header := {}
	for item: Array in [["masthead", battle.battle_header], ["brand", battle.header_home], ["turn", battle.header_turn],
			["forecast", battle.forecast_meter], ["exit", battle.battle_exit], ["keywords", battle.keywords_button],
			["speeds", battle.header_speed_plate], ["clock", battle.turn_clock_toggle], ["surrender", battle.surrender_button],
			["music", battle.header_music], ["settings", battle.header_settings]]:
		var control := item[1] as Control
		if control.is_visible_in_tree():
			var bounds := control.get_global_rect()
			header[item[0]] = [bounds.position.x, bounds.position.y, bounds.size.x, bounds.size.y]
	var controls := header.keys().filter(func(key: String) -> bool: return key not in ["masthead", "brand", "turn", "forecast"])
	controls.sort_custom(func(a, b) -> bool: return header[a][0] < header[b][0])
	header["tabletop"] = [0, battle.arena.get_global_rect().position.y, 0, 0]
	var header_file := FileAccess.open(output + "-native-header.json", FileAccess.WRITE)
	header_file.store_string(JSON.stringify({"boxes": header, "order": controls, "local": not battle.remote_battle and not battle.plaza_battle_active,
		"viewer": battle.snapshot.handSeat}))
	if not _verify_header_layout(header, controls):
		quit(1)
		return
	var typography := {}
	for item: Array in [["unit-name", battle.find_child("UnitName", true, false)],
			["unit-skills", battle.find_child("UnitSkills", true, false)],
			["end-turn", battle.find_child("EndTurnAction", true, false)],
			["energy", battle.find_child("EnergyValue", true, false)],
			["health", battle.find_child("Health_p2", true, false).find_child("Value", true, false)]]:
		var control := item[1] as Control
		if control and control.is_visible_in_tree():
			var pixels := control.get_theme_font_size("font_size")
			var font := control.get_theme_font("font")
			typography[item[0]] = {"fontSize": pixels, "lineHeight": font.get_height(pixels), "weight": font.get_font_weight()}
	var type_report := FileAccess.open(output + "-native-typography.json", FileAccess.WRITE)
	type_report.store_string(JSON.stringify(typography))
	if data.get("headerOnly", false):
		quit(0)
		return
	var valid := await _verify_battle_layout(battle, output)
	quit(0 if valid and await _verify_art_clip(battle) else 1)


func _verify_header_layout(header: Dictionary, controls: Array) -> bool:
	var view := Rect2(Vector2.ZERO, root.size)
	var previous_right := 0.0
	for info: String in ["brand", "turn", "forecast"]:
		if header.has(info):
			var bounds: Array = header[info]
			if bounds[0] < previous_right:
				push_error("Header information overlaps: " + info)
				return false
			previous_right = bounds[0] + bounds[2]
	for key: String in controls:
		var box: Array = header[key]
		var bounds := Rect2(box[0], box[1], box[2], box[3])
		if not view.encloses(bounds) or bounds.position.x < previous_right:
			push_error("Header control outside viewport or overlapping a sibling: %s %s" % [key, bounds])
			return false
		previous_right = bounds.end.x
	return true


func _capture_lobby(battle: Control, output: String) -> void:
	battle.snapshot.profile.erase("onboarding")
	battle.development_client = true
	battle._open_offline_menu("home")
	var menu: Control = battle.offline_menu
	for _i in range(120):
		if is_instance_valid(menu) and menu.find_child("HomeTitle", true, false):
			break
		await create_timer(0.05).timeout
	for _i in range(4):
		await process_frame
	if not is_instance_valid(menu) or battle.log_stack.is_visible_in_tree() or battle.removed_pile.is_visible_in_tree():
		push_error("A battle-only control appeared in the lobby")
		quit(1)
		return
	var boxes := {}
	var controls := {"home-title": "HomeTitle", "missions": "HomeMissions", "start-game": "Cover_start-game",
		"plaza": "Cover_plaza", "builder": "Home_builder", "draw": "Home_lottery", "backpack": "Home_backpack",
		"replay": "Home_replay", "settings": "Home_settings"}
	for key: String in controls:
		var node := menu.find_child(controls[key], true, false) as Control
		if not node or not node.is_visible_in_tree():
			push_error("Missing native lobby control: " + key)
			quit(1)
			return
		var rect := node.get_global_rect()
		boxes[key] = [rect.position.x, rect.position.y, rect.size.x, rect.size.y]
	await RenderingServer.frame_post_draw
	var frame := root.get_texture().get_image()
	var file := FileAccess.open(output + "-native.json", FileAccess.WRITE)
	file.store_string(JSON.stringify(boxes))
	quit(0 if frame and frame.save_png(output + "-native.png") == OK else 1)


func _verify_battle_layout(battle: Control, output: String) -> bool:
	var unit := battle.anchors["p1:lane:left"] as Button
	var card_size := unit.size
	for player: Dictionary in battle.snapshot.players.values():
		var image_slot := battle.anchors[player.id + ":image"] as Control
		var cipher_slot := battle.anchors[player.id + ":cipher"] as Control
		var attached := image_slot.get_global_rect()
		if image_slot.get_child_count() == 0 or absf(attached.size.aspect() - 0.75) > 0.02 or attached.intersects(cipher_slot.get_global_rect()):
			push_error("Image and cipher slots are not separated for " + player.id)
			return false
		for key: String in battle.anchors:
			if ":lane:" in key and (attached.intersects(battle.anchors[key].get_global_rect()) or cipher_slot.get_global_rect().intersects(battle.anchors[key].get_global_rect())):
				push_error("Support slots overlap " + key)
				return false
	for key: String in battle.anchors:
		if ":lane:" in key and not battle.anchors[key].size.is_equal_approx(card_size):
			push_error("A follower slot has a different size: %s" % key)
			return false
	var card: Button = battle.hand.get_child(0).get_child(0)
	if is_zero_approx(card.resting_angle) or not is_zero_approx(battle.hand.get_child(1).get_child(0).resting_angle):
		push_error("The hand did not use the expected fan angles")
		return false
	var pivot := card.size * Vector2(0.5, 0.9)
	var wing := (Vector2(2.0, 3.0) - pivot).rotated(card.resting_angle) + pivot
	card.set_meta("hand_selected", true)
	card._update_fan()
	var settled := is_zero_approx(card.get_node("BattleCardSurface").rotation) and card._has_point(wing)
	card.set_meta("hand_selected", false)
	card._update_fan()
	if not settled:
		push_error("A fanned hand card lost the pointer hit area when it straightened")
		return false
	for player: Dictionary in battle.snapshot.players.values():
		if not player.friendly:
			var opponent_row := battle.anchors[player.id + ":hand"] as Container
			var opponent_face: Control = opponent_row.get_child(0).get_child(0).get_child(0)
			var life_bar: Rect2 = battle.anchors[player.id + ":life"].get_global_rect()
			var art_bounds := opponent_face.get_global_transform() * opponent_face.get_rect().abs()
			if is_zero_approx(opponent_face.rotation) or art_bounds.end.y > life_bar.position.y + 1.0:
				push_error("Enemy hand %s: rotation %.4f, art bottom %.1f, life top %.1f" %
					[player.id, opponent_face.rotation, art_bounds.end.y, life_bar.position.y])
				return false
	if battle.snapshot.team:
		var partner_id := "p3"
		var visible_face: Control = battle.partner_hand.get_child(0).get_child(0).get_node("BattleCardSurface")
		if is_zero_approx(visible_face.rotation):
			push_error("Visible teammate hand is not fanned")
			return false
		battle.snapshot.hands.erase(partner_id)
		battle._render()
		for _i in range(4):
			await process_frame
		var concealed: Control = battle.partner_hand.get_child(0).get_child(0).get_child(0)
		if is_zero_approx(concealed.rotation):
			push_error("Concealed teammate hand is not fanned")
			return false
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(output + "-native-concealed-partner.png")
	var area := Rect2(Vector2.ZERO, root.size)
	var footer: Rect2 = battle.orders_footer.get_global_rect()
	if not area.encloses(footer) or footer.intersects(battle.hand.get_global_rect()):
		push_error("Turn controls overlap the hand or run offscreen")
		return false
	for group: Control in battle.find_children("Burdens_*", "HBoxContainer", true, false):
		if footer.intersects(group.get_global_rect()):
			push_error("Turn controls cover a burden display")
			return false
	var end := battle.find_child("EndTurnAction", true, false) as Button
	if not end or not battle.battle_actions_scroll.get_global_rect().encloses(end.get_global_rect()):
		push_error("The end-turn action is clipped by its container")
		return false
	for pocket: Control in battle.hand.get_children():
		var front: Control = pocket.get_child(0).get_node("BattleCardSurface")
		var art := front.get_global_transform() * Rect2(Vector2.ZERO, front.size)
		for key: String in battle.anchors:
			if (key.ends_with(":life") or key.ends_with(":hand-count") or ":lane:" in key) and art.intersects(battle.anchors[key].get_global_rect()):
				push_error("Fanned hand artwork overlaps the board: %s" % key)
				return false
	var arena: Rect2 = battle.arena.get_global_rect()
	if not area.encloses(battle.removed_pile.get_global_rect()):
		push_error("The removed-card control is outside the viewport")
		return false
	battle._set_log_expanded(true)
	await process_frame
	if arena != battle.arena.get_global_rect() or battle.removed_pile.get_global_rect().intersects(battle.log_scroll.get_global_rect()):
		push_error("The log changes the board geometry or covers the removed pile")
		return false
	battle._set_log_expanded(false)
	var original_hand: Array = battle.snapshot.hand.duplicate()
	for seat: Dictionary in battle.snapshot.players.values():
		seat.handCount = 0 if not seat.friendly else 7
	battle.snapshot.hand = []
	for index in range(7):
		var entry: Dictionary = original_hand[index % original_hand.size()].duplicate()
		entry.id = "parity-hand-%d" % index
		battle.snapshot.hand.append(entry)
	battle._render()
	for _i in range(5):
		await process_frame
	for key: String in battle.anchors:
		if ":lane:" in key and not battle.anchors[key].size.is_equal_approx(card_size):
			push_error("Hand count changes altered follower card size: %s" % key)
			return false
	return true


func _verify_art_clip(battle: Control) -> bool:
	var tile: Button = battle.anchors["p1:lane:left"]
	var surface: Control = tile.get_node("BattleCardSurface")
	var bounds := Rect2i(surface.get_global_rect())
	var source := Image.create_empty(64, 64, false, Image.FORMAT_RGBA8)
	var captures: Array[Image] = []
	for color: Color in [Color.MAGENTA, Color.LIME]:
		source.fill(color)
		surface.artwork = ImageTexture.create_from_image(source)
		surface.queue_redraw()
		await process_frame
		await RenderingServer.frame_post_draw
		captures.append(root.get_texture().get_image().get_region(bounds))
	var size_of_card := captures[0].get_size()
	if captures[0].get_pixelv(size_of_card / 2) == captures[1].get_pixelv(size_of_card / 2):
		push_error("The card mask hid the artwork")
		return false
	var padding := 3 if surface.beveled_frame else 2
	var corners := [Vector2i(padding, padding), Vector2i(size_of_card.x - 1 - padding, padding),
		Vector2i(padding, size_of_card.y - 1 - padding), size_of_card - Vector2i.ONE * (padding + 1)]
	for corner: Vector2i in corners:
		if captures[0].get_pixelv(corner) != captures[1].get_pixelv(corner):
			push_error("Artwork leaked past its frame at %s" % corner)
			return false
	return true
