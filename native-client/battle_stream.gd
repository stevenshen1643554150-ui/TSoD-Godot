extends RefCounted

const STRAIGHT := {"holy-column": Color("#ffda82"), "laser-column-red": Color("#ff646f"),
	"laser-column-blue": Color("#73ebff"), "laser-column-green": Color("#66f7a0"), "laser-sweep": Color("#81e5ff")}
const JETS := {"fire-sweep": Color("#fc7b38"), "water-sweep": Color("#55bce9"), "dark-column": Color("#af8aff")}
const FIRE_BANDS := [
	[1.12, 9.0, 0.0, [Color("#ffb138db"), Color("#e7521599"), Color("#e5462169")]],
	[0.84, 15.0, 2.0, [Color("#fff0a8"), Color("#ff6016d9"), Color("#ff8b38b5")]],
	[0.50, 21.0, 3.5, [Color("#fffce9"), Color("#ffd261e8"), Color("#ffb737d7")]],
	[0.23, 27.0, 5.0, [Color.WHITE, Color("#fff2a3ce"), Color("#ffe375bd")]],
]


static func smooth(value: float) -> float:
	var t := clampf(value, 0.0, 1.0)
	return t * t * t * (10.0 + t * (-15.0 + t * 6.0))


static func aim(origin: Vector2, start: Vector2, end: Vector2, progress: float) -> Vector2:
	var weight := smooth(progress)
	var heading := lerp_angle(origin.angle_to_point(start), origin.angle_to_point(end), weight)
	var distance := lerpf(origin.distance_to(start), origin.distance_to(end), weight)
	return origin + Vector2.from_angle(heading) * distance


static func jet_sample(origin: Vector2, start: Vector2, end: Vector2, elapsed: float,
		steering: float, radius: float, velocity: float, closing: bool) -> Vector4:
	var emitted := elapsed - radius / velocity
	var first := start == origin
	if (first and emitted < 0.0) or (closing and emitted > 0.0):
		return Vector4(INF, INF, 0, 0)
	var target := end if first or steering <= 0.0 else aim(origin, start, end, emitted / steering)
	var delta := target - origin
	var distance := delta.length()
	if distance <= 0.0 or radius > distance + 0.01:
		return Vector4(INF, INF, 0, 0)
	var direction := delta / distance
	var point := origin + direction * radius
	return Vector4(point.x, point.y, -direction.y, direction.x)


static func endpoint(area: Dictionary, progress: float, elapsed_ms: float, duration_ms: float,
		viewport: Vector2, quality: int) -> Vector2:
	var origin: Vector2 = area.origin
	var start: Vector2 = area.previous_impact
	var end: Vector2 = area.impact
	if area.phase != "travel":
		return end
	if quality == 0 or start == origin:
		return start.lerp(end, smooth(progress)) if quality == 0 or STRAIGHT.has(area.style) else end
	var steering := duration_ms if STRAIGHT.has(area.style) else maxf(1.0,
		duration_ms - maxf(origin.distance_to(start), origin.distance_to(end)) / _speed(area, viewport) - 16.0)
	return aim(origin, start, end, elapsed_ms / maxf(1.0, steering))


static func _speed(area: Dictionary, viewport: Vector2) -> float:
	var linger: bool = area.style in ["water-sweep", "dark-column"]
	return maxf(2.6 if linger else 4.1, viewport.length() / (340.0 if linger else 210.0)) / maxf(0.25, area.speed_factor)


static func paint(canvas: Control, area: Dictionary, elapsed: float, duration: float, quality: int) -> void:
	if area.get("deferToTarget", false) and (area.phase == "start" or not area.has_target):
		return
	var time: float = area.flow_time
	var origin: Vector2 = area.origin
	var end: Vector2 = area.impact
	var start: Vector2 = area.previous_impact
	var stopping: bool = area.phase == "finish"
	var moving: bool = area.phase == "travel"
	var ms := elapsed * 1000.0
	var duration_ms := duration * 1000.0
	var progress := clampf(elapsed / maxf(0.001, duration), 0.0, 1.0)
	var pressure := 1.0 - smooth(progress) if stopping else 1.0
	if pressure <= 0.0:
		return
	var tip := endpoint(area, progress, ms, duration_ms, canvas.size, quality)
	if quality == 0:
		if origin.distance_to(tip) > 1.0:
			canvas.draw_line(origin, tip, Color(STRAIGHT.get(area.style, JETS.get(area.style, Color.WHITE)), pressure),
				9.0 if STRAIGHT.has(area.style) else 14.0, true)
			canvas.draw_line(origin, tip, Color("#fff5db", pressure), 3.0, true)
		return
	if STRAIGHT.has(area.style):
		paint_column(canvas, origin, tip, area.style, time, pressure)
		return
	var velocity := _speed(area, canvas.size)
	var distance := maxf(origin.distance_to(start), origin.distance_to(end))
	var flight := distance / velocity
	var steering := maxf(1.0, duration_ms - flight - 16.0) if moving else 0.0
	var runs: Array[Array] = []
	var run: Array[Vector4] = []
	var sample_count := 30 if quality == 1 and (OS.get_processor_count() <= 4 or DisplayServer.is_touchscreen_available()) else (46 if quality == 1 else 62)
	for index in range(sample_count + 1):
		var fraction := float(index) / sample_count
		var point := jet_sample(origin, start if moving else end, end, ms if moving or stopping else flight,
			steering, fraction * distance, velocity, stopping)
		if is_finite(point.x):
			run.append(point)
		elif not run.is_empty():
			if run.size() > 1:
				runs.append(run)
			run = []
	if run.size() > 1:
		runs.append(run)
	if not runs.is_empty():
		var last: Vector4 = runs.back().back()
		tip = Vector2(last.x, last.y)
	else:
		tip = origin
	_paint_jet(canvas, area.style, origin, tip, runs, distance, time, pressure, sample_count == 30)


static func paint_column(canvas: Control, origin: Vector2, tip: Vector2, style: String, time: float, strength: float) -> void:
	var distance := origin.distance_to(tip)
	if distance < 1.0 or strength <= 0.0:
		return
	var ink: Color = STRAIGHT.get(style, Color("#73ebff"))
	var holy := style == "holy-column"
	var width := 39.0 + sin(time * 10.0) * 1.5 if holy else 12.0
	var offsets := [-2.0, -0.64, 0.0, 0.64, 2.0]
	var mid := Color("#fff4b7ed") if holy else Color("#f5ffff")
	var colors := [Color(ink, 0.0), Color(ink, strength * 0.475), Color(mid, mid.a * strength),
		Color(ink, strength * 0.475), Color(ink, 0.0)]
	canvas.draw_set_transform(origin, origin.angle_to_point(tip))
	for index in range(4):
		var y: float = offsets[index] * width
		var next_y: float = offsets[index + 1] * width
		canvas.draw_polygon(PackedVector2Array([Vector2(0, y), Vector2(distance, y), Vector2(distance, next_y), Vector2(0, next_y)]),
			PackedColorArray([colors[index], colors[index], colors[index + 1], colors[index + 1]]))
	canvas.draw_rect(Rect2(0, -width * 0.26, distance, width * 0.52), Color("#f3ffff", strength * 0.95))
	if holy:
		for index in range(10):
			var x := fposmod(time * 1.65 + index * 0.618, 1.0) * distance
			canvas.draw_rect(Rect2(x, sin(index * 2.4) * width * 0.88, 4 + index % 4 * 3, 1.2), Color("#fff2b0", strength * 0.58))
	canvas.draw_set_transform(Vector2.ZERO)
	_glow(canvas, origin, 53.0 if holy else 26.0, ink, strength)
	if distance > 12.0:
		_glow(canvas, tip, 58.0 if holy else 25.0, ink, strength)


static func _paint_jet(canvas: Control, style: String, origin: Vector2, tip: Vector2, runs: Array[Array],
		distance: float, time: float, pressure: float, compact: bool) -> void:
	var ink: Color = JETS[style]
	var dark := style == "dark-column"
	var water := style == "water-sweep"
	var bands := FIRE_BANDS
	if dark:
		bands = [[1.12, 17.0, 0.0, [Color("#7e29b05a")]], [0.85, 17.0, 0.0, [Color("#ad56edcf")]],
			[0.61, 17.0, 0.0, [Color("#251139")]], [0.33, 17.0, 0.0, [Color("#080714ed")]]]
	elif water:
		bands = [[1.23, 22.0, 0.0, [Color("#159ce788")]],
			[0.83, 22.0, 0.0, [Color("#ddffff"), Color("#82efff"), Color("#43c6f5bf")]]]
	_glow(canvas, origin, 12.0 + pressure * 5.0 if water else 22.0, ink, pressure)
	var spread := minf(30.0, distance * 0.053) if water else minf(38.0, 10.0 + distance * 0.052)
	var run_length := maxf(1.0, distance)
	for band: Array in bands:
		var palette: Array = band[3]
		var points := PackedVector2Array()
		var colors := PackedColorArray()
		var indices := PackedInt32Array()
		for run: Array in runs:
			var first := points.size()
			for point: Vector4 in run:
				var at := Vector2(point.x, point.y)
				var normal := Vector2(point.z, point.w)
				var fraction := origin.distance_to(at) / run_length
				var wave := fraction * (32.0 if water else (33.0 if dark else 38.0)) - time * float(band[1]) + float(band[2])
				var flutter := 0.06 if water else (0.19 if dark else 0.11)
				var scale := 1.0 if water or dark else 0.86
				var edge := normal * float(band[0]) * (2.5 + spread * fraction * (scale + sin(wave) * flutter))
				var color: Color = palette[0]
				if palette.size() == 3:
					color = palette[0].lerp(palette[1], fraction / 0.48) if fraction < 0.48 else palette[1].lerp(palette[2], (fraction - 0.48) / 0.52)
				color.a *= pressure
				var index := points.size()
				points.append(at - edge)
				points.append(at + edge)
				colors.append(color)
				colors.append(color)
				if index > first:
					indices.append_array(PackedInt32Array([index - 2, index - 1, index + 1, index - 2, index + 1, index]))
		if not indices.is_empty():
			RenderingServer.canvas_item_add_triangle_array(canvas.get_canvas_item(), indices, points, colors)
	var extension := clampf(origin.distance_to(tip) / 56.0, 0.0, 1.0)
	if extension > 0.08:
		var tip_sample: Vector4 = runs.back().back()
		if water:
			_water_head(canvas, tip, Vector2(tip_sample.z, tip_sample.w), minf(76.0, distance * 0.135 + 33.0) * extension,
				time, pressure, extension, compact)
		elif dark:
			_dark_head(canvas, tip, (24.0 + spread * 0.42) * extension, time, pressure)
		else:
			_fire_head(canvas, tip, minf(42.0, 24.0 + distance * 0.048) * extension, time, pressure * extension)


static func _bezier(points: PackedVector2Array, first: Vector2, second: Vector2, end: Vector2) -> void:
	var start := points[points.size() - 1]
	for step in range(1, 7):
		points.append(start.bezier_interpolate(first, second, end, float(step) / 6.0))


static func _quadratic(points: PackedVector2Array, control: Vector2, end: Vector2) -> void:
	var start := points[points.size() - 1]
	_bezier(points, start.lerp(control, 2.0 / 3.0), end.lerp(control, 2.0 / 3.0), end)


static func _fire_head(canvas: Control, tip: Vector2, radius: float, time: float, pressure: float) -> void:
	_glow(canvas, tip - Vector2(0, 3.0 * radius / 32.0), 42.0 * radius / 32.0, Color("#ff762b"), pressure)
	var flicker := sin(time * 16.0) * 5.0
	var flame := PackedVector2Array([Vector2(-26, 13)])
	_bezier(flame, Vector2(-40, -4), Vector2(-26, -18), Vector2(-20 + flicker, -29))
	_bezier(flame, Vector2(-22, -9), Vector2(-6, -17), Vector2(-8, -31))
	_quadratic(flame, Vector2(-12 + flicker, -43), Vector2(6 + flicker, -54))
	_bezier(flame, Vector2(0, -29), Vector2(23, -35), Vector2(18, -14))
	_quadratic(flame, Vector2(28, -20), Vector2(24 - flicker, -29))
	_bezier(flame, Vector2(40, -13), Vector2(35, 12), Vector2(21, 20))
	_quadratic(flame, Vector2(0, 26), Vector2(-26, 13))
	flame.remove_at(flame.size() - 1)
	var layers := [[1.0, Color("#ffc24c"), Color("#f34b21a8")], [0.72, Color("#fff6b8"), Color("#fd7b26cb")],
		[0.38, Color("#fffdeb"), Color("#ffd06b")]]
	for layer: Array in layers:
		var gradient := PackedColorArray()
		var points := PackedVector2Array()
		for vertex in flame:
			points.append(tip + vertex * float(layer[0]) * radius / 32.0)
			var t := clampf((20.0 - vertex.y) / 74.0, 0.0, 1.0)
			var ink: Color = layer[1].lerp(layer[2], t / 0.49) if t <= 0.49 else layer[2].lerp(Color("#fc591b18"), (t - 0.49) / 0.51)
			ink.a *= pressure
			gradient.append(ink)
		canvas.draw_polygon(points, gradient)


static func _water_head(canvas: Control, tip: Vector2, normal: Vector2, radius: float, time: float,
		pressure: float, extension: float, compact: bool) -> void:
	_glow(canvas, tip, radius, Color("#84dbf8"), pressure)
	var direction := Vector2(normal.y, -normal.x)
	for side: int in [-1, 1]:
		var arc := direction * 0.25 + normal * (side * 0.7) - Vector2(0, 0.2)
		var curve := 4.0 + sin(time * 17.0 + side) * 3.0
		var splash := PackedVector2Array([tip])
		_quadratic(splash, tip + arc * radius * Vector2(0.5, 0.76) - Vector2(0, curve),
			tip + arc * radius + Vector2(0, curve))
		canvas.draw_polyline(splash, Color("#aef3ff" if side < 0 else "#73d8fb", pressure * 0.76), 3.2 * extension, true)
	for index in range(0, 22, 2 if compact else 1):
		var seed_value := float((index * 47 + 13) % 97) / 97.0
		var t := fposmod(seed_value + time * (0.88 + seed_value * 0.4), 1.0)
		var angle := index * 2.4
		var at := tip + Vector2.from_angle(angle) * t * radius + Vector2(0, t * t * radius * 0.36)
		canvas.draw_set_transform(at, angle, Vector2(2.0 + seed_value * 3.2, 1.1 + seed_value * 1.5))
		canvas.draw_circle(Vector2.ZERO, 1.0, Color("#94e8ff" if index % 3 else "#efffff", sin(t * PI) * pressure * 0.9), true, -1.0, true)
	canvas.draw_set_transform(Vector2.ZERO)


static func _dark_head(canvas: Control, tip: Vector2, radius: float, time: float, pressure: float) -> void:
	_glow(canvas, tip, radius * 1.45, Color("#a547e5"), pressure)
	canvas.draw_set_transform(tip, -time * 2.5, Vector2(1.0, 0.72))
	canvas.draw_circle(Vector2.ZERO, radius * 0.72, Color("#100a20", pressure), true, -1.0, true)
	canvas.draw_arc(Vector2.ZERO, radius * 0.86, time * 3.0, time * 3.0 + PI * 1.5, 36,
		Color("#ce8df4", pressure), 1.5, true)
	canvas.draw_set_transform(Vector2.ZERO)


static func _glow(canvas: Control, at: Vector2, radius: float, ink: Color, strength: float) -> void:
	if radius < 0.5 or strength <= 0.0:
		return
	var points := PackedVector2Array([at])
	var colors := PackedColorArray([Color("#fffefa", strength * 0.70)])
	var indices := PackedInt32Array()
	for index in range(24):
		var normal := Vector2.from_angle(index * TAU / 24.0)
		points.append(at + normal * radius * 0.24)
		points.append(at + normal * radius)
		colors.append(Color(ink, strength * 0.56))
		colors.append(Color(ink, 0.0))
		var inner := index * 2 + 1
		var next := (index + 1) % 24 * 2 + 1
		indices.append_array(PackedInt32Array([0, inner, next, inner, inner + 1, next + 1, inner, next + 1, next]))
	RenderingServer.canvas_item_add_triangle_array(canvas.get_canvas_item(), indices, points, colors)
