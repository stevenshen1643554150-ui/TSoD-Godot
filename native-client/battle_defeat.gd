extends RefCounted

const Motion = preload("res://battle_attack_motion.gd")
const Card = preload("res://battle_card_surface.gd")
const Stream = preload("res://battle_stream.gd")
const EDGE := [Vector2(0, 0), Vector2(0.41, 0), Vector2(1, 0), Vector2(1, 0.43),
	Vector2(1, 1), Vector2(0.63, 1), Vector2(0, 1), Vector2(0, 0.49)]
const SCYTHE_CONTACT := Vector2(118, 92) / 320.0
const SCYTHE_PIVOT := Vector2(203, 283) / 320.0
const EASE_OUT := Vector4(0, 0, 0.58, 1)


static func track(time: float, keys: Array, easing := Vector4.ZERO) -> float:
	for index in range(1, keys.size()):
		if time <= float(keys[index].x):
			var amount := clampf(inverse_lerp(keys[index - 1].x, keys[index].x, time), 0.0, 1.0)
			if easing != Vector4.ZERO:
				amount = Motion.css_ease(amount, easing)
			return lerpf(keys[index - 1].y, keys[index].y, amount)
	return keys.back().y


static func portrait_pose(target: Vector2, width: float, viewport: Vector2, time: float, swallow: float) -> Dictionary:
	var offset := Vector2(-1 if target.x < viewport.x / 2 else 1, -1 if target.y < viewport.y / 2 else 1)
	offset *= Vector2(0.54, 0.22) * width
	var center := target - offset
	var t := clampf(inverse_lerp(0.17, swallow, time), 0.0, 1.0)
	var angle := offset.angle() + TAU * (0.18 * t + 1.88 * t * t)
	var distance := offset.length() * pow(1.0 - t, 0.9) * (1.0 + 0.72 * sin(PI * t))
	return {"center": center, "position": center + Vector2.from_angle(angle) * distance,
		"angle": deg_to_rad(305.0) * pow(t, 1.45), "scale": maxf(0.015, pow(1.0 - t, 0.89)),
		"opacity": minf(1.0, (1.0 - t) * 5.0), "brightness": 1.0 - t * 0.72}


static func paint(canvas: Control, cue: Dictionary, origin: Rect2, target: Rect2, art: Texture2D,
		scythe: Texture2D, time: float, quality: int) -> void:
	var style: String = cue.get("defeatStyle", "burst")
	var beam := style in ["card-beam", "skill-beam"]
	var timing: Dictionary = cue.get("defeatMotion", {})
	var at := target.get_center()
	var width := target.size.x
	if (beam and not origin.has_area()) or (quality == 0 and not beam):
		style = "burst"
	match style:
		"slash":
			_dim(canvas, track(time, [Vector2(0, 0), Vector2(0.09, 0.98), Vector2(0.38, 0.98), Vector2(0.50, 0)]), Color("#05060b"))
			var rise: float = timing.get("rise", 0.54)
			var leading := minf(at.x, (canvas.size.y - at.y) / rise)
			var trailing := minf(canvas.size.x - at.x, at.y / rise)
			var first := at + Vector2(-leading, leading * rise)
			var last := at + Vector2(trailing, -trailing * rise)
			var travel := track(time, [Vector2(0, 0), Vector2(0.16, 0), Vector2(0.27, 1)], EASE_OUT)
			var opacity := track(time, [Vector2(0, 0), Vector2(0.16, 0), Vector2(0.27, 1), Vector2(0.40, 0.9), Vector2(0.55, 0)], EASE_OUT)
			_cut(canvas, first, first.lerp(last, travel), clampf(canvas.size.y * 0.02, 7.0, 26.0), opacity, Color("#fff9e8"))
			_split(canvas, art, at, width, time, false, false, rise)
		"scythe":
			_scythe(canvas, art, scythe, at, width, time)
		"black-hole":
			var pose := portrait_pose(at, width, canvas.size, time, timing.swallow)
			var radius := minf(maxf(205.0, width * 5.2), minf(canvas.size.x * 0.76, canvas.size.y * 1.45)) * 0.5
			var extent := track(time, [Vector2(0, 0.02), Vector2(0.12, 0.72), Vector2(0.23, 1.08), Vector2(0.40, 1),
				Vector2(timing.close, 1), Vector2(0.90, 0.26), Vector2(0.96, 0)])
			var flatten := track(time, [Vector2(0, 1), Vector2(timing.close, 1), Vector2(0.90, 0.42), Vector2(0.96, 0)])
			_dim(canvas, track(time, [Vector2(0, 0), Vector2(0.21, 0.8), Vector2(0.82, 0.8), Vector2(1, 0)]), Color("#070719"))
			if radius * extent >= 1.0:
				canvas.draw_set_transform(pose.center, 0.0, Vector2(1.0, maxf(0.01, flatten)))
				canvas.draw_circle(Vector2.ZERO, radius * extent * 0.61, Color("#04030b"), true, -1.0, true)
				for index in range(8):
					var angle := time * TAU * 4.0 / 3.0 + index * 0.68
					var ring := radius * extent * (0.69 + index * 0.04)
					canvas.draw_arc(Vector2.ZERO, ring, angle, angle + PI * 1.21, 48, Color("#a389fc", 0.78 - index * 0.07), 2.8, true)
				canvas.draw_set_transform(Vector2.ZERO)
			_face(canvas, art, pose.position, width * float(pose.scale), pose.angle, pose.opacity, pose.brightness)
		"mordred":
			_mordred(canvas, timing, art, at, width, time)
		"virgo":
			_virgo(canvas, timing, origin, art, at, width, time)
		"skill-beam", "card-beam":
			var extent := track(time, [Vector2(0.12, 0.045), Vector2(0.29, 1)])
			var alpha := track(time, [Vector2(0.12, 0), Vector2(0.29, 1), Vector2(0.49, 1), Vector2(0.58, 0.8), Vector2(0.74, 0)])
			_cut(canvas, origin.get_center(), origin.get_center().lerp(at, extent), clampf(canvas.size.y * 0.015, 5.0, 19.0), alpha, Color("#d1edff"))
			var brightness := track(time, [Vector2(0.22, 1), Vector2(0.34, 2.8), Vector2(0.57, 0.32), Vector2(1, 0.2)])
			_face(canvas, art, at, width, 0.0, 1.0 - smoothstep(0.81, 1.0, time), brightness)
			_impact(canvas, at, width, time)
		_:
			_face(canvas, art, at, width * lerpf(1.0, 0.7, smoothstep(0.31, 0.62, time)), 0.0,
				track(time, [Vector2(0.31, 1), Vector2(0.45, 0.75), Vector2(0.62, 0)]),
				track(time, [Vector2(0.31, 1), Vector2(0.45, 2.4), Vector2(0.62, 1)]))
			_impact(canvas, at, width, time)


static func _dim(canvas: Control, alpha: float, ink: Color) -> void:
	if alpha > 0.0:
		canvas.draw_rect(Rect2(Vector2.ZERO, canvas.size), Color(ink, alpha))


static func _cut(canvas: Control, start: Vector2, end: Vector2, width: float, alpha: float, ink: Color) -> void:
	if alpha <= 0.0 or start.distance_to(end) < 0.5:
		return
	var axis := end - start
	var normal := Vector2(-axis.y, axis.x).normalized() * width
	canvas.draw_line(start, end, Color(ink, alpha * 0.22), width * 1.35, true)
	canvas.draw_colored_polygon(PackedVector2Array([start, start + axis * 0.9 - normal * 0.48,
		end, start + axis * 0.74 + normal * 0.06, start + axis * 0.61 + normal * 0.42,
		start + axis * 0.24 + normal * 0.15]), Color(ink.lightened(0.63), alpha))


static func _face(canvas: Control, art: Texture2D, at: Vector2, width: float, angle: float, alpha: float,
		brightness: float, clip := PackedVector2Array()) -> void:
	if art == null or width < 0.5 or alpha <= 0.0:
		return
	canvas.draw_set_transform(at, angle)
	if clip.is_empty():
		Card.paint_art(canvas, Rect2(Vector2.ONE * -width * 0.5, Vector2.ONE * width), art, 2.0, alpha, "avatar", brightness)
	else:
		var window := Card.art_window(art, Vector2.ONE * width, "avatar")
		var points := PackedVector2Array()
		var uv := PackedVector2Array()
		for vertex in clip:
			points.append((vertex - Vector2.ONE * 0.5) * width)
			uv.append(((vertex * width - window.position) / window.size).clamp(Vector2.ZERO, Vector2.ONE))
		canvas.draw_polygon(points, PackedColorArray([Color(brightness, brightness, brightness, alpha)]), uv, art)
	canvas.draw_set_transform(Vector2.ZERO)


static func _split(canvas: Control, art: Texture2D, at: Vector2, width: float, time: float, scythe: bool, steep: bool, rise: float) -> void:
	var low := (1.0 - rise) / 2.0
	var high := (1.0 + rise) / 2.0
	var top := PackedVector2Array([Vector2.ZERO, Vector2.RIGHT, Vector2(1, low), Vector2(0, high)])
	var bottom := PackedVector2Array([Vector2(0, high), Vector2(1, low), Vector2.ONE, Vector2.DOWN])
	if steep:
		top = PackedVector2Array([Vector2.ZERO, Vector2(low, 0), Vector2(high, 1), Vector2.DOWN])
		bottom = PackedVector2Array([Vector2(low, 0), Vector2.RIGHT, Vector2.ONE, Vector2(high, 1)])
	var split_at := 0.54 if scythe else 0.57
	var fraction := Motion.css_ease(clampf(inverse_lerp(split_at, 1.0, time), 0.0, 1.0),
		EASE_OUT if scythe else Vector4(0.42, 0, 1, 1))
	var first := Vector2(-32, -17)
	var second := Vector2(33, 55)
	if scythe:
		first = (Vector2(-0.56, 0.20) if steep else Vector2(-0.24, -0.45)) * width
		second = (Vector2(0.56, -0.34) if steep else Vector2(0.38, 0.66)) * width
	var brightness := track(time, [Vector2(split_at, 1), Vector2(0.56 if scythe else 0.63, 1.9 if scythe else 1.75),
		Vector2(1, 0.38 if scythe else 1)])
	_face(canvas, art, at + first * fraction, width, deg_to_rad(-18 if scythe else -16) * fraction, 1.0 - fraction, brightness, top)
	_face(canvas, art, at + second * fraction, width, deg_to_rad(21 if scythe else 19) * fraction, 1.0 - fraction, brightness, bottom)


static func _scythe(canvas: Control, art: Texture2D, blade: Texture2D, at: Vector2, width: float, time: float) -> void:
	var right := at.x > canvas.size.x / 2.0
	var down := at.y > canvas.size.y / 2.0
	var orientation := (PI if right else -PI / 2.0) if down else (PI / 2.0 if right else 0.0)
	var rise := 85.0 / 191.0
	_dim(canvas, track(time, [Vector2(0, 0), Vector2(0.28, 0.84), Vector2(0.51, 0.84), Vector2(0.54, 0.46),
		Vector2(0.63, 0.7), Vector2(1, 0)]) * 0.81, Color("#070b16"))
	_split(canvas, art, at, width, time, true, right != down, rise)
	var reach := clampf(width * 3.25, 155.0, maxf(155.0, minf(360.0, minf(canvas.size.x, canvas.size.y) * 0.70)))
	var swing := track(time, [Vector2(0, 78), Vector2(0.19, 62), Vector2(0.43, 62), Vector2(0.54, 0), Vector2(0.66, -62), Vector2(0.83, -78)])
	if time > 0.43 and time < 0.54:
		swing = lerpf(62.0, 0.0, Motion.css_ease(inverse_lerp(0.43, 0.54, time), Vector4(0.5, 0.08, 0.77, 0.48)))
	elif time >= 0.54 and time < 0.66:
		swing = -62.0 * Motion.css_ease(inverse_lerp(0.54, 0.66, time), Vector4(0.24, 0.56, 0.46, 1))
	if blade and time < 0.83:
		var pivot := at + ((SCYTHE_PIVOT - SCYTHE_CONTACT) * reach).rotated(orientation)
		canvas.draw_set_transform(pivot, orientation + deg_to_rad(swing))
		var alpha := track(time, [Vector2(0, 0), Vector2(0.19, 0.95), Vector2(0.43, 1), Vector2(0.66, 0.8), Vector2(0.83, 0)])
		canvas.draw_texture_rect(blade, Rect2(-SCYTHE_PIVOT * reach, Vector2.ONE * reach), false, Color(1, 1, 1, alpha))
		canvas.draw_set_transform(Vector2.ZERO)
	var flash := track(time, [Vector2(0.53, 0), Vector2(0.54, 1), Vector2(0.82, 0)], EASE_OUT)
	var direction := Vector2.from_angle(-atan(rise) + (PI / 2.0 if right != down else 0.0))
	_cut(canvas, at - direction * width * 0.82, at + direction * width * 0.82, 3.0, flash, Color("#a1d5ff"))


static func _mordred(canvas: Control, timing: Dictionary, art: Texture2D, at: Vector2, width: float, time: float) -> void:
	var shatter: float = timing.shatter
	var action_time := time / float(timing.actionShare)
	var fade := track(action_time, [Vector2(0, 0), Vector2(0.26, 0.96), Vector2(0.78, 0.96), Vector2(1, 0.44)])
	_dim(canvas, fade * (1.0 - smoothstep(shatter, 1.0, time)), Color("#150711"))
	var local := clampf(inverse_lerp(shatter, 1.0, time), 0.0, 1.0)
	_face(canvas, art, at, width, 0.0, 1.0 - clampf(local * 14.0, 0.0, 1.0), 1.0)
	for index in range(timing.cuts.size()):
		var t := (time - float(timing.cuts[index]) + float(timing.lead)) / float(timing.cutSpan)
		if t > 0.0 and t < 1.0:
			var direction := Vector2.from_angle(deg_to_rad(float(timing.angles[index])))
			var reach := canvas.size.length()
			var stretch := track(t, [Vector2(0, 0.02), Vector2(0.23, 1), Vector2(1, 1)], EASE_OUT)
			_cut(canvas, at - direction * reach * stretch, at + direction * reach * stretch, 8.0,
				track(t, [Vector2(0, 0), Vector2(0.23, 1), Vector2(1, 0)], EASE_OUT), Color("#ff5867"))
	if local <= 0.0:
		return
	for index in range(EDGE.size()):
		var next: Vector2 = EDGE[(index + 1) % EDGE.size()]
		var shift: Vector2 = ((EDGE[index] + next) / 2.0 - Vector2(0.53, 0.47)) / 0.23 * width + Vector2(0, 20)
		_face(canvas, art, at + shift * local, width, deg_to_rad(float(45 + index * 17)) * (1.0 if index % 2 == 0 else -1.0) * local,
			track(local, [Vector2(0, 0), Vector2(0.07, 1), Vector2(0.54, 0.95), Vector2(1, 0)]),
			track(local, [Vector2(0.07, 1.9), Vector2(0.54, 1)]), PackedVector2Array([Vector2(0.53, 0.47), EDGE[index], next]))


static func _virgo(canvas: Control, timing: Dictionary, origin: Rect2, art: Texture2D, at: Vector2, width: float, time: float) -> void:
	var source := origin.get_center() if origin.has_area() else Vector2(at.x, -50.0)
	var duration: float = timing.impact
	var charge := clampf(time / duration, 0.0, 1.0)
	var fade := 1.0 - clampf(inverse_lerp(timing.hold, timing.end, time), 0.0, 1.0)
	var glow := track(charge, [Vector2(0.38, 0), Vector2(0.77, 0.8), Vector2(1, 1)]) * fade
	_dim(canvas, track(charge, [Vector2(0, 0), Vector2(0.8, 0.25), Vector2(1, 0.85)]) * fade, Color("#122345"))
	var char_at := clampf(inverse_lerp(duration, 1.0, time), 0.0, 1.0)
	_face(canvas, art, at, width, 0.0, 1.0 - smoothstep(0.82, 1.0, time),
		1.0 if time < duration else track(char_at, [Vector2(0, 2.45), Vector2(0.19, 1.35), Vector2(0.57, 0.52), Vector2(1, 0.25)]))
	var length := track(charge, [Vector2(0.38, 0.02), Vector2(0.77, 0.79), Vector2(1, 1)])
	var target := at + source.direction_to(at) * width * 0.46
	Stream.paint_column(canvas, source, source.lerp(target, length), "laser-column-blue", time, glow)
	_impact(canvas, at, width, clampf(inverse_lerp(duration, 1.0, time), 0.0, 1.0))


static func _impact(canvas: Control, at: Vector2, width: float, time: float) -> void:
	for index in range(3):
		var progress := time - index * 0.04
		var alpha := track(progress, [Vector2(0.26, 0), Vector2(0.41, 1), Vector2(0.60, 0.52), Vector2(0.83, 0)], EASE_OUT)
		if alpha > 0.0:
			var radius := width * 1.4 * track(progress, [Vector2(0.26, 0.15), Vector2(0.41, 0.75), Vector2(0.83, 1.4)])
			Stream._glow(canvas, at + Vector2((index - 1) * width * 0.2, 0), radius, Color("#ff683e"), alpha)
