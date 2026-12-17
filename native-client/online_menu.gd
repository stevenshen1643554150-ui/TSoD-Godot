extends VBoxContainer

const MODES := {"training": "训练模式", "casual": "匹配", "ranked": "排位", "arena": "传统", "event": "活动"}
var game: Control
var menu: Control
var mode := ""
var team := false
var content: VBoxContainer
var state: Dictionary
var queue: Dictionary
var party: Dictionary
var status: Label
var tick := Timer.new()
var deck_id := ""
var allow_ai := false
var opponent_id := ""
var training_order := "first"
var social_page := ""
var friends: Array
var invite_dialog: AcceptDialog
var opening_team_invites := false
var ai_partner := false
var team_queue_status: Label
var team_clock_offset := 0.0
var team_joined_at := 0.0
var player_profile: Dictionary
var native_update_action: Button
var native_update_label: Label
var native_update_address: LineEdit
var checked_server_release := ""


func setup(controller: Control, owner_menu: Control, selected_mode: String, team_format: bool) -> void:
	game = controller
	menu = owner_menu
	mode = selected_mode
	team = team_format
	deck_id = game.online_preferred_deck
	state = game.online_state
	var frame: PanelContainer = game._panel(self, Color("#12273e"), game.EDGE, 14)
	game._dress_window(frame)
	if team:
		frame.name = "TeamPartyPanel"
		frame.custom_minimum_size.x = 620.0
		frame.size_flags_horizontal = SIZE_SHRINK_CENTER
	content = VBoxContainer.new()
	content.add_theme_constant_override("separation", 16 if team else 9)
	frame.add_child(content)
	status = game._label("", 15, game.GOLD)
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(status)
	add_child(tick)
	tick.wait_time = 1.1
	tick.timeout.connect(_poll)
	tick.start()
	_render()
	if game.native_update_enabled and _incompatible():
		_check_update_after_mismatch()
	elif state.has("account"):
		if mode.is_empty():
			_send({"command": "match-status"})
		elif team:
			_send({"command": "team-status"})
	elif state.get("remoteVersion", "").is_empty() and not game.online_server.is_empty():
		_send({"command": "connect", "address": game.online_server})


func _button(parent: Container, title: String, callback: Callable) -> Button:
	var button: Button = game._button(title)
	parent.add_child(button)
	button.pressed.connect(callback)
	return button


func _label(parent: Container, title: String, size: int = 15) -> Label:
	var label: Label = game._label(title, size, game.TEXT)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _line_edit(placeholder: String, value := "", protected := false) -> LineEdit:
	var line := LineEdit.new()
	line.placeholder_text = game._message_text(placeholder)
	line.text = value
	line.secret = protected
	line.max_length = 2048 if not protected else 256
	line.size_flags_horizontal = SIZE_EXPAND_FILL
	content.add_child(line)
	return line


func _send(payload: Dictionary) -> void:
	if not game.waiting:
		game._send("/online", HTTPClient.METHOD_POST, payload)


func _poll() -> void:
	_update_team_wait()
	if game.waiting or game.plaza_battle_active or is_instance_valid(game.deck_editor) or not is_visible_in_tree():
		return
	if game.native_update_enabled and game.native_update_state.get("phase") in ["downloading", "verifying", "switching"]:
		game._send("/native-client-update")
		return
	if not state.has("account"):
		return
	if not social_page.is_empty():
		return
	if team and not mode.is_empty():
		_send({"command": "team-status"})
	elif _queue_mode() in ["casual", "ranked", "activity", "arena"]:
		_send({"command": "queue-status", "mode": _queue_mode()})


func receive(response: Dictionary, success: bool) -> void:
	if not success:
		opening_team_invites = false
		status.text = str(response.get("error", "联机请求失败。"))
		if response.has("origin") and (state.has("account") != response.has("account") or state.get("remoteVersion", "") != response.get("remoteVersion", "")):
			state = response
			_render()
		_check_update_after_mismatch()
		return
	status.text = ""
	if state.get("account", {}).get("username") != response.get("account", {}).get("username"):
		friends.clear()
		player_profile.clear()
		social_page = ""
	if response.has("friends"):
		friends = response.friends
		if opening_team_invites:
			opening_team_invites = false
			_show_team_invites()
	if response.has("playerProfile"):
		player_profile = response.playerProfile
	var old := JSON.stringify([state, queue, party])
	state = response
	queue = response.get("queue", {})
	if response.has("team") or not state.has("account"):
		party = response.get("team", {})
	if response.has("teamServerTime"):
		team_clock_offset = float(response.teamServerTime) - Time.get_unix_time_from_system() * 1000.0
	if response.has("soloRoom") and game.online_auto_enter:
		game._open_remote_battle(false, str(response.soloRoom), false)
	elif queue.has("room") or party.has("room"):
		var is_team: bool = party.has("room")
		game._open_remote_battle(false, str(party.room if is_team else queue.room), is_team)
	elif old != JSON.stringify([state, queue, party]):
		_render()


func _render() -> void:
	game._clear(content)
	var account: Dictionary = state.get("account", {})
	if account.is_empty() or _incompatible():
		_login()
		return
	if game.native_update_enabled and mode.is_empty():
		_make_native_update_row()
	if not account.testNotice.accepted:
		_test_notice()
		return
	if account.get("onboarding", "") == "nickname":
		_label(content, "设置昵称", 21)
		var nickname := _line_edit("昵称")
		_button(content, "保存昵称", func() -> void: _send({"command": "onboarding-nickname", "nickname": nickname.text}))
		return
	if account.get("onboarding", "") == "tutorial-choice":
		_label(content, "是否开始新手教学？", 21)
		_button(content, "开始新手教学", func() -> void:
			game.online_auto_enter = true
			_send({"command": "start-tutorial"}))
		_button(content, "直接进入大厅", _send.bind({"command": "finish-onboarding"}))
		return
	if mode.is_empty():
		match social_page:
			"friends": _friend_list()
			"profile": _public_profile()
			_: _lobby(account)
	else:
		_mode_queue()


func _login() -> void:
	_label(content, "联机服务器", 24)
	var address := _line_edit("请输入联机地址", state.get("origin", game.online_server))
	native_update_address = address
	address.name = "OnlineServerAddress"
	_button(content, "连接服务器", func() -> void: _send({"command": "connect", "address": address.text})).name = "ConnectOnlineServer"
	if game.native_update_enabled:
		_make_native_update_row()
	var found: String = state.get("remoteVersion", "")
	if found.is_empty():
		return
	_label(content, "服务器版本  " + found)
	if _incompatible():
		return
	var account := _line_edit("账号")
	var password := _line_edit("密码", "", true)
	var buttons := HFlowContainer.new()
	content.add_child(buttons)
	for caption: String in ["登录", "注册"]:
		var auth := "" if caption == "注册" else "LoginOnline"
		var button := _button(buttons, caption, func() -> void:
			_send({"command": "login" if caption == "登录" else "register",
				"username": account.text, "password": password.text})
			password.clear())
		if not auth.is_empty():
			button.name = auth


func _incompatible() -> bool:
	var server: String = str(state.get("remoteVersion", ""))
	var local: String = str(state.get("clientVersion", ""))
	return not server.is_empty() and not local.is_empty() and server != local


func _check_update_after_mismatch() -> void:
	if game.native_update_enabled and not game.waiting and _incompatible() and checked_server_release != str(state.remoteVersion):
		checked_server_release = str(state.remoteVersion)
		game._send("/native-client-update", HTTPClient.METHOD_POST,
			{"operation": "check", "address": state.get("origin", "")})


func _make_native_update_row() -> void:
	var line := HFlowContainer.new()
	content.add_child(line)
	native_update_action = _button(line, "检查原生客户端更新", _native_update_pressed)
	native_update_action.name = "NativeClientUpdateAction"
	native_update_label = _label(line, "")
	native_update_label.name = "NativeClientUpdateStatus"
	refresh_native_update()


func _native_update_pressed() -> void:
	if game.waiting:
		return
	var update: Dictionary = game.native_update_state
	var phase: String = update.get("phase", "")
	var operation := "restart" if phase == "ready" else ("start" if phase == "available" or update.get("retry", false) else "check")
	var address: String = native_update_address.text if is_instance_valid(native_update_address) and native_update_address.is_inside_tree() else state.get("origin", game.online_server)
	game._send("/native-client-update", HTTPClient.METHOD_POST, {"operation": operation, "address": address})


func refresh_native_update() -> void:
	if not is_instance_valid(native_update_action) or not native_update_action.is_inside_tree():
		return
	var update: Dictionary = game.native_update_state
	var phase: String = update.get("phase", "")
	var heading := "检查原生客户端更新"
	var detail := ""
	match phase:
		"available":
			heading = "下载并安装更新"
			detail = "%s → %s · %.1f MiB" % [update.version, update.target, float(update.bytes) / 1048576.0]
		"ready":
			heading = "重新启动并进入新版"
			detail = str(update.get("target", ""))
		"downloading":
			heading = "正在下载原生更新…"
			detail = "%.1f / %.1f MiB" % [float(update.get("received", 0)) / 1048576.0, float(update.get("bytes", 0)) / 1048576.0]
		"verifying":
			heading = "正在校验并还原文件…"
			detail = "%d / %d" % [int(update.get("verified", 0)), int(update.get("files", 0))]
		"switching":
			heading = "正在切换原生版本…"
		"current":
			detail = "服务器暂无适用于此版本的原生增量包。" if _incompatible() else "当前没有可用的原生更新。"
		"error":
			heading = "重试更新" if update.get("retry", false) else heading
			detail = str(update.get("error", ""))
	native_update_action.text = game._message_text(heading)
	native_update_action.disabled = phase in ["checking", "downloading", "verifying", "switching"]
	native_update_label.text = game._message_text(detail)


func _test_notice() -> void:
	_label(content, "测试须知", 24)
	_label(content, "本作品的程序框架、美术及音乐均借助人工智能技术生成或制作。")
	_label(content, "测试数据可能随时重置或删除，不保证继承至后续版本。")
	_label(content, "本游戏包含部分不适宜未成年人接触的内容，仅面向年满18周岁的玩家开放。")
	_label(content, "测试期间可能出现程序错误、数据异常及服务器中断。")
	var adult := CheckBox.new()
	adult.text = "我确认自己已年满18周岁。"
	content.add_child(adult)
	var agreed := CheckBox.new()
	agreed.text = "我已阅读并同意完整测试须知。"
	content.add_child(agreed)
	var accept := _button(content, "确认并进入游戏", func() -> void:
		_send({"command": "accept-test-notice", "adult": adult.button_pressed, "agreed": agreed.button_pressed}))
	accept.disabled = true
	adult.toggled.connect(func(_value: bool) -> void: accept.disabled = not (adult.button_pressed and agreed.button_pressed))
	agreed.toggled.connect(func(_value: bool) -> void: accept.disabled = not (adult.button_pressed and agreed.button_pressed))
	_button(content, "退出登录", _send.bind({"command": "logout"}))


func _lobby(account: Dictionary) -> void:
	_label(content, str(account.nickname), 24)
	_label(content, "联机版本  " + str(state.remoteVersion))
	var links := HFlowContainer.new()
	content.add_child(links)
	_button(links, "开始游戏", menu.open.bind("play"))
	_button(links, "广场", menu.open.bind("online-plaza"))
	_button(links, "套牌构筑", game._open_online_deck_editor).name = "OpenOnlineDeckEditor"
	_button(links, "抽卡", menu.open.bind("online-lottery")).name = "OpenOnlineLottery"
	_button(links, "背包", menu.open.bind("online-backpack")).name = "OpenOnlineBackpack"
	_button(links, "个人信息", menu.open.bind("online-profile")).name = "OpenOnlineProfile"
	_button(links, "当前任务", menu.open.bind("online-missions")).name = "OpenOnlineMissions"
	_button(links, "小游戏", menu.open.bind("online-arcade")).name = "OpenOnlineArcade"
	_button(links, "游戏设置", menu.open.bind("settings")).name = "OpenOnlineSettings"
	_button(links, "2v2 房间", menu.open_online_mode.bind("casual", true))
	_button(links, "好友", _open_friends).name = "OpenOnlineFriends"
	_button(links, "退出登录", _send.bind({"command": "logout"}))


func refresh_account_decks(next: Dictionary) -> void:
	state = next
	if not game.online_preferred_deck.is_empty() and not queue.get("queued", false):
		deck_id = game.online_preferred_deck
	_render()


func _open_friends() -> void:
	social_page = "friends"
	_render()
	_send({"command": "friends"})


func _leave_friends() -> void:
	social_page = ""
	_render()


func _friend_list() -> void:
	var header := HBoxContainer.new()
	content.add_child(header)
	_label(header, "好友", 22).size_flags_horizontal = SIZE_EXPAND_FILL
	_button(header, "刷新", _send.bind({"command": "friends"}))
	_button(header, "返回联机大厅", _leave_friends)
	var request_row := HBoxContainer.new()
	content.add_child(request_row)
	var target := _line_edit("好友账号")
	target.max_length = 24
	target.size_flags_horizontal = SIZE_EXPAND_FILL
	request_row.add_child(target)
	var invite := func() -> void:
		var username := target.text.strip_edges()
		if not username.is_empty():
			_send({"command": "friend-request", "friend": username})
	_button(request_row, "发送申请", invite)
	target.text_submitted.connect(func(_value: String) -> void: invite.call())
	if friends.is_empty():
		_label(content, "暂无好友或申请。")
	for friend: Dictionary in friends:
		var row := HFlowContainer.new()
		content.add_child(row)
		var username: String = friend.username
		var relation: String = friend.relation
		var avatar: Control = game._card_surface(game._portrait("skin-" + str(friend.skin)), game.EDGE, false, true)
		avatar.custom_minimum_size = Vector2(32, 32)
		row.add_child(avatar)
		var description := "待接受申请" if relation == "incoming" else "申请已发送" if relation == "outgoing" else "在线" if friend.get("online", false) else "离线"
		_label(row, "%s（%s） · %s" % [friend.name, username, game._message_text(description)])
		_button(row, "查看资料", _open_public_profile.bind(username))
		var active: Dictionary = friend.get("match", {})
		if not active.is_empty() and not active.get("opponent", false):
			if active.get("needsWager", false):
				_button(row, "前往广场", menu.open.bind("online-plaza"))
			else:
				_button(row, "追踪观战", game._open_remote_battle.bind(true, str(active.room), bool(active.get("team", false)), false, username))
		if relation == "incoming":
			_button(row, "接受", _send.bind({"command": "friend-accept", "friend": username}))
		_button(row, "拒绝" if relation == "incoming" else "撤回" if relation == "outgoing" else "移除",
			_confirm_friend_removal.bind(friend))


func _confirm_friend_removal(friend: Dictionary) -> void:
	if game.waiting:
		return
	if friend.relation != "friend":
		_send({"command": "friend-remove", "friend": friend.username})
		return
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = game._message_text("确定移除 %s？") % friend.name
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		_send({"command": "friend-remove", "friend": friend.username})
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _open_public_profile(username: String) -> void:
	if game.waiting:
		return
	social_page = "profile"
	player_profile = {}
	_render()
	_send({"command": "player-profile", "friend": username})


func _public_profile() -> void:
	_button(content, "返回好友", _open_friends)
	if player_profile.is_empty():
		_label(content, "正在读取玩家资料…")
		return
	var identity := HBoxContainer.new()
	content.add_child(identity)
	var avatar: Control = game._card_surface(game._portrait("skin-" + str(player_profile.skin)), game.EDGE, false, true)
	avatar.custom_minimum_size = Vector2(68, 68)
	identity.add_child(avatar)
	_label(identity, "%s（%s）" % [player_profile.name, player_profile.username], 23)
	if not str(player_profile.get("titleName", "")).is_empty():
		_label(content, str(player_profile.titleName))
	_label(content, "排位段位 · " + str(player_profile.rankName))
	var rate: Variant = player_profile.get("winRate")
	_label(content, "排位胜率 · " + ("—" if rate == null else "%.1f%%" % (float(rate) / 100.0)))


func _queue_mode() -> String:
	return "activity" if mode == "event" else ("ai" if mode == "training" else mode)


func _mode_queue() -> void:
	if team:
		_team_queue()
		return
	_label(content, "%s  ·  %s" % [game._message_text(MODES.get(mode, mode)), "2v2" if team else "1v1"], 23)
	var back := _button(content, "返回广场" if menu._is_plaza_format() else "返回联机大厅",
		menu.open.bind(menu.format_return if menu._is_plaza_format() else "online"))
	back.disabled = queue.get("queued", false) or party.has("party")
	if mode == "event" and not state.get("activityOpen", false):
		_label(content, "活动尚未开放")
		return
	var arena := mode == "arena"
	var active: bool = state.get("activeMatch") is Dictionary
	var queued: bool = queue.get("queued", false)
	if mode == "event":
		_label(content, str(state.get("activityTitle", "活动")), 19)
		_label(content, str(state.get("activityRules", "")))
	var reward: String = state.get("queueRewards", {}).get(mode, "")
	if not reward.is_empty():
		_label(content, reward)
	if not team and mode != "training":
		_label(content, "当前排队 %s 人" % str(int(queue.count) if queue.has("count") else "…"))
	if active and not team:
		_label(content, "已有进行中的对局。")
		return
	var picker := OptionButton.new()
	picker.name = "OnlineDeck"
	for entry: Dictionary in state.get("decks", []):
		picker.add_item(entry.name)
		picker.set_item_metadata(picker.item_count - 1, entry.id)
		if entry.id == deck_id:
			picker.select(picker.item_count - 1)
	if picker.item_count:
		deck_id = str(picker.get_selected_metadata())
	picker.item_selected.connect(func(_index: int) -> void: deck_id = str(picker.get_selected_metadata()))
	content.add_child(picker)
	picker.visible = not arena
	picker.disabled = queued
	if not queued:
		_button(content, "构筑和图鉴", game._open_online_deck_editor).name = "OpenOnlineDeckEditor"
	if mode == "casual":
		var ai := CheckBox.new()
		ai.text = "允许匹配到人机对手"
		ai.disabled = queued
		ai.button_pressed = allow_ai
		ai.toggled.connect(func(value: bool) -> void: allow_ai = value)
		content.add_child(ai)
		_label(content, "优先匹配玩家。等待 10 秒后，可匹配 AI。")
	if queued:
		_button(content, "结束排队", _send.bind({"command": "dequeue", "mode": _queue_mode()}))
	elif mode == "training":
		_label(content, "对手示例套牌")
		var opponent := OptionButton.new()
		for entry: Dictionary in state.get("trainingOpponents", []):
			opponent.add_item(entry.name)
			opponent.set_item_metadata(opponent.item_count - 1, entry.id)
			if entry.id == opponent_id:
				opponent.select(opponent.item_count - 1)
		content.add_child(opponent)
		if opponent.item_count:
			opponent_id = str(opponent.get_selected_metadata())
		opponent.item_selected.connect(func(_index: int) -> void: opponent_id = str(opponent.get_selected_metadata()))
		_label(content, "先后手")
		var order := OptionButton.new()
		order.add_item(game._message_text("固定先手"))
		order.add_item(game._message_text("固定后手"))
		order.select(1 if training_order == "second" else 0)
		order.item_selected.connect(func(index: int) -> void: training_order = "second" if index == 1 else "first")
		content.add_child(order)
		_label(content, "与指定示例套牌不限时练习，金币和胜点均为 0。")
		var start := _button(content, "开始训练模式", func() -> void:
			game.online_auto_enter = true
			_send({"command": "start-ai", "deckId": deck_id, "opponentId": opponent_id, "turnOrder": training_order}))
		start.disabled = deck_id.is_empty() or opponent.item_count == 0
	else:
		var start := _button(content, "开始队列", func() -> void:
			_send({"command": "enqueue", "mode": _queue_mode(), "deckId": deck_id, "allowComputer": allow_ai}))
		start.disabled = (not arena and deck_id.is_empty()) or not queue.has("count")
		if mode == "event" or arena and state.get("arenaTrainingOpen", true):
			var computer := _button(content, "开始人机对战", func() -> void:
				game.online_auto_enter = true
				_send({"command": "start-arena-ai" if arena else "start-activity", "deckId": deck_id}))
			computer.disabled = not arena and deck_id.is_empty()


func _team_queue() -> void:
	var current: Dictionary = party.get("party", {})
	var labels := {"ai": "训练模式", "casual": "匹配", "ranked": "排位", "arena": "传统", "activity": "活动"}
	var selected_mode: String = current.get("mode", _queue_mode())
	_label(content, "%s · 2v2" % game._message_text(labels.get(selected_mode, selected_mode)), 24)
	var queued: bool = current.has("joinedAt")
	var back := _button(content, "返回广场" if menu._is_plaza_format() else "返回联机大厅",
		menu.open.bind(menu.format_return if menu._is_plaza_format() else "online"))
	back.disabled = not current.is_empty()
	if current.is_empty():
		for invite: Dictionary in party.get("invitations", []):
			var invitation := HFlowContainer.new()
			content.add_child(invitation)
			_label(invitation, "%s 邀请你参加 2v2 · %s" % [invite.get("fromName", invite.from), labels.get(invite.mode, invite.mode)])
			_button(invitation, "接受邀请",
				_send.bind({"command": "team-join", "party": invite.party}))
		var mode_open: bool = selected_mode != "activity" or state.get("activityOpen", false)
		_button(content, "创建房间" if mode_open else "活动尚未开放",
			_send.bind({"command": "team-create", "mode": _queue_mode()})).disabled = not mode_open
		return
	if selected_mode != _queue_mode():
		_label(content, "切换模式前，请先离开当前房间。")
	var host: bool = current.host == state.account.username
	var seats := HBoxContainer.new()
	seats.name = "TeamPartySeats"
	seats.add_theme_constant_override("separation", 10)
	content.add_child(seats)
	for index in range(2):
		var panel: PanelContainer = game._panel(seats, Color("#192d46"), game.EDGE, 10)
		panel.size_flags_horizontal = SIZE_EXPAND_FILL
		var column := VBoxContainer.new()
		column.alignment = BoxContainer.ALIGNMENT_CENTER
		column.custom_minimum_size.y = 74
		panel.add_child(column)
		if index >= current.members.size():
			var invite := _button(column, "＋  邀请好友", _request_team_invites)
			invite.name = "TeamPartyInvite"
			invite.disabled = not host or queued
			continue
		var member: Dictionary = current.members[index]
		_label(column, member.username, 18)
		_label(column, "房主" if member.username == current.host else ("已准备" if member.ready else "未准备"), 14)
	var arena := selected_mode == "arena"
	var picker := OptionButton.new()
	picker.name = "TeamPartyDeck"
	picker.fit_to_longest_item = false
	picker.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	for entry: Dictionary in state.get("decks", []):
		picker.add_item(entry.name)
		picker.set_item_metadata(picker.item_count - 1, entry.id)
		if entry.id == deck_id:
			picker.select(picker.item_count - 1)
	deck_id = str(picker.get_selected_metadata()) if picker.item_count else ""
	picker.item_selected.connect(func(_index: int) -> void: deck_id = str(picker.get_selected_metadata()))
	picker.disabled = queued
	if not arena:
		_label(content, "套牌")
	content.add_child(picker)
	picker.visible = not arena
	var has_deck := arena or picker.item_count > 0
	if not host:
		var ready := _button(content, "准备", func() -> void: _send({"command": "team-ready", "deckId": deck_id}))
		ready.name = "TeamPartyReady"
		ready.disabled = not has_deck or queued
	if host and selected_mode == "casual":
		if current.members.size() == 1:
			var bot := CheckBox.new()
			bot.text = "使用 AI 队友"
			bot.button_pressed = ai_partner
			bot.disabled = queued
			bot.toggled.connect(func(value: bool) -> void: ai_partner = value)
			content.add_child(bot)
		var ai := CheckBox.new()
		ai.text = "允许排到人机对手"
		ai.button_pressed = allow_ai
		ai.disabled = queued
		ai.toggled.connect(func(value: bool) -> void: allow_ai = value)
		content.add_child(ai)
	var actions := HFlowContainer.new()
	content.add_child(actions)
	if host:
		var start := _button(actions, "开始训练" if selected_mode == "ai" else "开始排队", func() -> void:
			_send({"command": "team-start", "deckId": deck_id,
				"aiPartner": selected_mode == "casual" and current.members.size() == 1 and ai_partner, "allowComputer": allow_ai}))
		start.name = "TeamPartyStart"
		start.disabled = not has_deck or queued or not current.members.all(
			func(member: Dictionary) -> bool: return member.username == current.host or member.ready)
	_button(actions, "离开房间", _send.bind({"command": "team-leave"})).disabled = queued
	if queued:
		var dock: PanelContainer = game._panel(content, Color("#192d46"), game.EDGE, 10)
		var row := HBoxContainer.new()
		dock.add_child(row)
		team_joined_at = float(current.joinedAt)
		team_queue_status = _label(row, "", 16)
		team_queue_status.size_flags_horizontal = SIZE_EXPAND_FILL
		_update_team_wait()
		if host:
			_button(row, "结束排队", _send.bind({"command": "team-cancel-queue"})).name = "TeamPartyCancelQueue"


func _update_team_wait() -> void:
	if is_instance_valid(team_queue_status):
		var elapsed := maxi(0, floori((Time.get_unix_time_from_system() * 1000.0 + team_clock_offset - team_joined_at) / 1000.0))
		team_queue_status.text = "%s · %02d:%02d" % [game._message_text("正在匹配"), elapsed / 60, elapsed % 60]


func _request_team_invites() -> void:
	if game.waiting or is_instance_valid(invite_dialog):
		return
	opening_team_invites = true
	_send({"command": "friends"})


func _show_team_invites() -> void:
	if party.get("party", {}).is_empty():
		return
	invite_dialog = AcceptDialog.new()
	invite_dialog.title = game._message_text("邀请好友")
	invite_dialog.ok_button_text = game._message_text("关闭")
	invite_dialog.canceled.connect(invite_dialog.queue_free)
	invite_dialog.confirmed.connect(invite_dialog.queue_free)
	add_child(invite_dialog)
	var frame := VBoxContainer.new()
	invite_dialog.add_child(frame)
	var column := VBoxContainer.new()
	game._scroll(frame, column).custom_minimum_size = Vector2(310, 260)
	var eligible := friends.filter(func(friend: Dictionary) -> bool: return friend.relation == "friend")
	if eligible.is_empty():
		_label(column, "暂无可邀请的好友。")
	for friend: Dictionary in eligible:
		var button := _button(column, "%s  ·  %s" % [friend.name, "在线" if friend.get("online", false) else "离线"], func() -> void:
			_send({"command": "team-invite", "friend": friend.username})
			invite_dialog.queue_free())
		button.disabled = not friend.get("online", false)
	invite_dialog.popup_centered()
