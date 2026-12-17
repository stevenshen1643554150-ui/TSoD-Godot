extends VBoxContainer

var game: Control
var old_version: OptionButton
var new_version: OptionButton
var build: Button
var open_result: Button
var message: Label
var versions: Array = []
var job: Dictionary = {}
var loaded := false
var poll := Timer.new()


func setup(controller: Control) -> void:
	game = controller
	var frame: VBoxContainer = game._settings_section(self, "原生客户端增量更新")
	var options := HFlowContainer.new()
	frame.add_child(options)
	old_version = _version(options, "玩家已安装的旧版本")
	new_version = _version(options, "更新后的新版本")
	var actions := HFlowContainer.new()
	frame.add_child(actions)
	build = game._button("制作原生客户端增量包")
	build.name = "BuildNativeClientDelta"
	actions.add_child(build)
	build.pressed.connect(_build)
	var refresh: Button = game._button("刷新已归档版本")
	refresh.pressed.connect(_poll)
	actions.add_child(refresh)
	open_result = game._button("打开原生增量包目录")
	open_result.pressed.connect(_open_result)
	actions.add_child(open_result)
	message = game._label("", 14, game.MUTED)
	message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	frame.add_child(message)
	_sync_controls()
	add_child(poll)
	poll.wait_time = 1.0
	poll.timeout.connect(func() -> void:
		if not loaded or job.get("phase") == "building":
			_poll())
	poll.start()


func _version(parent: Control, heading: String) -> OptionButton:
	var row := HBoxContainer.new()
	parent.add_child(row)
	row.add_child(game._label(heading, 14, game.TEXT))
	var picker := OptionButton.new()
	picker.custom_minimum_size.x = 158
	picker.item_selected.connect(func(_index: int) -> void: _sync_controls())
	row.add_child(picker)
	return picker


func _selected(picker: OptionButton) -> String:
	return str(picker.get_selected_metadata()) if picker.selected >= 0 else ""


func _fill(picker: OptionButton, fallback: int) -> void:
	var previous := _selected(picker)
	picker.clear()
	for version: String in versions:
		picker.add_item(version)
		picker.set_item_metadata(picker.item_count - 1, version)
	var match_index := versions.find(previous)
	if picker.item_count:
		picker.select(match_index if match_index >= 0 else mini(fallback, picker.item_count - 1))


func _poll() -> void:
	if not game.waiting:
		game._send("/development/native-client-delta")


func refresh() -> void:
	loaded = false


func _build() -> void:
	if not game.waiting and not build.disabled:
		game._send("/development/native-client-delta", HTTPClient.METHOD_POST,
			{"operation": "start", "from": _selected(old_version), "to": _selected(new_version)})


func receive(payload: Dictionary, success: bool) -> void:
	loaded = true
	if not success:
		message.text = str(payload.get("error", game._message_text("无法读取原生增量包状态。")))
		return
	versions = payload.get("versions", [])
	job = payload.get("job", {})
	_fill(old_version, 1)
	_fill(new_version, 0)
	_sync_controls()


func _sync_controls() -> void:
	var busy: bool = job.get("phase") == "building"
	var target: Dictionary = job.get("result", {})
	var from_version := _selected(old_version)
	var to_version := _selected(new_version)
	old_version.disabled = busy
	new_version.disabled = busy
	build.disabled = busy or from_version.is_empty() or to_version.is_empty() or from_version >= to_version
	open_result.disabled = target.is_empty()
	match job.get("phase", ""):
		"building":
			message.text = game._message_text("正在比较两个原生版本…")
		"ready":
			message.text = "%s  →  %s  ·  %.2f MiB\n%s" % [job.from, job.to,
				float(target.get("bytes", 0)) / 1048576.0, str(target.get("directory", ""))]
		"error":
			message.text = str(job.get("error", ""))
		_:
			message.text = game._message_text("请将旧版和新版归档。制作完成后，把整个版本差异目录复制到 VPS 的原生客户端下载目录。")


func _open_result() -> void:
	var directory: String = job.get("result", {}).get("directory", "")
	if DirAccess.dir_exists_absolute(directory):
		OS.shell_open(directory)
