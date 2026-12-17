extends Control

var artwork: Dictionary
var ids := PackedStringArray()
var frenzy_ready := false
var aiming := false
var motion := true
var motion_rate := 1.0
var frame_interval := 1.0 / 60.0
var elapsed := 0.0
var redraw_elapsed := 0.0


func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)
	visibility_changed.connect(_refresh_processing)
	set_process(false)


func configure(keywords: PackedStringArray, texture_for: Callable, frenzy: bool, targeted: bool, animate: bool) -> void:
	ids = keywords
	frenzy_ready = frenzy
	aiming = targeted
	artwork.clear()
	for id in ["block", "stun", "silence", "chain", "tough", "taunt", "cunning", "frenzy"]:
		if id in ids:
			artwork[id] = texture_for.call("keyword-aura-" + id)
	set_animation_enabled(animate)


func set_animation_enabled(animate: bool) -> void:
	motion = animate
	_refresh_processing()
	queue_redraw()


func _refresh_processing() -> void:
	var moving := ["stun", "silence", "tough", "taunt", "cunning", "evade", "damageImmune"]
	set_process(is_visible_in_tree() and motion and (frenzy_ready and "frenzy" in ids
		or moving.any(func(key: String) -> bool: return key in ids)))


func _process(delta: float) -> void:
	elapsed += delta * motion_rate
	redraw_elapsed += delta
	if redraw_elapsed >= frame_interval:
		redraw_elapsed = fposmod(redraw_elapsed, frame_interval)
		queue_redraw()


func _draw() -> void:
	var clock := elapsed if motion else 0.0
	var frame := Rect2(Vector2.ZERO, size).grow(-3.0)
	if not frame.has_area():
		return
	var x := frame.position.x
	var y := frame.position.y
	var w := frame.size.x
	var h := frame.size.y
	if "block" in ids:
		_item("block", frame, 0.66)
	if "cardImmune" in ids and aiming:
		var points := PackedVector2Array()
		for index in range(49):
			points.append(frame.get_center() + Vector2.from_angle(index * TAU / 48.0) * frame.size * 0.49)
		draw_colored_polygon(points, Color("#b295ff25"))
		draw_polyline(points, Color("#e2ccffe0"), 1.5, true)
	if "frenzy" in ids and frenzy_ready:
		var flame_height := h * (0.78 + 0.07 * sin(clock * TAU / 2.5))
		_item("frenzy", Rect2(x, frame.end.y - flame_height, w, flame_height), 0.68)
	if "damageImmune" in ids or "evade" in ids:
		var ink := Color("#d5faff") if "damageImmune" in ids else Color("#b8dded")
		for index in range(4):
			draw_rect(frame.grow(-index * 1.4), Color(ink, (0.33 - index * 0.065) * (0.8 + 0.2 * sin(clock * 2.3))),
				false, 1.0, true)
	if "tough" in ids:
		_item("tough", Rect2(x, y + h * 0.35, w, h * 0.57), 0.79 + 0.21 * sin(clock * TAU / 4.2))
	if "chain" in ids:
		var line_height := clampf(h * 0.13, 8.0, 27.0)
		_item("chain", Rect2(x, y + h * 0.56 - line_height / 2.0, w, line_height), 0.94)
	if "silence" in ids:
		var line_height := clampf(h * 0.15, 10.0, 26.0)
		var line := Rect2(x, y + h * 0.60 - line_height * 0.5, w, line_height)
		draw_rect(line, Color("#26123bd9"))
		draw_line(line.position, Vector2(line.end.x, line.position.y), Color("#eab2ffb8"), 1.0)
		draw_line(Vector2(line.position.x, line.end.y), line.end, Color("#eab2ffb8"), 1.0)
		var texture: Texture2D = artwork.get("silence")
		if texture:
			var cursor := fposmod(clock / 3.8, 1.0) * texture.get_width()
			var fraction := cursor / texture.get_width()
			var left := Rect2(line.position + Vector2(0, 2), Vector2(w * (1.0 - fraction), line_height - 4))
			var right := Rect2(Vector2(left.end.x, left.position.y), Vector2(w - left.size.x, left.size.y))
			draw_texture_rect_region(texture, left, Rect2(cursor, 0, texture.get_width() - cursor, texture.get_height()))
			if right.has_area():
				draw_texture_rect_region(texture, right, Rect2(0, 0, cursor, texture.get_height()))
	if "stun" in ids:
		var radius := w * 0.30
		var ring := PackedVector2Array()
		var angle := clock * TAU / 1.7
		var center := Vector2(frame.get_center().x, y + h * 0.14)
		for index in range(45):
			var axis := Vector2.from_angle(index * TAU / 44.0 + angle)
			ring.append(center + axis * Vector2(radius, radius * 0.36))
		draw_polyline(ring, Color("#ffe796b5"), 1.4, true)
		for index in range(3):
			var axis := Vector2.from_angle(angle + index * TAU / 3.0)
			draw_circle(center + axis * Vector2(radius, radius * 0.36), 2.3, Color("#ffffcb"), true, -1.0, true)
	if "taunt" in ids:
		var pixels := clampf(w * 0.28, 12.0, 30.0)
		var offset := 0.5 * pixels + sin(clock * TAU / 1.6) * (pixels * 0.07)
		var angles := [0.0, PI / 2.0, PI, -PI / 2.0]
		var corners := [Vector2(x + offset, y + offset), Vector2(frame.end.x - offset, y + offset),
			Vector2(frame.end.x - offset, frame.end.y - offset), Vector2(x + offset, frame.end.y - offset)]
		for index in range(4):
			draw_set_transform(corners[index], angles[index])
			_item("taunt", Rect2(-Vector2.ONE * pixels * 0.5, Vector2.ONE * pixels), 0.92)
		draw_set_transform(Vector2.ZERO)
	if "cunning" in ids:
		var pixels := clampf(w * 0.23, 12.0, 24.0)
		for index in range(4):
			var phase := fposmod(clock / 11.0 + index * 0.247, 1.0)
			var at := frame.position + Vector2(w * (0.18 + index * 0.2), h * (0.82 - phase * 0.70))
			_item("cunning", Rect2(at - Vector2.ONE * pixels * 0.5, Vector2.ONE * pixels), sin(phase * PI) * 0.74)


func _item(id: String, bounds: Rect2, opacity: float) -> void:
	var texture: Texture2D = artwork.get(id)
	if texture:
		draw_texture_rect(texture, bounds, false, Color(Color.WHITE, opacity))
