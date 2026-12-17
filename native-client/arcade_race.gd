extends Control

const TINTS := {"rock": Color("#bf98ff"), "paper": Color("#77d7ed"), "scissors": Color("#ffb279")}
const NAMES := {"rock": "石", "paper": "布", "scissors": "剪"}

var track: Dictionary
var starts_at := 0.0
var current_index := -1


func setup(race: Dictionary, result: Dictionary, clock_offset := 0.0) -> void:
	starts_at = float(race.startedAt) - clock_offset
	track = result
	custom_minimum_size = Vector2(130, 130)
	set_process(true)


func _process(_delta: float) -> void:
	var elapsed := maxf(0, Time.get_unix_time_from_system() * 1000.0 - starts_at)
	var frame := mini(track.frames.size() - 1, int(elapsed / float(track.frameMs)))
	if current_index != frame:
		current_index = frame
		queue_redraw()
	if frame == track.frames.size() - 1:
		set_process(false)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#15243a"))
	if current_index < 0:
		return
	var font := ThemeDB.fallback_font
	var radius := minf(size.x, size.y) * 0.075
	for gesture: Dictionary in track.frames[current_index]:
		var point := Vector2(gesture.x, gesture.y) * (size - Vector2.ONE * radius * 2.0) + Vector2.ONE * radius
		draw_circle(point, radius, TINTS[gesture.hand])
		draw_string(font, point - Vector2(7, -5), NAMES[gesture.hand], HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("#162030"))
