extends Control

const Stream = preload("res://battle_stream.gd")
const Defeat = preload("res://battle_defeat.gd")
const REWIND = preload("res://battle_rewind.gdshader")
const CardSurface = preload("res://battle_card_surface.gd")
const AttackMotion = preload("res://battle_attack_motion.gd")
var motions: Array[Dictionary] = []
var stretches: Dictionary = {}
var area_tracks: Dictionary = {}
var card_back: Texture2D
var unit_frame: Texture2D
var unit_frame_beveled := false
var card_panel := Color("#17283f")
var card_depth := Color("#102338")
var elapsed := 0.0
var duration := 1.0
var quality := 1
var rewind := ColorRect.new()
var rewind_material := ShaderMaterial.new()
var rewind_phase := ""
var texture_for: Callable
var dagger_flight_share := 0.3
var mist_swap_beat := 0.50
var rappel_impact_beat := 0.68
var window_break_beat := 0.075
var window_impact_beat := 0.66


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var timing_path := "res://generated/art/battle-artwork-timing.json"
	if FileAccess.file_exists(timing_path):
		var timing: Variant = JSON.parse_string(FileAccess.get_file_as_string(timing_path))
		if timing is Dictionary:
			dagger_flight_share = float(timing.get("daggerFlightShare", dagger_flight_share))
			mist_swap_beat = float(timing.get("mistSwapBeat", mist_swap_beat))
			rappel_impact_beat = float(timing.get("rappelImpactBeat", rappel_impact_beat))
			window_break_beat = float(timing.get("windowBreakBeat", window_break_beat))
			window_impact_beat = float(timing.get("windowImpactBeat", window_impact_beat))
	rewind.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rewind_material.shader = REWIND
	rewind.material = rewind_material
	add_child(rewind)
	rewind.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	rewind.hide()
	set_process(false)


func present(effects: Array[Dictionary], areas: Array, seconds: float) -> void:
	motions = effects
	for id in area_tracks.keys():
		if not areas.any(func(area: Dictionary) -> bool: return area.id == id):
			area_tracks.erase(id)
	for area: Dictionary in areas:
		var previous: Dictionary = area_tracks.get(area.id, {})
		var previous_impact: Vector2 = area.origin
		if not previous.is_empty():
			area.origin = previous.origin
			previous_impact = Stream.endpoint(previous, clampf(elapsed / duration, 0.0, 1.0),
				elapsed * 1000.0, duration * 1000.0, size, quality)
		area.previous_impact = previous_impact
		area.has_target = area.has("impact") or previous.get("has_target", false)
		area.flow_time = previous.get("flow_time", 0.0)
		if area.phase == "finish" or not area.has("impact"):
			area.impact = previous_impact
		if area.phase == "paused" and not previous.is_empty():
			area.impact = previous_impact
		area_tracks[area.id] = area
	elapsed = 0.0
	duration = maxf(seconds, 0.01)
	rewind_phase = ""
	for effect: Dictionary in effects:
		var kind: String = effect.cue.kind
		if kind == "rewind-obscure" or kind == "rewind-clear":
			rewind_phase = kind
			break
	_update_rewind()
	set_process(true)
	queue_redraw()


func clear_effects(keep_choice_areas := false) -> void:
	motions.clear()
	for id in area_tracks.keys():
		if not keep_choice_areas or not area_tracks[id].get("holdForChoice", false):
			area_tracks.erase(id)
		else:
			area_tracks[id].phase = "paused"
	stretches.clear()
	set_process(false)
	rewind_phase = ""
	rewind.hide()
	queue_redraw()


func _process(delta: float) -> void:
	elapsed += delta
	for area: Dictionary in area_tracks.values():
		if area.phase != "paused":
			area.flow_time += minf(delta, 0.08)
	_update_rewind()
	queue_redraw()


func _update_rewind() -> void:
	rewind.visible = quality > 0 and not rewind_phase.is_empty()
	if not rewind.visible:
		return
	rewind_material.set_shader_parameter("progress", clampf(elapsed / duration, 0.0, 1.0))
	rewind_material.set_shader_parameter("revealing", rewind_phase == "rewind-clear")
	rewind_material.set_shader_parameter("distort", quality == 2)


func _draw() -> void:
	var progress := clampf(elapsed / duration, 0.0, 1.0)
	for id in stretches:
		var guide: Dictionary = stretches[id]
		var rect: Rect2 = guide.rect
		var tint := Color("#6feaff")
		draw_rect(rect, Color(tint, 0.12))
		draw_rect(rect.grow(-1), Color(tint, 0.8), false, 2.0)
		if not str(guide.label).is_empty():
			draw_string(ThemeDB.fallback_font, rect.position + Vector2(6, 18), str(guide.label), HORIZONTAL_ALIGNMENT_LEFT, rect.size.x - 12, 14, Color.WHITE)
	for area: Dictionary in area_tracks.values():
		if area.phase != "finish" or progress < 1:
			_draw_area(area, progress)
	if quality == 0 and not rewind_phase.is_empty():
		var alpha := 1.0 - smoothstep(0.14, 1.0, progress) if rewind_phase == "rewind-clear" else smoothstep(0.36, 0.86, progress)
		draw_rect(Rect2(Vector2.ZERO, size), Color("#1a1031", alpha))
	for motion: Dictionary in motions:
		var cue: Dictionary = motion.cue
		var bounds: Rect2 = motion.target
		var origin: Rect2 = motion.source
		var tint := _tint(cue)
		var visual_progress := clampf(progress * float(motion.get("step_ms", 650.0)) /
			maxf(1.0, float(cue.effectMs)), 0.0, 1.0) if cue.has("effectMs") else progress
		if cue.kind == "held-attack":
			_draw_card_face(bounds, motion.texture, tint, 1.0, unit_frame)
			continue
		if progress >= 1.0:
			continue
		if motion.has("search"):
			_draw_search(motion, progress, tint)
			continue
		if motion.has("before_art") and (bounds.has_area() or origin.has_area()):
			if cue.kind == "artwork":
				_draw_card_face(bounds, motion.before_art, tint, 1.0 - progress, unit_frame)
				_draw_card_face(bounds, motion.after_art, tint, progress, unit_frame)
			else:
				_draw_replacement(motion, origin, bounds, progress, tint)
			continue
		match str(cue.kind):
			"attack", "attack-windup", "attack-return", "attack-cancel", "draw", "discard", "insert", "card", "destroy", "swap", "replace":
				_draw_moving(motion, progress, tint)
			"dice":
				_draw_die(cue, bounds, progress, tint)
			"defeat":
				Defeat.paint(self, cue, origin, bounds, motion.texture, motion.get("blade"), progress, quality)
			"surrender":
				_draw_surrender(motion, progress)
			"skill":
				if bounds.has_area():
					_draw_quality_impact(cue, origin, bounds, progress, tint, visual_progress)
				if cue.has("display"):
					_draw_skill_banner(cue.display, motion.texture, progress, tint)
			"rewind-obscure", "rewind-clear":
				continue
			"control-swap-darken", "control-swap-reveal":
				var opacity := progress if str(cue.kind).ends_with("obscure") or str(cue.kind).ends_with("darken") else 1.0 - progress
				draw_rect(Rect2(Vector2.ZERO, size), Color(tint.darkened(0.9), opacity * 0.8))
			_:
				if not bounds.has_area() or cue.kind == "area":
					continue
				if cue.get("synchronized", false):
					_draw_impact_label(cue, bounds.get_center(), progress, tint)
					continue
				if motion.get("projectile") is Texture2D:
					var flight := clampf(progress * float(motion.get("step_ms", 530.0)) / maxf(1.0, float(cue.get("projectileMs", 530.0))), 0.0, 1.0)
					var contact := float(cue.get("projectileContact", 0.35))
					_draw_projectile(origin, bounds, flight, tint, motion.projectile, contact)
					if flight >= contact and cue.has("value"):
						var landed := cue.duplicate()
						landed.visuals = []
						_draw_impact(landed, Rect2(), bounds, (flight - contact) / (1.0 - contact), tint)
					continue
				_draw_quality_impact(cue, origin, bounds, progress, tint, visual_progress)


func _draw_moving(motion: Dictionary, progress: float, tint: Color) -> void:
	var cue: Dictionary = motion.cue
	var origin: Rect2 = motion.source
	var target: Rect2 = motion.target
	var texture: Texture2D = motion.texture
	if not origin.has_area() or not target.has_area():
		return
	if cue.kind in ["draw", "insert"] and cue.get("handMotion", {}).get("direction") == "in":
		_draw_hand_arrival(cue, origin, target, texture, progress, tint)
		return
	if cue.kind == "swap":
		_draw_swap(cue, origin, target, texture, progress, tint)
		return
	var curve := ease(progress, -1.6)
	var opacity := 1.0
	var flip_width := 1.0
	match str(cue.kind):
		"attack":
			if motion.has("landing"):
				var landing: Dictionary = motion.landing
				var step_ms := float(motion.step_ms)
				var travel_ms := float(cue.get("approachMs", step_ms))
				var travel := minf(1.0, progress * step_ms / travel_ms)
				var pose := AttackMotion.approach(origin, landing.rect, landing.direction, travel, landing.at * step_ms / travel_ms,
					int(cue.eventId), landing.waypoint)
				var box: Rect2 = pose.rect
				if not is_zero_approx(float(pose.rotation)):
					draw_set_transform(box.get_center(), pose.rotation)
					box.position = -box.size * 0.5
				_draw_card_face(box, texture, tint, 1.0, unit_frame)
				draw_set_transform(Vector2.ZERO)
				if progress >= landing.at:
					_draw_attack_contact(landing.point, landing.direction,
						(progress - landing.at) / maxf(0.001, 1.0 - float(landing.at)), int(cue.get("attackDamage", 0)), tint)
				return
		"attack-windup":
			var pose_time := minf(1.0, progress * float(motion.step_ms) / float(cue.get("windupMs", 210.0)))
			curve = AttackMotion.css_ease(pose_time, Vector4(0.25, 0.72, 0.38, 1.0))
		"attack-return", "attack-cancel":
			pass
		"card":
			curve = 1.0 - pow(1.0 - minf(progress / 0.39, 1.0), 3.0)
			opacity = 1.0 - smoothstep(0.82, 1.0, progress)
		"discard", "destroy":
			var timing: Dictionary = cue.get("cardTiming", {})
			if not timing.is_empty():
				_draw_card_process(motion, timing, progress, tint)
				return
			opacity = 1.0 - smoothstep(0.72, 1.0, progress)
		_:
			opacity = 1.0 - smoothstep(0.87, 1.0, progress)
	var box := Rect2(origin.position.lerp(target.position, curve), origin.size.lerp(target.size, curve))
	if cue.kind == "draw" or cue.kind == "insert":
		box.position.y -= sin(progress * PI) * minf(75, origin.position.distance_to(target.position) * 0.20)
	elif cue.kind == "card" and cue.has("cardRelease"):
		box.position.y -= sin(curve * PI) * 32
		if cue.get("cardFlip", false):
			var turn := clampf((progress - 0.17) / 0.25, 0.0, 1.0)
			flip_width = absf(cos(turn * PI))
			if turn < 0.5:
				texture = null
	var move_without_leaving: bool = str(cue.kind).begins_with("attack") or cue.kind == "swap"
	_draw_card_face(box, texture, tint, opacity, unit_frame if move_without_leaving else null, flip_width)
	if cue.kind == "card" and curve >= 0.98:
		var display: Dictionary = cue.get("display", {})
		var release := str(cue.get("cardRelease", ""))
		var caption: String = {"draw": "抽到后释放", "inspect": "被查看后释放"}.get(release, display.get("caption", ""))
		_draw_caption(box, display.get("name", ""), caption, tint, opacity)


func _draw_hand_arrival(cue: Dictionary, origin: Rect2, target: Rect2, texture: Texture2D, progress: float, tint: Color) -> void:
	var from_deck: bool = cue.kind == "draw"
	var fraction := AttackMotion.css_ease(progress, Vector4(0.22, 0.67, 0.26, 1.0))
	var width := minf(132.0, minf(target.size.x, target.size.y))
	var destination := target.get_center()
	var offset := origin.get_center() - destination
	var rising := fraction < 0.56
	var stage := clampf(inverse_lerp(0.0, 0.56, fraction) if rising else inverse_lerp(0.56, 0.87, fraction), 0.0, 1.0)
	var peak := offset * 0.19 - Vector2(0, 23)
	var at := destination + (offset.lerp(peak, stage) if rising else peak.lerp(Vector2.ZERO, stage))
	var scale_start := origin.size.x / width if from_deck else 0.54
	var zoom := lerpf(scale_start, 1.12, stage) if rising else lerpf(1.12, 1.0, stage)
	var tilt := lerpf(0.0 if from_deck else -11.0, 4.0, stage) if rising else lerpf(4.0, 0.0, stage)
	var alpha := lerpf(1.0 if from_deck else 0.1, 1.0, stage) if rising else 1.0
	var dimensions := Vector2(width, width / 0.75) * zoom
	draw_set_transform(at, deg_to_rad(tilt))
	_draw_card_face(Rect2(-dimensions * 0.5, dimensions), texture, tint, alpha)
	draw_set_transform(Vector2.ZERO)


func _draw_swap(cue: Dictionary, origin: Rect2, target: Rect2, texture: Texture2D, time: float, tint: Color) -> void:
	var offset := origin.position - target.position
	var moved := Vector2.ZERO
	if cue.get("swapAroundEdges", false):
		var left := -target.end.x - 12.0
		var right := size.x - target.position.x + 12.0
		if time <= 0.43:
			moved = Vector2(lerpf(offset.x, left if offset.x < 0 else right,
				AttackMotion.css_ease(time / 0.43, Vector4(0.42, 0, 1, 1))), offset.y)
		elif time < 0.50:
			return
		else:
			moved.x = lerpf(right if offset.x < 0 else left, 0.0, AttackMotion.css_ease((time - 0.50) / 0.50, Vector4(0, 0, 0.58, 1)))
	else:
		var peak := offset * 0.45 + Vector2(0, -18.0 if offset.x > 0 else 18.0)
		var fraction := AttackMotion.css_ease(time, Vector4(0, 0, 0.58, 1))
		moved = offset.lerp(peak, fraction / 0.43) if fraction < 0.43 else peak.lerp(Vector2.ZERO, (fraction - 0.43) / 0.57)
	_draw_card_face(Rect2(target.position + moved, target.size), texture, tint, 1.0, unit_frame)


func _draw_surrender(motion: Dictionary, time: float) -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#091420af"))
	var flags := 2 if motion.cue.targets.size() == 2 else 1
	var spacing := 96.0 + clampf(size.x * 0.05, 12.0, 64.0)
	var center := size * 0.5
	for index in range(flags):
		var phase := time if index == 0 else maxf(0.0, (time - 0.11) / 0.89)
		var rise := AttackMotion.css_ease(clampf(phase / 0.52, 0.0, 1.0), Vector4(0, 0, 0.58, 1))
		var angle := lerpf(-18.0, 8.0, rise) if phase < 0.52 else lerpf(8.0, 0.0,
			AttackMotion.css_ease(clampf((phase - 0.52) / 0.22, 0.0, 1.0), Vector4(0, 0, 0.58, 1)))
		var x := center.x - 48.0 + (index - (flags - 1) * 0.5) * spacing
		var pivot := Vector2(x + 24.0, center.y + 20.0 + (1.0 - rise) * 70.0)
		if motion.texture is Texture2D:
			draw_set_transform(pivot, deg_to_rad(angle))
			draw_texture_rect(motion.texture, Rect2(-24, -91, 96, 100), false, Color(1, 1, 1, rise))
	draw_set_transform(Vector2.ZERO)
	var font := ThemeDB.fallback_font
	var font_size := clampi(roundi(size.x * 0.03), 19, 37)
	var caption: String = motion.caption
	var width := font.get_string_size(caption, HORIZONTAL_ALIGNMENT_CENTER, -1, font_size).x
	var position := center + Vector2(-width * 0.5, 48.0 + font.get_ascent(font_size) * 0.5)
	draw_string_outline(font, position, caption, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 4, Color("#0a0f16"))
	draw_string(font, position, caption, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, Color("#f8fafc"))


func _draw_attack_contact(at: Vector2, direction: Vector2, phase: float, damage: int, tint: Color) -> void:
	var fade := 1.0 - smoothstep(0.1, 0.63, phase)
	if fade <= 0.0:
		return
	var tier := 3 if damage >= 8 else (2 if damage >= 4 else 1)
	var beam := direction * (12.0 + tier * 4.0)
	draw_line(at - beam, at + beam, Color(tint.lightened(0.76), fade), tier + 1.0, true)
	draw_line(at - beam.orthogonal() * 0.55, at + beam.orthogonal() * 0.55, Color(Color.WHITE, fade), 1.5, true)
	if quality == 0:
		return
	for index in range([6, 11, 17][tier - 1]):
		var ray := Vector2.from_angle(direction.angle() + (index * 2.4 - PI))
		var spark := at + ray * (7.0 + tier * phase * (18.0 + index % 5 * 4.0))
		draw_line(spark, spark + ray * (4.0 + tier) * fade, Color(tint.lightened(0.5), fade), 1.5, true)


func _draw_card_process(motion: Dictionary, timing: Dictionary, progress: float, tint: Color) -> void:
	var cue: Dictionary = motion.cue
	var time := progress * float(motion.step_ms)
	var arrival: float = timing.arrival
	var turn_length: float = timing.turn
	var end := clampf((time - float(timing.exitAt)) / maxf(1.0, float(timing.ending)), 0.0, 1.0)
	var box: Rect2 = motion.showcase
	var from: Rect2 = motion.source
	var to: Rect2 = motion.target
	var texture: Texture2D = motion.texture
	var flip_width := 1.0
	if time < arrival:
		var travel := 1.0 - pow(1.0 - time / arrival, 3.0)
		box = Rect2(from.position.lerp(box.position, travel), from.size.lerp(box.size, travel))
		if turn_length > 0.0:
			texture = null
	elif time < arrival + turn_length:
		var turn := (time - arrival) / turn_length
		flip_width = absf(cos(turn * PI))
		if turn < 0.5:
			texture = null
	if end > 0.0 and cue.kind == "discard":
		box = Rect2(box.position.lerp(to.position, end), box.size.lerp(to.size, end))
	elif end > 0.0 and cue.kind == "destroy":
		_draw_destruction(box, texture, tint, end, cue.get("tableBreak", false))
		return
	_draw_card_face(box, texture, tint, 1.0 - end, null, flip_width)
	if time >= arrival + turn_length and end == 0.0:
		_draw_caption(box, cue.get("display", {}).get("name", ""), "", tint, 1.0)


func _draw_destruction(box: Rect2, texture: Texture2D, tint: Color, phase: float, breaking: bool) -> void:
	if graphics_particles() == 0:
		_draw_card_face(box, texture, tint, 1.0 - phase)
		return
	if breaking:
		if phase < 0.18:
			_draw_card_face(box, texture, tint, 1.0 - phase / 0.18)
		for shard in range(graphics_particles()):
			var drift := Vector2.from_angle(shard * 2.399)
			var at := box.get_center() + drift * box.size.x * (0.32 + phase * 0.9)
			draw_colored_polygon(PackedVector2Array([at, at + drift * 14, at + drift.orthogonal() * 7]),
				Color(tint.lightened(0.55), 1.0 - phase))
		return
	var edge := box.position.y + box.size.y * phase
	var remaining := Rect2(box.position.x, edge, box.size.x, box.end.y - edge)
	if texture and remaining.size.y > 1:
		var art := CardSurface.art_window(texture, box.size)
		art.position += box.position
		var visible_art := art.intersection(remaining)
		if visible_art.has_area():
			var pixel_scale := texture.get_size() / art.size
			var source := Rect2((visible_art.position - art.position) * pixel_scale, visible_art.size * pixel_scale)
			draw_texture_rect_region(texture, visible_art, source)
	draw_line(Vector2(box.position.x, edge), Vector2(box.end.x, edge), Color("#ffad6e"), 2.0, true)
	for ember in range(graphics_particles()):
		var x := box.position.x + fposmod(ember * 0.618, 1.0) * box.size.x
		var at := Vector2(x, edge - phase * (18 + ember % 5 * 9))
		draw_circle(at, 1.5 + float(ember % 3), Color("#ffd996", 1.0 - phase), true, -1.0, true)


func graphics_particles() -> int:
	return [0, 16, 29][quality]


func _draw_card_face(box: Rect2, texture: Texture2D, tint: Color, opacity: float, ornament: Texture2D = null,
		flip_width := 1.0) -> void:
	if flip_width < 1.0:
		draw_set_transform(Vector2(box.get_center().x * (1.0 - flip_width), 0.0), 0.0, Vector2(flip_width, 1.0))
	CardSurface.paint(self, box, texture if texture != null else card_back, ornament if texture else null, tint, card_panel, card_depth,
		Color.TRANSPARENT, opacity, quality == 0, false, "", 1.0, unit_frame_beveled and ornament != null)
	if flip_width < 1.0:
		draw_set_transform(Vector2.ZERO)


func _draw_caption(box: Rect2, title: String, caption: String, tint: Color, opacity: float) -> void:
	if title.is_empty() and caption.is_empty():
		return
	var width := maxf(box.size.x + 30.0, 172.0)
	var strip := Rect2(box.get_center().x - width / 2.0, box.end.y + 4, width, 41)
	draw_style_box(_frame(Color("#152538"), Color(tint, opacity), opacity), strip)
	var at := strip.position + Vector2(6, 16)
	draw_string(ThemeDB.fallback_font, at, caption, HORIZONTAL_ALIGNMENT_CENTER, width - 12, 12, Color(tint, opacity))
	draw_string(ThemeDB.fallback_font, at + Vector2(0, 17), title, HORIZONTAL_ALIGNMENT_CENTER, width - 12, 15, Color(Color.WHITE, opacity))


func _draw_die(cue: Dictionary, bounds: Rect2, progress: float, tint: Color) -> void:
	var side := 72.0
	var roll := minf(progress / 0.58, 1.0)
	var center := bounds.get_center() + Vector2(0, -absf(sin(roll * PI * 3.0)) * (1.0 - roll) * 55)
	var angle := (1.0 - roll) * TAU * 1.65 if quality > 0 else 0.0
	var color := Color(tint, 1.0 - smoothstep(0.84, 1.0, progress))
	var value := str((int(roll * 21) % int(cue.get("dieSize", 6))) + 1) if roll < 1.0 else str(cue.get("value", "?"))
	draw_set_transform(center, angle)
	draw_style_box(_frame(Color("#112338"), color, color.a), Rect2(-side * 0.5, -side * 0.5, side, side))
	draw_string(ThemeDB.fallback_font, Vector2(-side * 0.5, 11), value, HORIZONTAL_ALIGNMENT_CENTER, side, 32, color)
	draw_set_transform(Vector2.ZERO)


func _draw_skill_banner(display: Dictionary, texture: Texture2D, progress: float, tint: Color) -> void:
	var opacity := smoothstep(0.0, 0.20, progress) * (1.0 - smoothstep(0.76, 1.0, progress))
	var width := minf(560.0, size.x * 0.61)
	var height := clampf(size.y * 0.105, 54.0, 102.0)
	var travel := 0.0
	if quality > 0:
		travel = width * (smoothstep(0.0, 0.22, progress) + smoothstep(0.76, 1.0, progress) - 1.0)
	var top := size.y * 0.44 - height / 2.0
	var banner := Rect2(size.x * 0.5 - width / 2.0 + travel, top, width, height)
	draw_style_box(_frame(Color("#102339"), Color(tint, opacity), opacity * 0.95), banner)
	var portrait := Rect2(banner.position + Vector2(3, 3), Vector2(width * 0.56, height - 6))
	if texture:
		CardSurface.paint_art(self, portrait, texture, 5.0, opacity, "hover")
	var column := banner.position + Vector2(width * 0.56 + 18.0, height * 0.43)
	var text_width := width * 0.44 - 32.0
	draw_string(ThemeDB.fallback_font, column, display.get("caption", ""), HORIZONTAL_ALIGNMENT_LEFT, text_width, 13, Color(tint, opacity))
	draw_string(ThemeDB.fallback_font, column + Vector2(0, 22), display.get("name", ""),
		HORIZONTAL_ALIGNMENT_LEFT, text_width, 20, Color(Color.WHITE, opacity))


func _draw_search(motion: Dictionary, progress: float, tint: Color) -> void:
	var candidates: Array[Rect2] = motion.search
	var hit: Rect2 = motion.target
	var scan := 0.65
	if candidates.size() > 1 and progress < scan:
		var cursor := clampf(progress / scan, 0.0, 0.999)
		var index := floori(pow(cursor, 0.73) * candidates.size())
		var area := candidates[index]
		_draw_reticle(area, tint, 0.78)
		return
	if hit.has_area():
		var alpha := 1.0 - smoothstep(0.85, 1.0, progress)
		_draw_reticle(hit, Color("#ffd488"), alpha)


func _draw_reticle(bounds: Rect2, tint: Color, strength: float) -> void:
	var space := bounds.grow(5)
	var reach := minf(18.0, bounds.size.x * 0.25)
	for direction: Vector2 in [Vector2(1, 1), Vector2(-1, 1), Vector2(-1, -1), Vector2(1, -1)]:
		var tip := space.get_center() - space.size * 0.5 * direction
		draw_polyline(PackedVector2Array([tip + Vector2(direction.x * reach, 0), tip, tip + Vector2(0, direction.y * reach)]),
			Color(tint, strength), 2.0, true)


func _draw_projectile(origin: Rect2, bounds: Rect2, progress: float, tint: Color, artwork: Texture2D, contact: float) -> void:
	var impact := bounds.get_center()
	var start := origin.get_center() if origin.has_area() else impact - Vector2(100, -38)
	var flight := clampf(progress / contact, 0.0, 1.0)
	if flight < 1.0:
		var at := start.lerp(impact, flight)
		at.y -= sin(flight * PI) * minf(96.0, start.distance_to(impact) * 0.28)
		var edge := clampf(bounds.size.x * 0.55, 24.0, 64.0)
		draw_set_transform(at, flight * TAU * 1.15 if quality > 0 else 0.0)
		draw_texture_rect(artwork, Rect2(Vector2.ONE * -edge / 2.0, Vector2.ONE * edge), false)
		draw_set_transform(Vector2.ZERO)
		return
	var fade := 1.0 - smoothstep(contact, 0.73, progress)
	for shard in range(6 if quality == 0 else 14):
		var heading := Vector2.from_angle(shard * 2.4)
		var at := impact + heading * (1.0 - fade) * 48.0
		draw_line(at, at + heading * 8.0, Color(tint.lightened(0.4), fade), 2.0, true)


func _draw_replacement(motion: Dictionary, origin: Rect2, target: Rect2, progress: float, tint: Color) -> void:
	var cue: Dictionary = motion.cue
	var frame := target if target.size.x >= 40 or cue.kind == "skin-takeover" else origin
	if not frame.has_area():
		return
	var stage := str(cue.get("replacementAnimation", "flip"))
	if quality == 0:
		_draw_card_face(frame, motion.before_art, tint, 1.0 - progress, unit_frame)
		_draw_card_face(frame, motion.after_art, tint, progress, unit_frame)
		return
	if stage == "rappel" and cue.kind != "leave":
		_draw_rappel_replacement(frame, motion, progress, tint)
		return
	if stage == "window" and cue.kind != "leave":
		_draw_window_replacement(frame, motion, progress, tint)
		return
	var spotlight: Dictionary = cue.get("spotlightTiming", {})
	var local := clampf((progress - 0.16) / 0.68, 0.0, 1.0)
	var reveal := mist_swap_beat if stage == "mist" else 0.50
	var revealed := progress >= float(spotlight.get("reveal", reveal))
	var texture: Texture2D = motion.after_art if revealed else motion.before_art
	var alpha := 1.0
	var flip_width := 1.0
	var fade := sin(PI * progress)
	var center := frame.get_center()
	match stage:
		"eject", "earth", "rappel":
			var direction := Vector2(-1, 0.25) if stage == "eject" else (Vector2(1, 0.18) if stage == "earth" else Vector2(0, -1))
			var travel := frame.size.length() * (1.0 - ease(absf(local * 2.0 - 1.0), 0.55))
			var distance := direction * travel * (1.0 if revealed else -1.0)
			frame.position += distance
			alpha = 1.0 - (travel / frame.size.length()) * 0.85
			for line in range(5):
				var offset := direction.orthogonal() * frame.size.x * (line - 2) * 0.17
				var spark := center + offset
				draw_line(spark, spark - direction * travel * 1.25, Color(tint, fade * 0.45), 2, true)
			if stage == "earth":
				for shard in range(7):
					var angle := -PI + shard * PI / 7.0
					var at := target.get_center() + Vector2.from_angle(angle) * fade * 45
					draw_circle(at, 2.0 + shard % 3, Color("#f1ac6a", fade))
		"mist":
			alpha = 1.0 - fade * 0.90
			for cloud in range(12):
				var drift := Vector2(sin(cloud * 9.91) * frame.size.x + (1.0 - progress * 2.0) * frame.size.x,
					cos(cloud * 17.73) * frame.size.y * 0.30)
				draw_circle(center + drift, 18 + cloud % 4 * 3, Color("#bfd6e8", fade * 0.17), true, -1.0, true)
		"spotlight", "glow":
			alpha = 1.0 - fade * 0.72
			var start := Vector2(center.x - frame.size.x * 0.7, frame.position.y - frame.size.y * 0.7)
			draw_colored_polygon(PackedVector2Array([start, frame.end + Vector2(28, 8),
				Vector2(frame.position.x - 29, frame.end.y + 8)]), Color(tint.lightened(0.55), fade * 0.27))
			draw_rect(frame.grow(3), Color(tint, fade * 0.70), false, 3)
			if not spotlight.is_empty() and quality > 0:
				var flash := 0.0
				for beat: float in cue.get("spotlightFlashes", []):
					var age := (progress - beat) / float(spotlight.flash)
					if age >= 0.0 and age < 1.0:
						flash = maxf(flash, (1.0 - age) * minf(1.0, (1.0 - beat) / (1.0 - float(spotlight.settle))))
				if flash > 0.0:
					draw_colored_polygon(PackedVector2Array([start, frame.end + Vector2(28, 8),
						Vector2(frame.position.x - 29, frame.end.y + 8)]), Color(tint.lightened(0.8), flash * 0.38))
		"window":
			alpha = 1.0 - fade * 0.80
			if revealed:
				for shard in range(13):
					var offset := Vector2.from_angle(shard * TAU / 13.0) * frame.size.x * local * 0.62
					var at := center + offset
					draw_colored_polygon(PackedVector2Array([at, at + Vector2(4, -10), at + Vector2(10, 5)]),
						Color("#bdeeff", fade * 0.72))
			else:
				draw_rect(frame.grow(4), Color("#bdeeff", fade * 0.45), false, 3)
		"portal":
			_draw_signature(cue, origin, frame, progress, tint)
			var zoom := 0.38 + ease(absf(local * 2.0 - 1.0), 0.62) * 0.62
			frame.size *= zoom
			frame.position = center - frame.size / 2.0
			alpha = minf(1, zoom * 1.4)
		_:
			flip_width = absf(cos(local * PI))
	if cue.kind == "leave":
		alpha *= 1.0 - progress
		if target.has_area() and target.size.x < 40:
			var exit_box := Rect2(target.get_center() - Vector2(17, 22), Vector2(34, 44))
			frame = Rect2(frame.position.lerp(exit_box.position, progress), frame.size.lerp(exit_box.size, progress))
	_draw_card_face(frame, texture, tint, alpha, unit_frame if cue.kind != "skin-takeover" else null, flip_width)


func _draw_rappel_replacement(frame: Rect2, motion: Dictionary, progress: float, tint: Color) -> void:
	var head := Vector2(frame.get_center().x, -maxf(28.0, size.y * 0.08))
	var landing := clampf(progress / rappel_impact_beat, 0.0, 1.0)
	var rope_length := frame.position.y - head.y
	var lift := minf(rope_length * 0.29, frame.size.y * 0.64)
	var sway := sin(landing * TAU * 1.45) * frame.size.x * (1.0 - landing) * 0.45
	var incoming := frame
	incoming.size *= lerpf(1.65, 1.0, landing)
	incoming.position += Vector2(sway - (incoming.size.x - frame.size.x) * 0.5, (landing - 1.0) * lift)
	if landing < 1.0:
		_draw_card_face(frame, motion.before_art, tint, 1.0, unit_frame)
	var tail := smoothstep(rappel_impact_beat, 1.0, progress)
	var line_end := incoming.position + Vector2(incoming.size.x * 0.5, 1.0) + Vector2(16.0, -80.0) * tail
	var rope_alpha := smoothstep(0.0, 0.09, landing) * (1.0 - tail)
	draw_line(head, line_end, Color(Color("#433629"), rope_alpha), 4.0, true)
	draw_line(head - Vector2.ONE, line_end - Vector2.ONE, Color(Color("#bba57d"), rope_alpha), 1.0, true)
	_draw_card_face(incoming, motion.after_art, tint, smoothstep(0.0, 0.09, landing), unit_frame)
	_draw_entry_dust(frame, progress, rappel_impact_beat, Color("#bba57d"))


func _draw_window_replacement(frame: Rect2, motion: Dictionary, progress: float, tint: Color) -> void:
	var arrival := smoothstep(window_break_beat, window_impact_beat, progress)
	var incoming := frame
	incoming.position += Vector2(frame.size.x * 0.44, -frame.size.y * 0.72) * (1.0 - arrival)
	if arrival < 1.0:
		_draw_card_face(frame, motion.before_art, tint, 1.0 - arrival, unit_frame)
	if progress >= window_break_beat and progress < 1.0:
		var phase := inverse_lerp(window_break_beat, 1.0, progress)
		var shards := 17 if quality == 2 else 11
		for index in range(shards):
			var heading := Vector2.from_angle(float(index) / shards * TAU)
			var at := frame.get_center() + heading * frame.size.x * (0.25 + phase * 0.85)
			var length := clampf(frame.size.x * 0.08, 3.0, 11.0) * (1.0 - phase)
			draw_colored_polygon(PackedVector2Array([at, at - heading * length + heading.orthogonal() * length,
				at - heading * length - heading.orthogonal() * length * 0.4]), Color("#bdeeff", (1.0 - phase) * 0.75))
	_draw_card_face(incoming, motion.after_art, tint, smoothstep(window_break_beat, window_break_beat + 0.10, progress), unit_frame)
	_draw_entry_dust(frame, progress, window_impact_beat, Color("#bdd9ed"))


func _draw_entry_dust(frame: Rect2, progress: float, beat: float, tint: Color) -> void:
	if progress <= beat:
		return
	var tail := inverse_lerp(beat, 1.0, progress)
	for index in range(7):
		var heading := Vector2.from_angle(-PI + PI * index / 6.0)
		var at := Vector2(frame.get_center().x, frame.end.y) + heading * frame.size.x * (0.14 + 0.56 * tail)
		draw_circle(at, lerpf(3.0, 8.0, tail), Color(tint, (1.0 - tail) * 0.32), true, -1.0, true)


func _draw_quality_impact(cue: Dictionary, origin: Rect2, bounds: Rect2, progress: float, tint: Color, visual_progress: float) -> void:
	if quality > 0:
		_draw_impact(cue, origin, bounds, progress, tint, visual_progress)
		return
	if not _draw_textured_effect(cue.get("visuals", []), origin, bounds, visual_progress):
		var strength := sin(progress * PI)
		if origin.has_area() and cue.kind in ["skill", "fx"] and origin.get_center().distance_to(bounds.get_center()) > 1.0:
			draw_line(origin.get_center(), bounds.get_center(), Color(tint, strength), 3.0, true)
		draw_rect(bounds.grow(-1), Color(tint, strength * 0.26))
	_draw_impact_label(cue, bounds.get_center(), progress, tint)


func _draw_impact(cue: Dictionary, origin: Rect2, bounds: Rect2, progress: float, tint: Color, effect_progress := -1.0) -> void:
	var center := bounds.get_center()
	var fade := 1.0 - progress
	var reach := minf(100, bounds.size.x * 0.65)
	var visuals: Array = cue.get("visuals", [])
	var authored := _draw_signature(cue, origin, bounds, progress if effect_progress < 0.0 else effect_progress, tint)
	if not authored and origin.has_area() and origin.get_center().distance_to(center) > 30 and not visuals.is_empty():
		var ray := origin.get_center().lerp(center, ease(minf(progress * 2.4, 1), 0.6))
		draw_line(origin.get_center(), ray, Color(tint, fade * 0.22), 13, true)
		draw_line(origin.get_center(), ray, Color(tint.lightened(0.45), fade * 0.88), 3, true)
	if authored:
		pass
	elif cue.kind in ["enter", "wake", "replace", "skill"]:
		var streaks := 10 if quality == 2 else 7
		for streak in range(streaks):
			var width := bounds.size.x * (streak + 1.0) / (streaks + 1.0)
			var bottom := bounds.end.y - progress * bounds.size.y
			var x := bounds.position.x + width
			var top := maxf(bounds.position.y, bottom - bounds.size.y * (0.25 + 0.1 * (streak % 3)))
			draw_line(Vector2(x, bottom), Vector2(x, top), Color(tint, fade * 0.65), 2 + float(streak % 3), true)
		draw_rect(bounds.grow(-3), Color(tint, fade * (0.1 + sin(PI * progress) * 0.20)))
	elif cue.kind in ["death", "leave", "defeat"]:
		draw_rect(bounds.grow(-3), Color(tint, fade * 0.46))
		var count := 18 if quality == 2 else 12
		for shard in range(count):
			var heading := Vector2.from_angle(float(shard) * TAU / float(count))
			var at := center + heading * reach * progress
			draw_line(at, at + heading * 12 * fade, Color(tint, fade), 2, true)
	else:
		for streak in range(7):
			var heading := Vector2.from_angle(float(streak) * TAU / 7.0 + 0.4)
			var offset := heading * reach * progress
			draw_line(center + offset, center + offset + heading * 9 * fade, Color(tint, fade), 2, true)
		draw_circle(center, maxf(1, reach * 0.52 * progress), Color(tint, fade * 0.23))
	_draw_impact_label(cue, center, progress, tint)


func _draw_impact_label(cue: Dictionary, center: Vector2, progress: float, tint: Color) -> void:
	var label := str(cue.get("label", ""))
	if cue.kind == "damage" and cue.has("value"):
		label = "−" + str(cue.value)
	elif cue.kind == "heal" and cue.has("value"):
		label = "+" + str(cue.value)
	if not label.is_empty():
		var font := ThemeDB.fallback_font
		var font_size := 27 if cue.kind in ["damage", "heal", "dice"] else 16
		var span := minf(240, font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x)
		var position := center - Vector2(span / 2, 14 + progress * 24)
		draw_string_outline(font, position, label, HORIZONTAL_ALIGNMENT_LEFT, span, font_size, 4, Color(Color("#0c1726"), 1.0 - progress))
		draw_string(font, position, label, HORIZONTAL_ALIGNMENT_LEFT, span, font_size, Color(tint.lightened(0.4), 1.0 - progress))


func _draw_signature(cue: Dictionary, origin: Rect2, bounds: Rect2, progress: float, tint: Color) -> bool:
	if _draw_textured_effect(cue.get("visuals", []), origin, bounds, progress):
		return true
	var styles := " ".join(PackedStringArray(cue.get("visuals", [])))
	var center := bounds.get_center()
	var fade := sin(PI * progress)
	var width := minf(bounds.size.x, bounds.size.y)
	var from := origin.get_center() if origin.has_area() else center - Vector2(0, width * 0.6)
	var direction := from.direction_to(center)
	var normal := direction.orthogonal()
	if "alternating-arrows" in styles:
		_draw_alternating_arrows(center, width, progress)
		return true
	if "sword-handoff" in styles or "shield-handoff" in styles:
		_draw_handoff(from, center, width, progress, "sword-handoff" in styles)
		return true
	if "crimson-cut" in styles:
		_draw_crimson_cut(center, width, progress)
		return true
	if "rising-cross-cuts" in styles:
		for index in range(2):
			var beat := 0.12 + 0.26 * index
			var phase := clampf((progress - beat) / 0.47, 0.0, 1.0)
			var blade := Vector2.from_angle(-0.88 if index == 0 else -2.25)
			var base := center - blade * width * 0.92 + Vector2(0, width * 0.14)
			var edge := base.lerp(center + blade * width * 0.99, smoothstep(0.0, 0.45, phase))
			var strength := sin(phase * PI)
			draw_line(base, edge, Color("#6a4edc", strength * 0.65), width * 0.17 * strength + 1.0, true)
			draw_line(base, edge, Color("#e8e1ff", strength), 2.2, true)
		return true
	if "quake-fissure" in styles:
		_draw_fissure(center, width, progress)
		return true
	if "judgement-lightning" in styles or "execution-lightning" in styles:
		var severe := "execution-lightning" in styles
		var glow := Color("#af69ff") if severe else Color("#62d5ff")
		for strike in range(3 if severe else 2):
			var beat := 0.20 + strike * 0.14
			var phase := (progress - beat) / 0.42
			if phase > 0.0 and phase < 1.0:
				var x := width * (float(strike) - 0.75) * 0.57
				_bolt(center + Vector2(x, -width * 1.9), center + Vector2(x * 0.27, 0), phase, glow)
		return true
	if "laser" in styles or "beam" in str(cue.get("defeatStyle", "")):
		var beam_end := from.lerp(center, minf(progress * 3.2, 1.0))
		draw_line(from, beam_end, Color(tint, fade * 0.24), 19 * fade + 1, true)
		draw_line(from, beam_end, Color(tint.lightened(0.32), fade), 6 * fade + 1, true)
		draw_line(from, beam_end, Color(Color.WHITE, fade), 1.4, true)
		return true
	if "lightning" in styles:
		_bolt(center - Vector2(width * 0.20, width * 1.12), center, progress, tint)
		_bolt(center - Vector2(-width * 0.26, width * 0.68), center, progress + 0.13, tint)
		return true
	if "fire" in styles or "ice" in styles or "poison" in styles or "water" in styles:
		_stream(from, center, width, progress, styles, tint)
		return true
	if "slash" in styles or "cut" in styles or "sword" in styles or "claw" in styles or "keen" in styles or cue.get("defeatStyle", "") in ["slash", "scythe"]:
		var cuts := 3 if "claw" in styles else (2 if "cross" in styles else 1)
		for index in range(cuts):
			var angle := -0.75 + index * 0.13
			if cuts == 2 and index == 1:
				angle = 0.62
			var axis := Vector2.from_angle(angle)
			var pivot := center + axis.orthogonal() * (index - (cuts - 1) / 2.0) * width * 0.13
			var left := pivot - axis * width * 0.61
			var right := left.lerp(pivot + axis * width * 0.66, minf(progress * 3.3, 1.0))
			draw_line(left, right, Color(tint, fade * 0.58), 8 * fade + 1.5, true)
			draw_line(left, right, Color(Color.WHITE, fade), 1.5, true)
		return true
	if "portal" in styles or cue.get("replacementAnimation", "") == "portal" or cue.get("defeatStyle", "") == "black-hole":
		var radius := width * (0.32 + fade * 0.24)
		draw_circle(center, radius, Color("#0c1327"))
		for arc in range(3):
			var offset := progress * TAU + float(arc) * TAU / 3.0
			draw_arc(center, radius - arc * 4.0, offset, offset + PI * 0.78, 42,
				Color(tint.lightened(arc * 0.12), fade), 2.5, true)
		return true
	if "blast" in styles or "hammer" in styles or "meteor" in styles or "fist" in styles:
		if "meteor" in styles and progress < 0.36:
			var stone := (center - Vector2(width * 0.55, width)).lerp(center, progress / 0.36)
			draw_line(stone - Vector2(width * 0.35, width * 0.6), stone, Color(tint, fade * 0.65), width * 0.11, true)
			draw_circle(stone, width * 0.09, tint.lightened(0.25), true, -1.0, true)
		else:
			draw_arc(center, maxf(2, width * progress * 0.66), 0.0, TAU, 48, Color(tint, fade), 4, true)
			for shard in range(13):
				var ray := Vector2.from_angle(shard * TAU / 13.0 + 0.11)
				var point := center + ray * width * progress * (0.42 + (shard % 4) * 0.10)
				draw_line(point, point + ray * width * 0.13 * fade, Color(tint.lightened(0.22), fade), 3, true)
		return true
	if "skill-rays" in styles or cue.kind == "skill":
		for index in range(12):
			var ray := Vector2.from_angle(index * TAU / 12.0 + progress * 0.42)
			var center_offset := ray * width * (0.12 + progress * 0.46)
			draw_line(center + center_offset, center + center_offset + ray * width * 0.23 * fade,
				Color(tint, fade * 0.9), 2, true)
		return true
	if "chain" in styles:
		for index in range(1, 10):
			var at := from.lerp(center, index / 10.0) + normal * (5.0 if index % 2 == 0 else -5.0)
			draw_arc(at, 6, 0, TAU, 16, Color(tint, fade), 2, true)
		return true
	return false


func _draw_effect_texture(id: String, center: Vector2, width: float, angle: float, alpha: float) -> void:
	if alpha <= 0.0:
		return
	var art: Texture2D = texture_for.call("fx-" + id)
	if not art:
		return
	var dimensions := Vector2(width, width / art.get_size().aspect())
	draw_set_transform(center, angle)
	draw_texture_rect(art, Rect2(-dimensions * 0.5, dimensions), false, Color(Color.WHITE, alpha))
	draw_set_transform(Vector2.ZERO)


func _draw_textured_effect(styles: Array, origin: Rect2, bounds: Rect2, progress: float) -> bool:
	if not texture_for.is_valid():
		return false
	var center := bounds.get_center()
	var width := maxf(34.0, minf(104.0, bounds.size.x * 0.72))
	if "fang-bite" in styles:
		var opacity := smoothstep(0.0, 0.13, progress) * (1.0 - smoothstep(0.49, 1.0, progress))
		var spread := lerpf(18.0, 14.0, minf(1.0, progress / 0.13))
		spread = lerpf(spread, -3.0, ease(clampf((progress - 0.13) / 0.18, 0.0, 1.0), 0.55))
		var angle := deg_to_rad(2.0) * (1.0 - smoothstep(0.13, 0.31, progress))
		var jaw_width := maxf(100.0, width * 1.65)
		_draw_effect_texture("fang-upper", center - Vector2(0, spread), jaw_width, -angle, opacity)
		_draw_effect_texture("fang-lower", center + Vector2(0, spread), jaw_width, angle, opacity)
		return true
	if "dagger-draw" in styles:
		var from := origin.get_center() if origin.has_area() else center + Vector2(-maxf(75.0, width * 1.21), 38.0)
		var fly := ease(minf(progress / dagger_flight_share, 1.0), 0.68)
		var local := maxf(0.0, (progress - dagger_flight_share) / (1.0 - dagger_flight_share))
		var rise := minf(68.0, 15.0 + absf(from.x - center.x) * 0.15)
		var landing := from.lerp(center, fly) - Vector2(0, sin(fly * PI) * rise)
		var pixels := clampf(width * 1.7, 104.0, 187.0) * lerpf(0.66, 1.0, fly)
		var opening := smoothstep(0.29, 0.79, local)
		var turn := lerpf(146.0, 180.0, smoothstep(0.0, 0.29, local))
		var fade := smoothstep(0.0, 0.05, progress)
		_draw_effect_texture("dagger-sheath", landing + pixels * Vector2(-0.43, 0.80) * opening,
			pixels, deg_to_rad(turn - 67.0 * opening), fade * (1.0 - smoothstep(0.53, 0.74, local)))
		_draw_effect_texture("dagger-knife", landing + pixels * Vector2(0.14, -0.17) * opening,
			pixels, deg_to_rad(lerpf(turn, 315.0, opening)), fade * (1.0 - smoothstep(0.89, 1.0, local)))
		return true
	var drift := "drift-heart" if "drift-heart" in styles else "drift-soul" if "drift-soul" in styles else ""
	if not drift.is_empty():
		var from := origin.get_center() if origin.has_area() else center + Vector2(-maxf(75.0, width), 24.0)
		var fly := smoothstep(0.0, 0.79, progress)
		var rise := minf(115.0, 30.0 + absf(from.x - center.x) * 0.17)
		var at := from.lerp(center, fly) - Vector2(0, sin(fly * PI) * rise)
		var opacity := smoothstep(0.0, 0.14, progress) * (1.0 - smoothstep(0.79, 1.0, progress))
		var pixels := clampf(width * (0.82 if drift == "drift-heart" else 1.01), 32.0, 92.0)
		var zoom := lerpf(0.57, 1.02, smoothstep(0.0, 0.39, progress)) * (1.0 - smoothstep(0.79, 1.0, progress) * 0.58)
		_draw_effect_texture(drift, at, pixels * zoom, sin(progress * TAU * 2.0) * 0.157, opacity)
		return true
	return false


func _draw_alternating_arrows(center: Vector2, width: float, progress: float) -> void:
	var opacity := smoothstep(0.0, 0.16, progress) * (1.0 - smoothstep(0.70, 1.0, progress))
	var radius := width * lerpf(0.40, 0.65, smoothstep(0.0, 0.30, progress))
	for index in range(2):
		var start := progress * TAU * 0.8 + index * PI
		var end := start + 2.45
		var color := Color("#f7f3ff") if index == 0 else Color("#34204e")
		draw_arc(center, radius, start, end, 30, Color("#c3a9ff", opacity * 0.55), width * 0.13, true)
		draw_arc(center, radius, start, end, 30, Color(color, opacity), width * 0.075, true)
		var tip := center + Vector2.from_angle(end) * radius
		var tangent := Vector2.from_angle(end + PI * 0.5)
		var base := tip - tangent * width * 0.16
		draw_colored_polygon(PackedVector2Array([tip + tangent * width * 0.06,
			base + tangent.orthogonal() * width * 0.10, base - tangent.orthogonal() * width * 0.10]), Color(color, opacity))


func _draw_handoff(origin: Vector2, target: Vector2, width: float, progress: float, sword: bool) -> void:
	var travel := smoothstep(0.05, 0.66, progress)
	var center := origin.lerp(target, travel) - Vector2(0, sin(travel * PI) * width * 0.42)
	var gold := Color("#fff1b1") if sword else Color("#bceeff")
	var alpha := smoothstep(0.0, 0.18, progress) * (1.0 - smoothstep(0.80, 1.0, progress))
	if progress < 0.68:
		draw_line(origin.lerp(center, 0.58), center, Color(gold, alpha * 0.47), width * 0.07, true)
	if sword:
		var top := center + Vector2(width * 0.28, -width * 0.32)
		var handle := center + Vector2(-width * 0.19, width * 0.22)
		var side := top.direction_to(handle).orthogonal() * width * 0.045
		draw_colored_polygon(PackedVector2Array([top, handle + side, handle - side]), Color(gold, alpha))
		draw_line(handle - side * 2.2, handle + side * 2.2, Color("#d1a96a", alpha), width * 0.04, true)
	else:
		var plate := PackedVector2Array([center + width * Vector2(0, -0.29), center + width * Vector2(0.23, -0.17),
			center + width * Vector2(0.19, 0.12), center + width * Vector2(0, 0.29),
			center + width * Vector2(-0.19, 0.12), center + width * Vector2(-0.23, -0.17)])
		draw_colored_polygon(plate, Color("#285e83", alpha))
		plate.append(plate[0])
		draw_polyline(plate, Color(gold, alpha), width * 0.035, true)
	if progress >= 0.64:
		var beat := smoothstep(0.64, 0.97, progress)
		draw_arc(target, width * lerpf(0.16, 0.60, beat), 0.0, TAU, 28, Color(gold, (1.0 - beat) * alpha), 2.0, true)


func _draw_crimson_cut(center: Vector2, width: float, progress: float) -> void:
	var strength := smoothstep(0.05, 0.23, progress) * (1.0 - smoothstep(0.30, 0.92, progress))
	var axis := Vector2.from_angle(-0.44)
	var side := axis.orthogonal() * width * 0.13 * strength
	var head := center + axis * width * 1.33
	var tail := center - axis * width * 1.27
	var tip := tail.lerp(head, smoothstep(0.08, 0.29, progress))
	var ridge := tail.lerp(tip, 0.63)
	draw_colored_polygon(PackedVector2Array([tail, ridge + side * 1.5, tip, ridge - side * 0.7]),
		Color("#b71941", 0.80 * strength))
	draw_line(tail, tip, Color("#ff5270", strength), 3.2, true)
	draw_line(ridge, tip, Color("#fff5ef", strength), 1.5, true)


func _draw_fissure(center: Vector2, width: float, progress: float) -> void:
	var opacity := smoothstep(0.06, 0.28, progress) * (1.0 - smoothstep(0.49, 1.0, progress))
	var growth := smoothstep(0.09, 0.45, progress)
	for direction: int in [-1, 1]:
		var line := PackedVector2Array([center])
		for segment in range(1, 7):
			var x := float(segment * direction) * width * 0.17
			var y := (cos(segment * 3.2) * 0.08 + segment * direction * 0.026) * width
			line.append(center + Vector2(x, y) * growth)
		draw_polyline(line, Color("#301b23", opacity * 0.83), width * 0.09 + 1.0, true)
		draw_polyline(line, Color("#ffb965", opacity), 1.8, true)
		for segment in [3, 5]:
			var branch := line[segment]
			var end := branch + Vector2(direction * width * 0.24, -width * 0.18) * growth
			draw_line(branch, end, Color("#e28a50", opacity * 0.8), 1.4, true)


func _bolt(origin: Vector2, target: Vector2, progress: float, tint: Color) -> void:
	var points := PackedVector2Array([origin])
	var normal := origin.direction_to(target).orthogonal()
	for index in range(1, 9):
		var fraction := index / 9.0
		points.append(origin.lerp(target, fraction) + normal * sin(index * 31.7 + floorf(progress * 18) * 9.0) * 16)
	points.append(target)
	var fade := clampf(1.0 - progress, 0, 1)
	draw_polyline(points, Color(tint, fade * 0.38), 9, true)
	draw_polyline(points, Color(tint.lightened(0.72), fade), 2, true)


func _stream(origin: Vector2, target: Vector2, width: float, progress: float, style: String, tint: Color) -> void:
	var direction := origin.direction_to(target)
	var normal := direction.orthogonal()
	var fade := sin(progress * PI)
	for index in range(38 if quality == 2 else 28):
		var fraction := fposmod(progress * 1.9 + index * 0.091, 1.0)
		var spread := width * (0.06 + fraction * 0.23)
		var offset := normal * sin(index * 19.3 + progress * 7.0) * spread
		var at := origin.lerp(target, fraction) + offset
		var opacity := fade * (0.48 - 0.24 * fraction)
		if "ice" in style or "hail" in style:
			draw_colored_polygon(PackedVector2Array([at + direction * 9, at + normal * 4, at - direction * 6, at - normal * 4]),
				Color(tint.lightened(0.56), opacity))
		elif "poison" in style:
			draw_circle(at, spread * 0.64, Color(tint, opacity * 0.5), true, -1.0, true)
		else:
			draw_circle(at, spread * 0.46, Color(tint, opacity), true, -1.0, true)
			draw_circle(at - direction * 3, spread * 0.20, Color(tint.lightened(0.63), opacity), true, -1.0, true)


func _draw_area(area: Dictionary, progress: float) -> void:
	var bounds: Rect2 = area.bounds
	if not bounds.has_area():
		return
	var tint := _tint({"kind": "area", "visuals": [area.style]})
	var fade := 1.0 - progress if area.phase == "finish" else 1.0
	var style: String = area.style
	if Stream.STRAIGHT.has(style) or Stream.JETS.has(style):
		Stream.paint(self, area, elapsed, duration, quality)
		return
	if quality == 0:
		draw_rect(bounds, Color(tint, sin(progress * PI) * 0.1))
		return
	var wave := bounds.position.x + bounds.size.x * progress
	if area.phase in ["hit", "paused"]:
		wave = area.impact.x
	draw_rect(bounds, Color(tint, 0.12 * fade))
	if "fire" in area.style or "water" in area.style or "poison" in area.style or "ice" in area.style or "hail" in area.style:
		var end := Vector2(wave, bounds.position.y + bounds.size.y * 0.7)
		_stream(bounds.position + Vector2(8, bounds.size.y * 0.65), end, minf(180, bounds.size.y * 0.9),
			clampf(progress, 0.06, 0.96), area.style, tint)
		return
	if "arrow" in area.style or "sword" in area.style or "meteor" in area.style:
		for index in range(14):
			var fraction := fposmod(progress * 1.8 + index * 0.091, 1)
			var point := bounds.position + Vector2(bounds.size.x * (index + 0.5) / 14.0, bounds.size.y * fraction)
			draw_line(point - Vector2(11, 34), point, Color(tint, sin(fraction * PI) * fade), 3, true)
		return
	for line in range(7):
		var x := clampf(wave - 6.0 * line, bounds.position.x, bounds.end.x)
		draw_line(Vector2(x, bounds.position.y), Vector2(x, bounds.end.y), Color(tint, 0.58 * fade / (line + 1)), 4.0, true)


func _tint(cue: Dictionary) -> Color:
	var style := " ".join(PackedStringArray(cue.get("visuals", [])))
	if "fire" in style or "meteor" in style or "blast" in style:
		return Color("#ff9a45")
	if "ice" in style or "water" in style:
		return Color("#7dbaff")
	if "poison" in style:
		return Color("#9fea6a")
	if "curse" in style or "dark" in style:
		return Color("#bf8bee")
	match str(cue.kind):
		"attack", "damage", "destroy", "death", "defeat": return Color("#ff767d")
		"heal": return Color("#8bf2b2")
		"guard", "wake", "skill": return Color("#ffcd82")
		_: return Color("#70e9ff")


func _frame(fill: Color, edge: Color, opacity: float) -> StyleBoxFlat:
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color(fill, opacity)
	frame.border_color = edge
	frame.set_border_width_all(2)
	frame.set_corner_radius_all(5)
	return frame
