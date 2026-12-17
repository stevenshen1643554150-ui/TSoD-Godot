extends Control

var game: Control
var step: Dictionary
var focus := Rect2()
var active_for := 0.0
var bubble: PanelContainer
var text: Label
var title: Label
var previous: Button
var forward: Button
var rules: Button
var collapse: Button
var collapsed := false


func setup(controller: Control) -> void:
	game = controller
	mouse_filter = MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	bubble = PanelContainer.new()
	bubble.add_theme_stylebox_override("panel", game._style(Color("#0c192cf8"), game.GOLD, 7, 2, 12))
	game._dress_window(bubble)
	add_child(bubble)
	var box := VBoxContainer.new()
	bubble.add_child(box)
	title = game._label("", 18, game.GOLD)
	box.add_child(title)
	text = game._label("", 15, game.TEXT)
	text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(text)
	var actions := HBoxContainer.new()
	actions.alignment = BoxContainer.ALIGNMENT_END
	box.add_child(actions)
	previous = game._button("上一步")
	previous.pressed.connect(navigate.bind(-1))
	actions.add_child(previous)
	forward = game._button("下一步")
	forward.pressed.connect(navigate.bind(1))
	actions.add_child(forward)
	rules = game._button("规则练习")
	rules.pressed.connect(game._open_offline_menu.bind("rules"))
	actions.add_child(rules)
	collapse = game._button("收起提示")
	collapse.pressed.connect(func() -> void:
		collapsed = not collapsed
		text.visible = not collapsed
		collapse.text = "展开提示" if collapsed else "收起提示")
	actions.add_child(collapse)
	hide()
	set_process(false)


func show_step(next: Dictionary) -> void:
	step = next
	visible = not step.is_empty()
	set_process(visible)
	if not visible:
		return
	active_for = 0.0
	var free: bool = step.get("free", false)
	title.text = step.title if free else "%s · %d/%d" % [step.title, int(step.index) + 1, int(step.total)]
	text.text = step.text
	text.visible = not free or not collapsed
	previous.visible = not free
	previous.disabled = step.get("index", 0) <= 0
	forward.visible = not free and (not step.has("action") or step.get("reviewing", false))
	rules.visible = free
	collapse.visible = free


func navigate(direction: int) -> void:
	if visible and not game.waiting:
		game._send("/tutorial/navigate", HTTPClient.METHOD_POST,
			{"revision": game.snapshot.revision, "direction": direction})


func _process(delta: float) -> void:
	active_for += delta
	var object: Control
	if step.has("action") and not step.get("reviewing", false):
		var move: Dictionary = step.action
		var id: String = move.get("unitId", move.get("cardId", ""))
		if move.type == "SWAP":
			id = game.snapshot.handSeat + ":lane:" + str(move.lane)
		object = game.anchors.get(id)
		if move.type == "END_TURN":
			object = game.options.find_child("EndTurnAction", true, false)
	if not is_instance_valid(object):
		match step.get("focus", ""):
			"life": object = game.anchors.get("p2:life")
			"lanes": object = game.enemy.find_child("CardLanes", true, false)
			"piles": object = game.anchors.get("p2:deck")
			"turn": object = game.headline
			"hand": object = game.hand
			"resources": object = game.anchors.get("p1:energy")
			"keywords": object = game.keywords_button
	focus = object.get_global_rect().grow(5.0) if is_instance_valid(object) else Rect2()
	var width := minf(442.0, size.x - 26)
	bubble.size = Vector2(width, bubble.get_combined_minimum_size().y)
	var x := clampf((focus.get_center().x if focus.has_area() else size.x * 0.5) - width * 0.5, 12, size.x - width - 12)
	var y := focus.end.y + 21 if focus.has_area() else size.y * 0.32
	if step.get("free", false):
		x = 14
		y = size.y - bubble.size.y - 14
	if y + bubble.size.y > size.y - 12:
		y = focus.position.y - bubble.size.y - 25
	if step.has("action") and not step.get("reviewing", false):
		var action_area: Rect2 = game.options.get_global_rect()
		if action_area.size.x > 0 and Rect2(Vector2(x, y), bubble.size).intersects(action_area):
			x = maxf(12, action_area.position.x - width - 16)
	bubble.position = Vector2(x, clampf(y, 12, maxf(12, size.y - bubble.size.y - 12)))
	queue_redraw()


func _draw() -> void:
	if step.get("free", false):
		return
	var shade := Color("#07101cd9")
	if not focus.has_area():
		draw_rect(Rect2(Vector2.ZERO, size), shade)
		return
	var edges := focus.intersection(Rect2(Vector2.ZERO, size))
	draw_rect(Rect2(0, 0, size.x, edges.position.y), shade)
	draw_rect(Rect2(0, edges.end.y, size.x, size.y - edges.end.y), shade)
	draw_rect(Rect2(0, edges.position.y, edges.position.x, edges.size.y), shade)
	draw_rect(Rect2(edges.end.x, edges.position.y, size.x - edges.end.x, edges.size.y), shade)
	draw_rect(edges, Color("#f0ce84"), false, 2.0)
	if step.has("action") and not step.get("reviewing", false):
		var tip := Vector2(edges.get_center().x, edges.position.y - 3 - (sin(active_for * 6.0) + 1.0) * 4.0)
		draw_colored_polygon(PackedVector2Array([tip, tip + Vector2(-9, -15), tip + Vector2(9, -15)]), Color("#ffde93"))
