extends Control

var game: Control
var menu: Control
var resume_box: VBoxContainer
var notice_box: VBoxContainer
var clock: Label
var deadline := 0.0
var collapsed := false
var current_state: Dictionary
var signature := ""
var next_poll := 0.0


func setup(controller: Control, owner_menu: Control) -> void:
	game = controller
	menu = owner_menu
	mouse_filter = MOUSE_FILTER_IGNORE
	resume_box = _stack("MatchResumeDock", PRESET_TOP_RIGHT, 356)
	resume_box.grow_horizontal = GROW_DIRECTION_BEGIN
	resume_box.position.y += 78
	notice_box = _stack("ServerAnnounceDock", PRESET_BOTTOM_RIGHT, 356)
	notice_box.grow_vertical = GROW_DIRECTION_BEGIN
	collapsed = game.settings.get_value("appearance", "resume_collapsed", false)


func _stack(id: String, preset: int, width: float) -> VBoxContainer:
	var group := VBoxContainer.new()
	group.name = id
	group.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(group)
	group.set_anchors_preset(preset)
	group.offset_left = -width - 16.0
	group.offset_right = -16.0
	group.offset_top = -16.0 if preset == PRESET_BOTTOM_RIGHT else 16.0
	group.offset_bottom = group.offset_top
	group.add_theme_constant_override("separation", 8)
	return group


func _process(_delta: float) -> void:
	if not is_visible_in_tree():
		return
	var now := Time.get_unix_time_from_system()
	if is_instance_valid(clock):
		var seconds := maxi(0, ceili(deadline - now))
		clock.text = "%d:%02d" % [floori(seconds / 60.0), seconds % 60]
	if now >= next_poll and not game.waiting and not game.plaza_battle_active and game.online_state.has("account"):
		next_poll = now + 5.0
		game._send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "lobby-status"})


func refresh(state: Dictionary) -> void:
	current_state = state
	var logged_in := state.has("account")
	var remote: Dictionary = state.get("activeMatch", {})
	var team: String = state.get("teamRoom", "")
	var local: bool = not logged_in and game.match_started and not game.snapshot.is_empty() and game.snapshot.get("phase", "") != "ended"
	var notices: Array = state.get("announcements", [])
	var game_notices: Array = (state if logged_in else game.snapshot.get("profile", {})).get("gameNotices", [])
	var dismissed: Array = game.settings.get_value("notices", "dismissed", [])
	game_notices = game_notices.filter(func(row: Dictionary) -> bool: return not row.id in dismissed)
	var countdown: Dictionary = remote.get("countdown", {})
	if not countdown.is_empty():
		deadline = Time.get_unix_time_from_system() + (float(countdown.deadline) - float(countdown.serverTime)) / 1000.0
	var display_data := JSON.stringify([remote.get("room"), remote.get("turn"), remote.get("awaitingChoice"),
		countdown.is_empty(), team, local, game.snapshot.get("phase"), notices, game_notices, collapsed, menu.page_name])
	if display_data == signature:
		return
	signature = display_data
	game._clear(resume_box)
	game._clear(notice_box)
	resume_box.offset_left = -192.0 if collapsed else -372.0
	resume_box.offset_right = -16.0
	resume_box.offset_bottom = resume_box.offset_top
	clock = null
	var plaza: bool = menu.page_name in ["plaza", "online-plaza"]
	notice_box.set_anchor(SIDE_LEFT, 0.0 if plaza else 1.0)
	notice_box.set_anchor(SIDE_RIGHT, 0.0 if plaza else 1.0)
	notice_box.offset_left = 16.0 if plaza else -372.0
	notice_box.offset_right = 372.0 if plaza else -16.0
	if local or not remote.is_empty() or not team.is_empty():
		var title := "进行中的 2v2 对局" if not team.is_empty() and remote.is_empty() else "进行中的对局"
		var is_yours: bool = remote.get("turn") == "your-turn" or local and game.snapshot.get("ourDecision", false)
		var status: String = {"your-turn": "你的回合", "opponent-turn": "对手的回合", "opening": "起手阶段"}.get(remote.get("turn", ""), "")
		if local:
			status = "起手阶段" if game.snapshot.get("phase") == "setup" else ("你的回合" if is_yours else "对手的回合")
		if not remote.is_empty() and remote.get("awaitingChoice", false):
			status = "等待你选择"
		var content := _panel(resume_box)
		var heading := HBoxContainer.new()
		content.add_child(heading)
		var toggle_text := "▾ " + title if collapsed else title
		_button(heading, toggle_text, _toggle).size_flags_horizontal = SIZE_EXPAND_FILL
		if not countdown.is_empty() and is_yours:
			clock = _label(heading, "0:00", 18, game.GOLD)
			clock.autowrap_mode = TextServer.AUTOWRAP_OFF
			clock.custom_minimum_size.x = 48
			clock.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		if not collapsed:
			_button(heading, "最小化", _toggle)
			if not status.is_empty():
				_label(content, status, 15, game.GOLD if is_yours else game.TEXT)
			var actions := HBoxContainer.new()
			content.add_child(actions)
			var enter := func(surrender: bool) -> void:
				if game.waiting:
					return
				if local:
					game._close_offline_menu()
					if surrender:
						game._open_surrender()
				else:
					game.resume_surrender = surrender
					game._open_remote_battle(false, str(remote.get("room", team)), remote.is_empty(), remote.get("returnToPlaza", false))
			_button(actions, "回到对局", enter.bind(false)).size_flags_horizontal = SIZE_EXPAND_FILL
			if (local and game.snapshot.get("phase") == "action") or remote.get("turn") in ["your-turn", "opponent-turn"]:
				_button(actions, "投降", enter.bind(true))
	for entry: Dictionary in notices.slice(0, 3):
		var content := _panel(notice_box)
		var heading := HBoxContainer.new()
		content.add_child(heading)
		_label(heading, "服务器通告", 18, game.GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
		_button(heading, "×", func() -> void:
			game._send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "dismiss-announcement", "id": entry.id}))
		var reason: Dictionary = entry.get("reason", {})
		var first := "en" if game.locale == "en" else "zh"
		var second := "zh" if first == "en" else "en"
		var preferred: String = reason.get(first, "")
		_label(content, preferred if not preferred.is_empty() else str(reason.get(second, "")), 15, game.TEXT)
	for entry: Dictionary in game_notices.slice(0, maxi(0, 3 - notices.size())):
		var content := _panel(notice_box)
		var heading := HBoxContainer.new()
		content.add_child(heading)
		_label(heading, entry.title, 17, game.GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
		_button(heading, "×", _dismiss_game_notice.bind(entry, logged_in))
		_label(content, entry.text, 15, game.TEXT)


func _dismiss_game_notice(entry: Dictionary, online: bool) -> void:
	if game.waiting:
		return
	if online and entry.has("room"):
		game._send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "dismiss-plaza-notice", "room": entry.room})
	elif online and str(entry.id).begins_with("incident:"):
		game._send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "dismiss-incident-notice", "id": entry.id.trim_prefix("incident:")})
	else:
		var dismissed: Array = game.settings.get_value("notices", "dismissed", [])
		dismissed.append(entry.id)
		game._remember("notices", "dismissed", dismissed.slice(maxi(0, dismissed.size() - 64)))
		refresh(current_state)


func _toggle() -> void:
	collapsed = not collapsed
	game._remember("appearance", "resume_collapsed", collapsed)
	refresh(current_state)


func _panel(parent: Container) -> VBoxContainer:
	var panel: PanelContainer = game._panel(parent, Color("#172a40"), game.EDGE, 12)
	game._dress_window(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 7)
	panel.add_child(column)
	return column


func _button(parent: Container, title: String, action: Callable) -> Button:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(action)
	return button


func _label(parent: Container, title: String, font: int, color: Color) -> Label:
	var label: Label = game._label(title, font, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label
