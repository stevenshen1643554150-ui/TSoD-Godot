extends HBoxContainer

signal finished

const ROTATING_PACKS := ["粤朋克", "圆桌骑士", "十二星座", "冰封土豆", "罪名与荣耀", "资本的游戏", "阿瓦隆", "武林大会"]
const REVEAL_SECONDS := 3.0
const ROW_HEIGHT := 38.0

var game: Control
var elapsed: float
var motion: bool
var reels: Array[Dictionary]
var next_tick := 0.1


func setup(controller: Control, packs: Array, remaining: float, animate: bool) -> void:
	game = controller
	motion = animate
	elapsed = REVEAL_SECONDS - maxf(0.0, remaining)
	next_tick = maxf(elapsed, 0.0) + 0.1
	add_theme_constant_override("separation", 6)
	for index in range(packs.size()):
		var stop := REVEAL_SECONDS * (0.62 if index == 1 else 0.96)
		var slow := REVEAL_SECONDS * (0.33 if index == 1 else 0.65)
		var panel := Panel.new()
		panel.clip_contents = true
		panel.custom_minimum_size = Vector2(0, ROW_HEIGHT)
		panel.size_flags_horizontal = SIZE_EXPAND_FILL
		panel.add_theme_stylebox_override("panel", game._style(Color("#132338"), game.EDGE, 7))
		add_child(panel)
		var track := VBoxContainer.new()
		track.add_theme_constant_override("separation", 0)
		panel.add_child(track)
		track.set_anchors_preset(PRESET_TOP_WIDE)
		var rows := ceili(stop / 0.095)
		if index > 0 and motion and elapsed < stop:
			for row in range(rows):
				_add_row(track, ROTATING_PACKS[(row + index * 3) % ROTATING_PACKS.size()])
		else:
			rows = 0
		_add_row(track, packs[index], game.GOLD)
		reels.append({"track": track, "rows": rows, "stop": stop, "slow": slow, "locked": rows == 0})
	_position_reels(false)


func _add_row(track: VBoxContainer, title: String, ink: Color = Color("#dfeaf9")) -> void:
	var label: Label = game._label(title, 14, ink)
	label.custom_minimum_size.y = ROW_HEIGHT
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	track.add_child(label)


func _process(delta: float) -> void:
	elapsed += delta
	_position_reels(true)
	if elapsed >= REVEAL_SECONDS:
		set_process(false)
		finished.emit()


func _position_reels(sound: bool) -> void:
	for reel: Dictionary in reels:
		if reel.locked:
			continue
		var track: VBoxContainer = reel.track
		var slow_row := float(reel.rows) - 3.0
		var distance := slow_row * maxf(elapsed, 0.0) / float(reel.slow)
		if elapsed >= reel.slow:
			var progress := clampf((elapsed - float(reel.slow)) / (float(reel.stop) - float(reel.slow)), 0.0, 1.0)
			distance = lerpf(slow_row, float(reel.rows), 1.0 - pow(1.0 - progress, 2.0))
		track.position.y = -ROW_HEIGHT * distance
		if elapsed >= reel.stop:
			reel.locked = true
			if sound:
				game._play_sound("arena-latch", 0.4)
	if sound and motion and reels.size() > 2 and not reels[2].locked and elapsed >= next_tick:
		var slowdown := clampf((elapsed - float(reels[2].slow)) / (float(reels[2].stop) - float(reels[2].slow)), 0.0, 1.0)
		next_tick = elapsed + 0.115 + slowdown * 0.16
		game._play_sound("ui-field", 0.07)
