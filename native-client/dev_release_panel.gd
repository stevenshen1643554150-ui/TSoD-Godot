extends VBoxContainer

var game: Control
var state: Dictionary = {}
var baseline: Dictionary = {}
var baseline_checked := false
var exported_version := ""
var pending_command := ""
var state_label: Label
var baseline_label: Label
var message: Label
var controls: Dictionary = {}
var settings: VBoxContainer
var settings_fields: Dictionary = {}
var settings_loaded := false
var r2: VBoxContainer
var r2_fields: Dictionary = {}
var r2_enabled: CheckBox
var r2_ready := false
var delivery_status: Label
var installer_status: Label
var content_settings: Control
var prune_archives: CheckBox
var archive_items: VBoxContainer
var archive_entries: Array = []
var network_address: LineEdit
var network_url: String
var network_message: Label
var capacity_load: Label
var bot_report: Label
var bot_tables: SpinBox
var monitor_next := "server-load"


func setup(controller: Control) -> void:
	game = controller
	var publish: VBoxContainer = game._settings_section(self, "发布联机版")
	state_label = _label(publish, "正在读取当前联机版本…")
	var actions := HFlowContainer.new()
	publish.add_child(actions)
	_button(actions, "更新联机服", "publish", _publish)
	_button(actions, "强制更新", "force-release", _force_release)
	var client: VBoxContainer = game._settings_section(self, "Steam 客户端发行")
	_label(client, "默认连接官服。私服可在 Steam 启动选项或 Windows 快捷方式中添加 --server=https://game.example.com/。")
	actions = HFlowContainer.new()
	client.add_child(actions)
	_button(actions, "制作 Steam 客户端", "build-player-installer", func() -> void:
		_confirm("制作 Steam 客户端", "使用当前联机版本制作 Steam 发布包和同版 Windows 安装包。",
			_send.bind("build-player-installer", {})))
	installer_status = _label(client, "")
	var updates: VBoxContainer = game._settings_section(self, "VPS 联机服更新包")
	baseline_label = _label(updates, "")
	actions = HFlowContainer.new()
	updates.add_child(actions)
	_button(actions, "导入 VPS 基准清单", "import", _import_baseline)
	_button(actions, "导出当前版本基准", "export-server-update-baseline", _send.bind("export-server-update-baseline", {}))
	_button(actions, "打开基准清单目录", "open-server-update-baseline-folder", _open_baseline)
	_button(actions, "制作增量更新包", "delta", _build_delta)
	_button(actions, "制作完整更新包", "full", _build_full)
	_button(actions, "安装更新包到本地测试端", "install", _choose_update)
	_button(actions, "打开更新包目录", "open-server-update-folder", _open_update)
	_button(actions, "标记增量包已安装", "mark-server-update-installed", _mark_installed)
	var private_server: VBoxContainer = game._settings_section(self, "私服开服包")
	actions = HFlowContainer.new()
	private_server.add_child(actions)
	_button(actions, "制作私服开服包", "build-private-server-package", _build_private)
	_button(actions, "打开开服包目录", "open-private-server-package-folder", _open_private)
	_button(self, "联机服设置", "settings", _toggle_settings)
	_build_settings()
	content_settings = preload("res://dev_release_content.gd").new()
	settings.add_child(content_settings)
	content_settings.setup(game, _send)
	_button(self, "R2 下载分发", "delivery", _toggle_delivery)
	_build_delivery()
	message = _label(self, "")
	var poll := Timer.new()
	poll.wait_time = 1.5
	poll.timeout.connect(_refresh)
	add_child(poll)
	poll.start()
	_update_controls()


func _label(parent: Control, title: String) -> Label:
	var label: Label = game._label(title, 14, game.TEXT)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _button(parent: Control, title: String, key: String, action: Callable) -> void:
	var button: Button = game._button(title)
	button.name = key
	button.pressed.connect(action)
	parent.add_child(button)
	controls[key] = button


func _send(command: String, fields: Dictionary) -> void:
	if game.waiting:
		return
	pending_command = command
	game._send("/development/online-release", HTTPClient.METHOD_POST, fields.merged({"command": command}, true))
	_update_controls()


func _refresh() -> void:
	if baseline_checked and settings.visible and pending_command.is_empty() and not game.waiting:
		var command := monitor_next
		monitor_next = "server-load" if command == "status" else ("server-bot-benchmark" if command == "server-load" else "status")
		_send(command, {})
		return
	_send("status" if baseline_checked else "server-update-vps-baseline", {})


func receive(payload: Dictionary, success: bool) -> void:
	var command := pending_command
	pending_command = ""
	if not success:
		message.text = str(payload.get("error", game._message_text("无法读取发布状态。")))
		if command == "server-update-vps-baseline":
			baseline_checked = true
		_update_controls()
		return
	match command:
		"status":
			state = payload
			if not settings_loaded and payload.get("nativeSettings") is Dictionary:
				_load_settings(payload.nativeSettings)
		"server-update-vps-baseline", "save-server-update-vps-baseline", "mark-server-update-installed":
			baseline_checked = true
			baseline = payload.baseline if payload.get("baseline") is Dictionary else {}
			exported_version = str(payload.get("exportedVersion", exported_version))
		"export-server-update-baseline":
			exported_version = str(payload.get("version", ""))
		"install":
			message.text = game._message_text("本地已安装") + "  " + str(payload.get("version", "")) + "  ·  " + game._message_text("请重新启动原生测试端以加载更新。")
			_refresh()
		"publish", "build-server-update", "build-private-server-package", "force-release":
			message.text = game._message_text("已提交")
			_refresh()
		"save-server-port", "save-server-idle", "save-server-bot-search", "server-limits", "save-native-release-settings":
			message.text = game._message_text("设置已保存")
		"shared-restriction-policy", "save-shared-restriction-policy":
			content_settings.load_restrictions(payload, command == "save-shared-restriction-policy")
		"r2-settings", "save-r2-settings":
			_load_delivery(payload)
			if command == "save-r2-settings":
				message.text = game._message_text("设置已保存")
		"build-player-installer":
			state["installer"] = payload
			message.text = game._message_text("已提交")
		"sync-r2-media", "inspect-player-installer", "publish-player-installer", "delete-player-installer", "server-benchmark-start", "server-benchmark-cancel":
			message.text = game._message_text("已提交")
		"server-load":
			_show_capacity(payload)
		"server-network-probe-start":
			_show_network(payload)
		"server-bot-benchmark", "server-bot-benchmark-start-all", "server-bot-benchmark-cancel", "server-bot-benchmark-report":
			_show_bot_report(payload)
	_update_controls()


func _update_controls() -> void:
	var active_version := str(state.get("version", ""))
	var pending := str(state.get("pendingVersion", ""))
	var phase := str(state.get("phase", ""))
	var update: Dictionary = state.get("update", {})
	var update_file: Dictionary = state.get("updatePackage", {})
	var private_build: Dictionary = state.get("privateBuild", {})
	var private_file: Dictionary = state.get("privatePackage", {})
	var busy: bool = (phase == "building" or update.get("phase", "") in ["building", "installing"]
		or private_build.get("phase", "") == "building" or state.get("installer", {}).get("phase", "") == "building"
		or state.get("distribution", {}).get("phase", "") == "running" or state.get("r2Sync", {}).get("phase", "") == "uploading"
		or state.get("forcingRelease", false))
	state_label.text = game._message_text("当前联机版本") + "  " + (active_version if not active_version.is_empty() else "—")
	if not pending.is_empty():
		state_label.text += "  →  " + pending
	var available := str(baseline.get("version", "—"))
	baseline_label.text = game._message_text("VPS 基准") + "  " + available
	if not update_file.is_empty():
		baseline_label.text += "  ·  %s  (%.1f MB)" % [str(update_file.get("version", "")), float(update_file.get("bytes", 0)) / 1048576.0]
	if update.get("phase", "") == "building":
		baseline_label.text += "  ·  " + game._message_text("正在制作更新包…")
	for job: Dictionary in [state, update, private_build]:
		if job.get("error") is String:
			message.text = job.error
	var settling: bool = state.get("releaseProgress", {}).has("restartAt")
	controls.publish.disabled = state.is_empty() or busy or settling
	controls.publish.text = game._message_text("替换待发布版本" if phase == "pending" else "更新联机服")
	controls["force-release"].disabled = phase != "pending" or not state.get("forceReleaseAvailable", false) or busy
	controls["import"].disabled = busy
	controls.delta.disabled = state.is_empty() or baseline.is_empty() or busy or phase == "pending"
	controls.full.disabled = state.is_empty() or busy or phase == "pending"
	controls.install.disabled = state.is_empty() or busy or phase == "pending"
	controls["export-server-update-baseline"].disabled = active_version.is_empty() or busy or phase == "pending"
	controls["open-server-update-baseline-folder"].disabled = exported_version.is_empty()
	controls["open-server-update-folder"].disabled = update_file.is_empty()
	controls["mark-server-update-installed"].disabled = busy or not update_file.get("canMarkInstalled", false)
	controls["build-private-server-package"].disabled = state.is_empty() or busy or phase == "pending"
	controls["open-private-server-package-folder"].disabled = private_file.is_empty()
	controls["save-r2-settings"].disabled = not r2_ready or busy
	controls["sync-r2-media"].disabled = not r2_ready or not r2_enabled.button_pressed or active_version.is_empty() or busy or phase == "pending"
	controls["build-player-installer"].disabled = active_version.is_empty() or busy or phase == "pending"
	var build: Dictionary = state.get("installer", {})
	var artifacts: Dictionary = build.get("result", {})
	match build.get("phase", ""):
		"building": installer_status.text = game._message_text("正在制作 Steam 客户端…")
		"ready":
			installer_status.text = "%s\n%s" % [artifacts.get("SteamDepot", ""), artifacts.get("Installer", "")]
		"error": installer_status.text = str(build.get("error", ""))
		_: installer_status.text = ""
	controls["inspect-player-installer"].disabled = not r2_ready or not r2_enabled.button_pressed or busy
	controls["publish-player-installer"].disabled = controls["inspect-player-installer"].disabled
	_update_delivery_status()


func _build_settings() -> void:
	settings = game._settings_section(self, "联机服设置")
	settings.hide()
	var network := HFlowContainer.new()
	settings.add_child(network)
	_number_field(network, "端口", "port", 1, 65535)
	_button(network, "保存端口", "port-save", func() -> void: _send("save-server-port", {"port": _value("port")}))
	var idle := HFlowContainer.new()
	settings.add_child(idle)
	_number_field(idle, "闲置退登（秒）", "timeoutSeconds", 1, 31536000)
	_number_field(idle, "提前提醒（秒）", "warningSeconds", 0, 31536000)
	_button(idle, "保存闲置设置", "idle-save", func() -> void: _send("save-server-idle",
		{"settings": {"timeoutSeconds": _value("timeoutSeconds"), "warningSeconds": _value("warningSeconds")}}))
	var bot := HFlowContainer.new()
	settings.add_child(bot)
	_number_field(bot, "Bot 试算深度", "botDepth", 0, 24)
	_button(bot, "保存 Bot 深度", "bot-save", func() -> void: _send("save-server-bot-search", {"depth": _value("botDepth")}))
	var limits := HFlowContainer.new()
	settings.add_child(limits)
	_label(settings, "资源限额填 0 表示不限。AI 桌数填 -1 表示不限，填 0 表示关闭。")
	_number_field(limits, "并行对局数", "maxMatches", 0, 10000)
	_number_field(limits, "AI 桌数", "maxAiTables", -1, 24)
	_number_field(limits, "CPU 阈值（%）", "cpuThreshold", 0, 100)
	_number_field(limits, "内存阈值（MiB）", "memoryThresholdMiB", 0, 1048576)
	_button(limits, "保存负荷限额", "limits-save", _save_limits)
	_button(limits, "开始标准压测", "server-benchmark-start", _benchmark)
	_button(limits, "取消标准压测", "server-benchmark-cancel", _send.bind("server-benchmark-cancel", {}))
	capacity_load = _label(settings, "等待联机服务上报负荷。")
	var probe := HFlowContainer.new()
	settings.add_child(probe)
	network_address = LineEdit.new()
	network_address.placeholder_text = "联机公网地址"
	network_address.custom_minimum_size.x = 240
	probe.add_child(network_address)
	_button(probe, "生成公网测试链接", "server-network-probe-start", func() -> void:
		_send("server-network-probe-start", {"address": network_address.text.strip_edges()}))
	_button(probe, "复制测试链接", "copy-probe", func() -> void:
		if not network_url.is_empty(): DisplayServer.clipboard_set(network_url))
	network_message = _label(settings, "")
	var bots := HFlowContainer.new()
	settings.add_child(bots)
	bot_tables = SpinBox.new()
	bot_tables.min_value = 1
	bot_tables.max_value = 24
	bot_tables.value = 4
	bots.add_child(bot_tables)
	_button(bots, "全档 Bot 压测", "server-bot-benchmark-start-all", func() -> void:
		_confirm("开始 Bot 压测", "按所选桌数测试所有试算深度。", _send.bind("server-bot-benchmark-start-all", {"tables": int(bot_tables.value)})))
	_button(bots, "取消 Bot 压测", "server-bot-benchmark-cancel", _send.bind("server-bot-benchmark-cancel", {}))
	_button(bots, "读取所选深度报告", "server-bot-benchmark-report", func() -> void:
		_send("server-bot-benchmark-report", {"depth": _value("botDepth"), "tables": int(bot_tables.value)}))
	bot_report = _label(settings, "")
	var turns := HFlowContainer.new()
	settings.add_child(turns)
	_number_field(turns, "首回合（秒）", "first", 1, 600)
	_number_field(turns, "前期回合（秒）", "early", 1, 600)
	_number_field(turns, "后期回合（秒）", "later", 1, 600)
	_flag_field(turns, "传统模式允许人机", "arenaTrainingOpen")
	_flag_field(turns, "允许模拟测试", "evaluate")
	_flag_field(turns, "允许一键创建推荐套牌", "recommend")
	_button(turns, "保存联机发布配置", "release-settings-save", _save_release_settings)


func _number_field(parent: Control, title: String, key: String, minimum: int, maximum: int) -> void:
	var row := HBoxContainer.new()
	parent.add_child(row)
	row.add_child(_label_for_field(title))
	var field := SpinBox.new()
	field.min_value = minimum
	field.max_value = maximum
	field.custom_minimum_size.x = 94
	row.add_child(field)
	settings_fields[key] = field


func _label_for_field(title: String) -> Label:
	return game._label(title, 14, game.TEXT)


func _flag_field(parent: Control, title: String, key: String) -> void:
	var check := CheckBox.new()
	check.text = game._message_text(title)
	parent.add_child(check)
	settings_fields[key] = check


func _value(key: String) -> int:
	return int(settings_fields[key].value)


func _load_settings(values: Dictionary) -> void:
	settings_loaded = true
	settings_fields.botDepth.max_value = int(values.get("botMaxDepth", 0))
	var numeric := values.merged(values.get("idle", {})).merged(values.get("times", {})).merged(values.get("limits", {}))
	for key: String in settings_fields:
		var field: Control = settings_fields[key]
		if field is SpinBox:
			var value: Variant = numeric.get(key)
			field.value = int(value) if value != null else int(field.min_value)
		elif key == "arenaTrainingOpen":
			field.button_pressed = values.get(key, true)
		else:
			field.button_pressed = values.get("deckTools", {}).get(key, false)
	content_settings.load_settings(values)


func _toggle_settings() -> void:
	settings.visible = not settings.visible and settings_loaded


func _save_limits() -> void:
	var limits := {}
	for key: String in ["maxMatches", "maxAiTables", "cpuThreshold", "memoryThresholdMiB"]:
		var value := _value(key)
		limits[key] = value if value >= (0 if key == "maxAiTables" else 1) else null
	_send("server-limits", {"limits": limits})


func _save_release_settings() -> void:
	_send("save-native-release-settings", {"settings": {
		"times": {"first": _value("first"), "early": _value("early"), "later": _value("later")},
		"deckTools": {"evaluate": settings_fields.evaluate.button_pressed, "recommend": settings_fields.recommend.button_pressed},
		"arenaTrainingOpen": settings_fields.arenaTrainingOpen.button_pressed,
	}})


func _benchmark() -> void:
	_confirm("开始标准压测", "压测会占用本机 CPU，建议在空闲时运行。", _send.bind("server-benchmark-start", {}))


func _show_capacity(payload: Dictionary) -> void:
	var load: Dictionary = payload.get("load", {})
	var details := PackedStringArray()
	if load.is_empty():
		details.append("等待联机服务上报负荷。")
	else:
		details.append("CPU %.1f%% · 游戏内存 %.0f MiB · 可用内存 %.0f MiB · 对局 %d · 广场 AI %d · 匹配等待 %d · 在线 %d" % [
			float(load.get("cpu", 0)), float(load.get("rssBytes", 0)) / 1048576.0, float(load.get("freeBytes", 0)) / 1048576.0,
			int(load.get("active", 0)), int(load.get("aiTables", 0)), int(load.get("queued", 0)), int(load.get("onlinePlayers", 0))])
		for data: Array in [["networkRttP95Ms", "请求往返"], ["settlementP95Ms", "实战结算"], ["aiDecisionP95Ms", "AI 决策"], ["eventLoopP95Ms", "事件循环"]]:
			if load.has(data[0]): details.append("%s P95 · %.1f ms" % [data[1], load[data[0]]])
	var benchmark: Dictionary = payload.get("benchmark", {})
	if benchmark.get("state") == "running":
		details.append("标准压测 · %.0f%%" % (float(benchmark.get("progress", 0)) * 100.0))
	elif benchmark.get("state") == "complete":
		details.append("标准压测完成 · 保守并行对局数 %s" % str(benchmark.get("result", {}).get("conservative", "—")))
	capacity_load.text = "\n".join(details)
	controls["server-network-probe-start"].disabled = not payload.get("networkReady", false)
	_show_network(payload.get("networkProbe", {}))


func _show_network(payload: Dictionary) -> void:
	network_url = str(payload.get("url", payload.get("link", "")))
	controls["copy-probe"].disabled = network_url.is_empty()
	var result: Variant = payload.get("result")
	network_message.text = network_url
	if result is Dictionary:
		network_message.text += "\n" + JSON.stringify(result)


func _show_bot_report(payload: Dictionary) -> void:
	if payload.get("state") == "idle" or payload.is_empty():
		return
	if payload.get("state") == "running":
		bot_report.text = "正在压测 · %s 桌" % str(payload.get("tables", bot_tables.value))
	else:
		var reports: Variant = payload.get("result", payload.get("completed", payload))
		bot_report.text = JSON.stringify(reports, "  ")


func _build_delivery() -> void:
	r2 = game._settings_section(self, "R2 下载分发")
	r2.hide()
	r2_enabled = CheckBox.new()
	r2_enabled.text = game._message_text("启用 R2 分发")
	r2.add_child(r2_enabled)
	for item: Array in [["gameOrigin", "游戏公网地址"], ["additionalGameOrigins", "其他游戏公网地址（逗号分隔）"],
			["downloadOrigin", "公开下载地址"], ["endpoint", "R2 上传地址"], ["bucket", "R2 桶名"],
			["accessKey", "Access Key"], ["secretKey", "Secret Key"]]:
		var row := HBoxContainer.new()
		r2.add_child(row)
		row.add_child(_label_for_field(item[1]))
		var field := LineEdit.new()
		field.size_flags_horizontal = SIZE_EXPAND_FILL
		field.secret = item[0] in ["accessKey", "secretKey"]
		field.max_length = 2048
		row.add_child(field)
		r2_fields[item[0]] = field
	var sync_actions := HFlowContainer.new()
	r2.add_child(sync_actions)
	_button(sync_actions, "保存 R2 设置", "save-r2-settings", _save_delivery)
	_button(sync_actions, "同步已发布素材到 R2", "sync-r2-media", func() -> void:
		_confirm("同步已发布素材到 R2", "将本机当前联机版本的素材同步到已配置的下载地址。", _send.bind("sync-r2-media", {})))
	prune_archives = CheckBox.new()
	prune_archives.text = "发布成功后仅保留最近两个历史安装包"
	r2.add_child(prune_archives)
	var installer_actions := HFlowContainer.new()
	r2.add_child(installer_actions)
	_button(installer_actions, "检查 R2 网页客户端安装包", "inspect-player-installer", _send.bind("inspect-player-installer", {}))
	_button(installer_actions, "发布网页客户端安装包到 R2", "publish-player-installer", func() -> void:
		_confirm("发布网页客户端安装包到 R2", "R2 上公开提供的网页客户端安装包将被更新。", _send.bind(
			"publish-player-installer", {"pruneArchives": prune_archives.button_pressed})))
	delivery_status = _label(r2, "")
	archive_items = VBoxContainer.new()
	r2.add_child(archive_items)


func _toggle_delivery() -> void:
	r2.visible = not r2.visible
	if r2.visible and not r2_ready:
		_send("r2-settings", {})


func _load_delivery(payload: Dictionary) -> void:
	r2_ready = true
	r2_enabled.button_pressed = payload.get("enabled", false)
	for key: String in r2_fields:
		var field := r2_fields[key] as LineEdit
		field.text = ", ".join(payload.get(key, [])) if key == "additionalGameOrigins" else str(payload.get(key, ""))
		if field.secret:
			field.clear()
			field.placeholder_text = game._message_text("留空保留已保存凭据") if payload.get("hasCredentials", false) else ""


func _save_delivery() -> void:
	var values := {"enabled": r2_enabled.button_pressed}
	for key: String in r2_fields:
		var value: String = r2_fields[key].text.strip_edges()
		values[key] = Array(value.split(",", false)).map(func(entry: String) -> String: return entry.strip_edges()).filter(
			func(entry: String) -> bool: return not entry.is_empty()) if key == "additionalGameOrigins" else value
	_send("save-r2-settings", {"settings": values})


func _update_delivery_status() -> void:
	var jobs: PackedStringArray = []
	for key: String in ["r2Sync", "installer", "distribution"]:
		var job: Dictionary = state.get(key, {})
		if job.get("error") is String:
			jobs.append(job.error)
		elif job.get("message") is String:
			jobs.append(job.message)
		elif job.get("result") is Dictionary and job.result.get("Installer") is String:
			jobs.append(job.result.Installer)
		elif job.get("phase") in ["building", "running", "uploading"]:
			jobs.append(game._message_text("正在处理…"))
	delivery_status.text = "\n".join(jobs)
	var history: Array = state.get("distribution", {}).get("archives", [])
	if history == archive_entries:
		return
	archive_entries = history
	game._clear(archive_items)
	for item: Dictionary in history:
		var row := HFlowContainer.new()
		archive_items.add_child(row)
		_label(row, "%s · %.1f MiB" % [str(item.get("version", item.key)), float(item.get("size", 0)) / 1048576.0])
		var remove: Button = game._button("删除历史安装包")
		row.add_child(remove)
		remove.pressed.connect(func() -> void:
			_confirm("删除历史安装包？", str(item.key), _send.bind("delete-player-installer", {"key": item.key})))


func _confirm(title: String, text: String, action: Callable) -> void:
	var prompt := ConfirmationDialog.new()
	prompt.title = game._message_text(title)
	prompt.dialog_text = game._message_text(text)
	add_child(prompt)
	prompt.confirmed.connect(action, CONNECT_ONE_SHOT)
	prompt.confirmed.connect(prompt.queue_free, CONNECT_ONE_SHOT)
	prompt.canceled.connect(prompt.queue_free, CONNECT_ONE_SHOT)
	prompt.popup_centered()


func _publish() -> void:
	var replacing: String = str(state.get("pending", ""))
	_confirm("更新联机服" if replacing.is_empty() else "替换待发布版本",
		"使用当前本地发布配置制作联机版本。", _send.bind("publish", {} if replacing.is_empty() else {"replace": replacing}))


func _force_release() -> void:
	_confirm("强制更新联机服？", "会踢下线所有玩家并中断进行中的对局。未结算下注将原额退还，被中断对局的真人玩家每人补偿 500 金币。",
		_send.bind("force-release", {"id": state.get("pending", "")}))


func _build_delta() -> void:
	_send("build-server-update", {"baseline": baseline})


func _build_full() -> void:
	_confirm("制作完整更新包", "完整更新包包含全部游戏素材。", _send.bind("build-server-update", {}))


func _build_private() -> void:
	_confirm("制作私服开服包", "制作可部署到 Windows 主机的开服包。", _send.bind("build-private-server-package", {}))


func _open_baseline() -> void:
	_send("open-server-update-baseline-folder", {"version": exported_version})


func _open_update() -> void:
	_send("open-server-update-folder", {"id": state.get("updatePackage", {}).get("id", "")})


func _open_private() -> void:
	_send("open-private-server-package-folder", {"id": state.get("privatePackage", {}).get("id", "")})


func _mark_installed() -> void:
	_confirm("标记增量包已安装", "确认 VPS 已安装此增量包后，将它设为下一次制作的基准。", _send.bind(
		"mark-server-update-installed", {"id": state.get("updatePackage", {}).get("id", "")}))


func _choose_update() -> void:
	var dialog := FileDialog.new()
	dialog.title = game._message_text("安装更新包到本地测试端")
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*.tsod-update", "TSOD")
	add_child(dialog)
	dialog.file_selected.connect(func(path: String) -> void:
		dialog.queue_free()
		_confirm("安装更新包到本地测试端", "此操作会写入本地测试文件，并将新版本加入本机联机服的更新队列。", _install.bind(path)))
	dialog.canceled.connect(dialog.queue_free, CONNECT_ONE_SHOT)
	dialog.popup_centered_ratio(0.7)


func _install(path: String) -> void:
	if game.waiting:
		return
	pending_command = "install"
	message.text = game._message_text("正在安装更新包…")
	game._send("/development/online-release/install", HTTPClient.METHOD_POST, {"file": path})


func _import_baseline() -> void:
	var dialog := FileDialog.new()
	dialog.title = game._message_text("导入 VPS 基准清单")
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	dialog.add_filter("*.json", "JSON")
	add_child(dialog)
	dialog.file_selected.connect(func(path: String) -> void:
		var file := FileAccess.open(path, FileAccess.READ)
		var value: Variant = JSON.parse_string(file.get_as_text()) if file and file.get_length() <= 12 * 1024 * 1024 else null
		if value is Dictionary:
			_send("save-server-update-vps-baseline", {"baseline": value})
		else:
			message.text = game._message_text("请选择从 VPS 导出的更新基准清单。")
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free, CONNECT_ONE_SHOT)
	dialog.popup_centered_ratio(0.7)
