extends VBoxContainer

var game: Control
var online: CheckBox
var account: LineEdit
var command: LineEdit
var password: LineEdit
var reason_zh: LineEdit
var reason_en: LineEdit
var cutoff: LineEdit
var duration: SpinBox
var output: RichTextLabel
var users: ItemList
var current_page := 1
var total_pages := 1
var last_action := ""
var retirement: Dictionary


func setup(controller: Control) -> void:
	game = controller
	var content := VBoxContainer.new()
	game._scroll(self, content)
	var console: VBoxContainer = game._settings_section(content, "账户命令")
	var row := HFlowContainer.new()
	console.add_child(row)
	online = CheckBox.new()
	online.text = "联机玩家"
	row.add_child(online)
	account = _field(row, "联机注册账号", 24)
	account.editable = false
	online.toggled.connect(func(enabled: bool) -> void: account.editable = enabled)
	command = _field(row, "grant gold 1000", 512)
	command.custom_minimum_size.x = 225
	command.text_submitted.connect(_run)
	_button(row, "执行命令", func() -> void: _run(command.text))
	_button(row, "查看账户", _run.bind("show"))
	_button(row, "查看用法", _run.bind("help"))
	output = RichTextLabel.new()
	output.name = "AccountConsoleOutput"
	output.selection_enabled = false
	output.custom_minimum_size.y = 105
	console.add_child(output)
	var controls: VBoxContainer = game._settings_section(content, "联机玩家管理")
	row = HFlowContainer.new()
	controls.add_child(row)
	_button(row, "当前在线与封禁列表", _manage.bind("list", {}))
	_button(row, "搜索注册账号", _registered.bind(1))
	_button(row, "上一页", func() -> void: _registered(maxi(1, current_page - 1)))
	_button(row, "下一页", func() -> void: _registered(mini(total_pages, current_page + 1)))
	users = ItemList.new()
	users.custom_minimum_size.y = 128
	controls.add_child(users)
	users.item_selected.connect(func(index: int) -> void:
		account.text = str(users.get_item_metadata(index))
		online.button_pressed = true)
	row = HFlowContainer.new()
	controls.add_child(row)
	reason_zh = _field(row, "中文理由或通告", 500)
	reason_en = _field(row, "英文理由或通告", 500)
	duration = SpinBox.new()
	duration.max_value = 8760
	duration.value = 24
	duration.suffix = " 小时（0 为永久）"
	row.add_child(duration)
	_button(row, "踢下线", _moderate.bind("kick"))
	_button(row, "封禁", _moderate.bind("ban"))
	_button(row, "解封", _moderate.bind("unban"))
	_button(row, "发送通告", _moderate.bind("announce"))
	row = HFlowContainer.new()
	controls.add_child(row)
	_button(row, "设为管理员", _confirm_admin.bind(true))
	_button(row, "取消管理员", _confirm_admin.bind(false))
	_button(row, "核对注销此账号", _plan_retirement.bind(false))
	cutoff = _field(row, "最后登录早于（北京时间 YYYY-MM-DD）", 10)
	cutoff.custom_minimum_size.x = 247
	_button(row, "核对批量注销", _plan_retirement.bind(true))
	var access: VBoxContainer = game._settings_section(content, "密码")
	row = HFlowContainer.new()
	access.add_child(row)
	password = _field(row, "新密码", 256)
	password.secret = true
	_button(row, "重设玩家登录密码", _password_action.bind(false))
	_button(row, "查看对局控制台状态", _send.bind("battle-console-status", {}))
	_button(row, "设置对局控制台密码", _password_action.bind(true))


func _field(parent: Container, placeholder: String, limit: int) -> LineEdit:
	var field := LineEdit.new()
	field.placeholder_text = game._message_text(placeholder)
	field.max_length = limit
	field.custom_minimum_size.x = 155
	parent.add_child(field)
	return field


func _button(parent: Container, title: String, run: Callable) -> void:
	var button: Button = game._button(title)
	button.pressed.connect(run)
	parent.add_child(button)


func _run(text: String) -> void:
	var line := text.strip_edges()
	if line.is_empty() or game.waiting:
		return
	var target := "online" if online.button_pressed else "local"
	_send("command", {"target": target, "username": account.text.strip_edges(), "line": line})


func _send(action: String, payload: Dictionary) -> void:
	if game.waiting:
		return
	last_action = action
	output.text = "正在读取或执行命令…"
	game._send("/development/account-console", HTTPClient.METHOD_POST,
		{"target": "online", "command": action, "username": account.text.strip_edges()}.merged(payload, true))


func _manage(action: String, values: Dictionary) -> void:
	if game.waiting:
		return
	_send("player-management", values.merged({"action": action}, true))
	last_action = action


func _registered(page: int) -> void:
	_manage("registered-accounts", {"query": account.text.strip_edges(), "page": page})


func _confirm_admin(enabled: bool) -> void:
	_confirm(("设为管理员 " if enabled else "取消管理员 ") + account.text,
		_manage.bind("set-administrator", {"administrator": enabled}))


func _moderate(action: String) -> void:
	var reasons := {"zh": reason_zh.text.strip_edges(), "en": reason_en.text.strip_edges()}
	if action != "unban" and reasons.zh.is_empty() and reasons.en.is_empty():
		output.text = "请填写至少一种语言的理由或通告。"
		return
	var values := {"reason": reasons}
	if action == "ban":
		values.seconds = int(duration.value) * 3600 if duration.value > 0 else null
	var titles := {"kick": "踢下线", "ban": "封禁", "unban": "解封", "announce": "发送联机通告"}
	_confirm(titles[action] + ("" if action == "announce" else " · " + account.text), _manage.bind(action, values))


func _password_action(console: bool) -> void:
	if password.text.is_empty() or game.waiting:
		return
	var candidate := password.text
	password.clear()
	_confirm("设置对局控制台密码？" if console else "重设 %s 的登录密码并使原会话失效？" % account.text,
		_send.bind("battle-console-password" if console else "reset-player-password", {"password": candidate}))


func _plan_retirement(batch: bool) -> void:
	var date := cutoff.text.strip_edges()
	if batch and date.is_empty():
		output.text = "请选择最后登录日期。"
		return
	if not batch and account.text.strip_edges().is_empty():
		output.text = "请输入要注销的账号。"
		return
	_manage("retirement-preview", {"username": "", "beforeDate": date} if batch else {})


func _confirm(title: String, run: Callable) -> void:
	if game.waiting:
		return
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = title
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		dialog.queue_free()
		run.call())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func receive(payload: Dictionary, success: bool) -> void:
	if not success:
		output.text = payload.get("error", "命令执行失败。")
		return
	if payload.has("profile"):
		game.snapshot.profile = payload.profile
	if payload.has("result") and payload.result is String:
		output.text = str(payload.get("username", "")) + "\n" + payload.result
		if last_action == "command":
			command.clear()
	elif payload.has("configured"):
		output.text = "已设置对局控制台密码。" if payload.configured else "尚未设置对局控制台密码。"
	elif last_action in ["registered-accounts", "list"] or payload.has("players"):
		users.clear()
		for person: Dictionary in payload.get("players", []):
			var label := "%s%s" % [person.username, " · 管理员" if person.get("administrator", false) else ""]
			if person.get("name"):
				label += " · " + str(person.name)
			users.set_item_metadata(users.add_item(label), person.username)
		for person: Dictionary in payload.get("bans", []):
			users.set_item_metadata(users.add_item(str(person.username) + " · 封禁中"), person.username)
		current_page = int(payload.get("page", 1))
		total_pages = int(payload.get("pages", 1))
		output.text = "第 %d / %d 页 · %d 个账号" % [current_page, total_pages, int(payload.get("total", users.item_count))]
	elif last_action == "retirement-preview":
		retirement = payload
		var count := int(payload.get("count", 0))
		output.text = "匹配 %d 个账号，排除 %d 个未结算账号。" % [count, int(payload.get("blocked", 0))]
		if count > 0:
			_confirm("核对要注销的账号\n" + "、".join(PackedStringArray(payload.names)),
				_manage.bind("retirement-confirm", {"token": payload.token}))
	elif last_action == "retirement-confirm":
		_confirm("永久注销 %d 个账号及其存档？" % int(retirement.count),
			_manage.bind("retirement-execute", {"token": retirement.token}))
	elif last_action == "retirement-execute":
		output.text = "注销 %d 个，跳过 %d 个，失败 %d 个。" % [int(payload.removed), int(payload.skipped), int(payload.failed)]
	else:
		output.text = "已执行。"
