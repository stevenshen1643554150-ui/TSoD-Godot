extends Node

var game: Control
var entries: Array[Dictionary]
var order: Array[int]
var excluded: Array
var current := -1
var shuffle := true
var autoplay := true
var volume := 0.1
var fade_in := 0.3
var fade_out := 0.35
var gap := 0.0
var waiting_for_gap := false
var player := AudioStreamPlayer.new()
var delay := Timer.new()
var fade: Tween
var phase_gain := 1.0
signal changed


func setup(controller: Control, settings: ConfigFile) -> void:
	game = controller
	shuffle = settings.get_value("music", "shuffle", true)
	autoplay = settings.get_value("music", "autoplay", true)
	volume = clampf(float(settings.get_value("music", "volume", 0.1)), 0, 1)
	fade_in = clampf(float(settings.get_value("music", "fade_in", 0.3)), 0, 12)
	fade_out = clampf(float(settings.get_value("music", "fade_out", 0.35)), 0, 12)
	gap = clampf(float(settings.get_value("music", "gap", 0.0)), 0, 30)
	excluded = settings.get_value("music", "excluded", [])
	add_child(player)
	add_child(delay)
	delay.one_shot = true
	delay.timeout.connect(_next)
	player.finished.connect(func() -> void:
		if gap > 0:
			waiting_for_gap = true
			delay.start(gap)
		else:
			_next())
	_load_entries()


func _load_entries() -> void:
	entries.clear()
	var manifest: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://generated/music/playlist.json"))
	if manifest is Array:
		for track: Dictionary in manifest:
			entries.append({"name": track.name, "file": "res://generated/music/" + str(track.file), "local": false})
	if DirAccess.dir_exists_absolute("user://music"):
		for file: String in DirAccess.get_files_at("user://music"):
			if file.get_extension().to_lower() in ["mp3", "ogg", "wav"]:
				entries.append({"name": file.get_basename(), "file": "user://music/" + file, "local": true})
	_reset_order()
	changed.emit()


func _reset_order() -> void:
	order.clear()
	for index in range(entries.size()):
		if not entries[index].file in excluded:
			order.append(index)
	if shuffle:
		order.shuffle()
		if order.size() > 1 and order[0] == current:
			order.append(order.pop_front())


func _next() -> void:
	waiting_for_gap = false
	if order.is_empty():
		_reset_order()
	if not order.is_empty():
		var index: int = order.pop_front()
		play(index)


func next() -> void:
	delay.stop()
	if not player.playing or fade_out <= 0.0 or player.stream_paused:
		_next()
		return
	if fade and fade.is_valid():
		fade.kill()
	fade = create_tween()
	fade.tween_method(_apply_gain, phase_gain, 0.0, fade_out)
	fade.tween_callback(_next)


func previous() -> void:
	var start := maxi(0, current)
	for step in range(1, entries.size() + 1):
		var index := posmod(start - step, entries.size())
		if entries[index].file not in excluded:
			play(index)
			return


func play(index: int) -> void:
	if index < 0 or index >= entries.size():
		return
	delay.stop()
	order.erase(index)
	var file: String = entries[index].file
	var stream: AudioStream
	if ResourceLoader.exists(file):
		stream = load(file) as AudioStream
	elif FileAccess.file_exists(file):
		match file.get_extension().to_lower():
			"ogg": stream = AudioStreamOggVorbis.load_from_file(file)
			"wav": stream = AudioStreamWAV.load_from_file(file)
			"mp3": stream = AudioStreamMP3.load_from_file(file)
	if stream == null:
		return
	if fade and fade.is_valid():
		fade.kill()
	current = index
	player.stream = stream
	player.stream_paused = false
	_apply_gain(1.0 if fade_in == 0 else 0.0)
	player.play()
	if fade_in > 0.0:
		fade = create_tween()
		fade.tween_method(_apply_gain, 0.0, 1.0, fade_in)
	changed.emit()


func _apply_gain(gain: float) -> void:
	phase_gain = gain
	player.volume_db = linear_to_db(maxf(0.00001, volume * gain * game.master_volume))


func toggle() -> void:
	if player.playing:
		player.stream_paused = not player.stream_paused
	else:
		_next()
	changed.emit()


func exclude(index: int, value: bool) -> void:
	var file: String = entries[index].file
	if value and file not in excluded:
		excluded.append(file)
	elif not value:
		excluded.erase(file)
	game._remember("music", "excluded", excluded)
	_reset_order()
	if value and current == index:
		player.stop()
		current = -1
		_next()


func import_device_file(path: String) -> bool:
	var file := path.get_file().validate_filename()
	if not FileAccess.file_exists(path) or file.get_extension().to_lower() not in ["mp3", "ogg", "wav"]:
		return false
	if DirAccess.make_dir_recursive_absolute("user://music") != OK:
		return false
	var destination := ProjectSettings.globalize_path("user://music/" + file)
	if FileAccess.file_exists(destination) or DirAccess.copy_absolute(path, destination) != OK:
		return false
	_load_entries()
	return true
