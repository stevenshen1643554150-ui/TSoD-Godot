extends RefCounted


static func landing(attacker: Rect2, target: Rect2, aim: Vector2) -> Dictionary:
	var center := target.get_center()
	var approach := aim - center
	if approach.length_squared() < 1.0:
		approach = attacker.get_center() - center
	if approach.is_zero_approx():
		approach = Vector2.DOWN
	var horizontal := target.size.x * 0.5 / absf(approach.x) if not is_zero_approx(approach.x) else INF
	var vertical := target.size.y * 0.5 / absf(approach.y) if not is_zero_approx(approach.y) else INF
	var contact := center + approach * minf(horizontal, vertical)
	var half := attacker.size * 0.5
	var edge := Vector2(signf(approach.x) * half.x, clampf(approach.y / absf(approach.x) * half.x, -half.y, half.y)) if horizontal <= vertical else (
		Vector2(clampf(approach.x / absf(approach.y) * half.y, -half.x, half.x), signf(approach.y) * half.y))
	return {"rect": Rect2(contact + edge - half, attacker.size), "point": contact, "direction": -approach.normalized()}


static func approach(start: Rect2, contact: Rect2, direction: Vector2, tick: float, impact: float, event_id: int,
		waypoint: Variant = null) -> Dictionary:
	if tick >= impact:
		var since := (tick - impact) / maxf(0.001, 1.0 - impact)
		var ease_out := Vector4(0.0, 0.0, 0.58, 1.0)
		var settle := css_ease(since / 0.42, ease_out) if since < 0.42 else (
			1.0 - css_ease((since - 0.42) / 0.58, ease_out))
		return {"rect": Rect2(contact.position - direction * settle * 5.0, contact.size), "rotation": 0.0}
	var travel := tick / maxf(0.001, impact)
	var from := start.get_center()
	var to := contact.get_center()
	if waypoint is Vector2:
		var control: Vector2 = 2.0 * waypoint - (from + to) / 2.0
		var samples := PackedFloat32Array([0.0, 0.17, 0.33, 0.5, 0.67, 0.83, 1.0])
		var index := 0
		while index < samples.size() - 2 and travel > samples[index + 1]:
			index += 1
		var first := samples[index]
		var last := samples[index + 1]
		var amount := inverse_lerp(first, last, travel)
		var first_center := from.lerp(control, first).lerp(control.lerp(to, first), first)
		var last_center := from.lerp(control, last).lerp(control.lerp(to, last), last)
		var center := first_center.lerp(last_center, amount)
		var dimensions := start.size * lerpf(1.0 + 0.12 * first * (1.0 - first), 1.0 + 0.12 * last * (1.0 - last), amount)
		return {"rect": Rect2(center - dimensions * 0.5, dimensions), "rotation": 0.0}
	var range_px := from.distance_to(to)
	var heading := from.direction_to(to)
	var roll := ((event_id * 2654435761) & 0xffffffff) % 12
	var hook := (1.0 if roll % 2 == 0 else -1.0) * minf(54.0, 18.0 + range_px * 0.19) if range_px > 20.0 and roll < 7 else 0.0
	var tilt := signf(hook) * 11.0 if not is_zero_approx(hook) else heading.x * 6.0
	var keys := [Vector4(0.0, 0.0, 0.0, 1.0), Vector4(0.21, 0.74, 0.78, 1.035),
		Vector4(0.61, 1.0, 1.0, 1.075), Vector4(1.0, 0.0, 0.0, 1.0)]
	var cuts := [0.0, 0.29, 0.64, 1.0]
	var index := 0 if travel < cuts[1] else (1 if travel < cuts[2] else 2)
	var curve := Vector4(0.42, 0.0, 1.0, 1.0) if index < 2 else Vector4(0.30, 0.58, 0.35, 1.0)
	var key := (keys[index] as Vector4).lerp(keys[index + 1], css_ease(inverse_lerp(cuts[index], cuts[index + 1], travel), curve))
	var center := from.lerp(to, key.x) + Vector2(-heading.y, heading.x) * hook * key.y
	var dimensions := start.size * key.w
	return {"rect": Rect2(center - dimensions * 0.5, dimensions), "rotation": deg_to_rad(tilt * key.z)}


static func backstep(released_at: Vector2, edge: Dictionary) -> Vector2:
	var delta: Vector2 = edge.rect.get_center() - released_at
	var projected: float = delta.dot(edge.direction)
	var retreat: Vector2 = delta.normalized() if projected >= 1.0 else edge.direction
	return -retreat * (32.0 + maxf(0.0, -projected))


static func css_ease(x: float, curve: Vector4) -> float:
	if x <= 0.0 or x >= 1.0:
		return clampf(x, 0.0, 1.0)
	var from := Vector2.ZERO
	var to := Vector2.ONE
	var first := Vector2(curve.x, curve.y)
	var second := Vector2(curve.z, curve.w)
	var lower := 0.0
	var upper := 1.0
	var point := Vector2.ZERO
	for _i in range(16):
		var middle := (lower + upper) * 0.5
		point = from.bezier_interpolate(first, second, to, middle)
		if point.x < x:
			lower = middle
		else:
			upper = middle
	return point.y
