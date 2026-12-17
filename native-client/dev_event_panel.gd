extends VBoxContainer

var game: Control
var data: Dictionary
var events: OptionButton
var seats: OptionButton
var targets: OptionButton
var amount: SpinBox
var execute: Button
var snapshot_text: TextEdit
var snapshot_toggle: CheckButton
var summary: Label
var choices: HFlowContainer
var tree: Tree
var details: RichTextLabel


func setup(controller: Control) -> void:
	game = controller
	var toolbar := HFlowContainer.new()
	add_child(toolbar)
	events = OptionButton.new()
	toolbar.add_child(events)
	seats = OptionButton.new()
	toolbar.add_child(seats)
	seats.add_item("玩家一")
	seats.add_item("玩家二")
	targets = OptionButton.new()
	toolbar.add_child(targets)
	amount = SpinBox.new()
	amount.min_value = 1
	amount.allow_greater = true
	amount.value = 4
	toolbar.add_child(amount)
	execute = _button(toolbar, "执行事件", _execute)
	execute.disabled = true
	events.item_selected.connect(func(_index: int) -> void: _targets())
	seats.item_selected.connect(func(_index: int) -> void: _targets())
	var snapshots := HFlowContainer.new()
	add_child(snapshots)
	var seed := SpinBox.new()
	seed.max_value = 4294967295.0
	seed.value = 32
	snapshots.add_child(seed)
	_button(snapshots, "按种子开新场面", func() -> void: _send({"operation": "reset", "seed": int(seed.value)}))
	_button(snapshots, "导出快照", func() -> void: _send({"operation": "export"}))
	_button(snapshots, "导入快照", func() -> void: _send({"operation": "import", "text": snapshot_text.text}))
	snapshot_toggle = CheckButton.new()
	snapshot_toggle.text = "快照文本"
	snapshots.add_child(snapshot_toggle)
	snapshot_text = TextEdit.new()
	snapshot_text.custom_minimum_size.y = 95
	snapshot_text.placeholder_text = "粘贴测试快照，或点击导出。"
	add_child(snapshot_text)
	snapshot_text.hide()
	snapshot_toggle.toggled.connect(func(visible: bool) -> void: snapshot_text.visible = visible)
	summary = game._label("", 14, game.TEXT)
	add_child(summary)
	choices = HFlowContainer.new()
	add_child(choices)
	var split := HSplitContainer.new()
	split.size_flags_vertical = SIZE_EXPAND_FILL
	add_child(split)
	tree = Tree.new()
	tree.hide_root = true
	tree.size_flags_horizontal = SIZE_EXPAND_FILL
	tree.custom_minimum_size.x = 280
	split.add_child(tree)
	details = RichTextLabel.new()
	details.size_flags_horizontal = SIZE_EXPAND_FILL
	details.selection_enabled = true
	split.add_child(details)
	tree.item_selected.connect(_inspect)
	game._send("/development/event-tester")


func receive(payload: Dictionary) -> void:
	data = payload
	if data.has("exported"):
		snapshot_text.text = data.exported
		snapshot_toggle.button_pressed = true
	var previous: Variant = events.get_selected_metadata()
	events.clear()
	for event: Dictionary in data.events:
		events.add_item(game._message_text(event.name))
		events.set_item_metadata(events.item_count - 1, event.id)
		if event.id == previous:
			events.select(events.item_count - 1)
	var totals := PackedStringArray(["第 %d 回合" % int(data.turn)])
	for id in ["p1", "p2"]:
		var player: Dictionary = data.players[id]
		totals.append("%s  ♥ %d  手牌 %d  牌堆 %d" % ["玩家一" if id == "p1" else "玩家二", player.health, player.hand, player.deck])
	summary.text = "    ".join(totals)
	game._clear(choices)
	if data.has("choice"):
		choices.add_child(game._label(data.choice.title, 14, game.GOLD))
		for option: Dictionary in data.choice.options:
			_button(choices, option.get("label", option.get("name", option.id)), _send.bind({"operation": "choose", "id": option.id}))
	_targets()
	_tree()


func _targets() -> void:
	var previous: Variant = targets.get_selected_metadata()
	targets.clear()
	var event: Variant = events.get_selected_metadata()
	var player := "p1" if seats.selected == 0 else "p2"
	var eligible: Array = data.get("players", {}).get(player, {}).get("targets", {}).get(event, [])
	for target: Dictionary in eligible:
		targets.add_item(target.name)
		targets.set_item_metadata(targets.item_count - 1, target.id)
		if target.id == previous:
			targets.select(targets.item_count - 1)
	amount.visible = event in ["RECEIVE_DAMAGE", "DEAL_DAMAGE", "HEAL"]
	execute.disabled = eligible.is_empty() or data.has("choice")


func _tree() -> void:
	tree.clear()
	var root := tree.create_item()
	var items: Dictionary
	var records: Array = data.records.duplicate()
	records.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return int(a.id) < int(b.id))
	var latest: TreeItem
	for record: Dictionary in records:
		var parent: TreeItem = items.get(record.parent, root)
		var branch := tree.create_item(parent)
		var event_names: Array = data.events.filter(func(event: Dictionary) -> bool: return event.id == record.type)
		var name: String = event_names[0].name if not event_names.is_empty() else record.type
		branch.set_text(0, "#%d  %s  ·  %s" % [record.id, name, record.status])
		branch.set_metadata(0, record)
		items[record.id] = branch
		if parent == root:
			latest = branch
	if latest:
		latest.select(0)
		tree.scroll_to_item(latest)
		_inspect()


func _inspect() -> void:
	var selected := tree.get_selected()
	if selected == null:
		return
	var record: Dictionary = selected.get_metadata(0)
	var lines := PackedStringArray([
		"来源 %s  ·  目标 %s" % [record.source, " / ".join(PackedStringArray(record.targets))],
		"阶段 %s  ·  状态 %s" % [record.stage, record.status],
	])
	if record.has("original"):
		lines.append("原始 %s → 待结算 %s → 实际 %s" % [record.original, record.get("pending", "—"), record.get("actual", "—")])
	if record.has("result"):
		lines.append("结算结果  " + JSON.stringify(record.result))
	for hit: Dictionary in record.damage:
		lines.append("伤害 #%d  ·  %s  ·  生命 %s → %s" % [hit.eventId, hit.targetId, hit.healthBefore, hit.healthAfterDamage])
	for trace: Dictionary in data.trace:
		if trace.eventId == record.id:
			lines.append("%s  ·  %s  ·  %s" % [trace.kind, trace.stage, trace.get("position", "")])
	details.text = "\n".join(lines)


func _execute() -> void:
	if not execute.disabled:
		_send({"operation": "event", "type": events.get_selected_metadata(), "playerId": "p1" if seats.selected == 0 else "p2",
			"targetId": targets.get_selected_metadata(), "amount": int(amount.value)})


func _send(payload: Dictionary) -> void:
	payload.revision = int(data.get("revision", -1))
	game._send("/development/event-tester", HTTPClient.METHOD_POST, payload)


func _button(parent: Container, title: String, action: Callable) -> Button:
	var button: Button = game._button(title)
	button.pressed.connect(action)
	parent.add_child(button)
	return button
