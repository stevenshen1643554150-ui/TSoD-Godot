extends VBoxContainer

signal changed
signal delayed_requested(card: String, caster: String, target: String)

const LANES := {"left": "左路", "middle": "中路", "right": "右路"}
const ZONES := {"hand": "手牌", "deck": "牌堆", "discard": "弃牌堆", "ciphers": "场上密文",
	"destroyed": "已销毁", "removed": "移出对局区"}
const STATUS := {"NOT_DEPLOYED": "未入场", "ALIVE": "已入场", "DORMANT": "休眠"}
const TYPES := {"audio": "音轨", "image": "影像", "cipher": "密文", "plugin": "插件"}
const BURDENS := {"PLAY_CARD": "出牌负担", "ATTACK": "攻击负担", "SWAP": "换位负担", "ENTER": "入场负担"}
const COUNTERS := {"audio": "使用音轨", "image": "使用影像", "cipher": "使用密文", "plugin": "使用插件",
	"attack": "攻击", "swap": "换位", "enter": "入场", "earlyWake": "提前唤醒", "draw": "抽牌",
	"discard": "弃牌", "destroy": "销毁牌", "dismantle": "摧毁牌"}

var game: Control
var scene: Dictionary
var catalogue: Dictionary
var cards_by_id: Dictionary
var writable := false
var seat := "p1"
var section := "player"
var zone := "hand"
var advanced_open := false
var counter_pack := "classic"
var delayed_card := ""
var delayed_caster := "p1"
var delayed_target := ""
var body: VBoxContainer
var sections: HFlowContainer
var scroll: ScrollContainer


func setup(controller: Control) -> void:
	game = controller
	sections = HFlowContainer.new()
	add_child(sections)
	body = VBoxContainer.new()
	body.add_theme_constant_override("separation", 10)
	scroll = game._scroll(self, body)


func load_scene(next: Dictionary, definitions: Dictionary, editable: bool) -> void:
	scene = next
	catalogue = definitions
	writable = editable
	cards_by_id.clear()
	for card: Dictionary in catalogue.get("cards", []):
		cards_by_id[card.id] = card
	_render()


func _render() -> void:
	game._clear(sections)
	game._clear(body)
	if scene.get("players", {}).get(seat, {}).is_empty():
		_label(body, "选择包含谜题场面的关卡。", 14)
		return
	_pick(sections, {"p1": "己方", "p2": "敌方"}, seat, func(value: String) -> void:
		seat = value
		_open_section(section))
	_pick(sections, {"player": "牌手", "left": "左路随从", "middle": "中路随从", "right": "右路随从",
		"zones": "游戏牌区域", "image": "场上影像", "dice": "骰点概率", "counters": "对局计数",
		"delayed": "延时效果"}, section, _open_section)
	var player: Dictionary = scene.players[seat]
	match section:
		"player": _player(player)
		"zones": _zones(player)
		"image": _image(player)
		"dice": _dice(player)
		"counters": _counters(player)
		"delayed": _delayed()
		_: _unit(player)


func _open_section(value: String) -> void:
	section = value
	_render()
	scroll.set_deferred("scroll_vertical", 0)


func _player(player: Dictionary) -> void:
	_label(body, "牌手起始属性", 19)
	var fields := _flow(body)
	var round_number := int(scene.get("round", (int(scene.turn) + 1) / 2))
	_number(fields, "轮数", round_number, 1, 0,
		func(value: int) -> void: _round(value, scene.get("firstSeat", "p1")))
	var first := _flow(body)
	_label(first, "先手牌手")
	var first_picker := _pick(first, {"p1": "己方", "p2": "敌方"}, scene.get("firstSeat", "p1"),
		func(value: String) -> void: _round(int(scene.get("round", round_number)), value))
	first_picker.disabled = not writable
	var health: SpinBox = _number(fields, "生命值", int(player.health), 1, int(player.maxHealth), _value.bind(player, "health"))
	health.name = "PlayerHealth"
	_number(fields, "生命上限", int(player.maxHealth), 1, 0, func(value: int) -> void:
		player.maxHealth = value
		player.health = mini(int(player.health), value)
		health.max_value = value
		health.set_value_no_signal(player.health)
		changed.emit())
	for field in [["energy", "当前能量", 0], ["energyCap", "能量上限", 0], ["energyLimit", "自然能量上限", 7],
			["extraTurns", "剩余额外回合", 0], ["cardDamageBonus", "永久卡牌伤害增益", 0]]:
		var number := _number(fields, field[1], int(player.get(field[0], field[2])), 0, 0, _value.bind(player, field[0]))
		number.name = field[0]
	var limit: int = catalogue.get("handLimit", 7)
	_number(fields, "手牌上限", int(player.get("handLimit", limit)), 1, limit, _value.bind(player, "handLimit"))
	_label(body, "起始负担", 17)
	var burden := _flow(body)
	for id: String in BURDENS:
		_number(burden, BURDENS[id], int(player.burden[id]), 0, 0, _value.bind(player.burden, id))


func _round(number: int, first: String) -> void:
	scene.round = number
	scene.firstSeat = first
	scene.players.p1.ownTurns = number
	scene.players.p2.ownTurns = number if first == "p2" else number - 1
	changed.emit()


func _dice(player: Dictionary) -> void:
	_label(body, "骰点概率", 19)
	var toolbar := _flow(body)
	var sides := int(player.get("diceSize", 6))
	_pick(toolbar, {"6": "6 面骰", "8": "8 面骰", "12": "12 面骰", "20": "20 面骰"}, str(sides), func(value: String) -> void:
		_value(int(value), player, "diceSize")
		_render()).disabled = not writable
	_button(toolbar, "恢复均分", func() -> void:
		player.erase("diceWeights")
		changed.emit()
		_render())
	_label(body, "修改一个点数后，其余点数按原比例调整。")
	var saved: Array = player.get("diceWeights", [])
	var weights: Array[float] = []
	for index in range(sides):
		weights.append(float(saved[index]) if index < saved.size() else 1.0)
	if _sum(weights) <= 0.0:
		weights.fill(1.0)
	var group := _flow(body)
	var inputs: Array[SpinBox] = []
	for index in range(sides):
		var column := VBoxContainer.new()
		column.custom_minimum_size.x = 100
		group.add_child(column)
		_label(column, "%d 点（%%）" % (index + 1))
		var input := SpinBox.new()
		input.name = "DieFace%d" % (index + 1)
		input.step = 0.01
		input.max_value = 100
		input.editable = writable
		input.set_value_no_signal(100.0 * weights[index] / _sum(weights))
		column.add_child(input)
		inputs.append(input)
		input.value_changed.connect(func(value: float) -> void:
			var total := _sum(weights)
			var others := total - weights[index]
			var target := total * value / 100.0
			for i in range(sides):
				if i != index:
					weights[i] = (total - target) * (weights[i] / others if others > 0 else 1.0 / (sides - 1))
			weights[index] = target
			for i in range(sides):
				inputs[i].set_value_no_signal(100.0 * weights[i] / total)
			_value(Array(weights) + saved.slice(sides), player, "diceWeights"))


func _sum(values: Array) -> float:
	var total := 0.0
	for value: float in values:
		total += value
	return total


func _counters(player: Dictionary) -> void:
	_label(body, "各卡包用牌次数 · 本局", 18)
	_pick(body, catalogue.get("packs", {}), counter_pack, func(value: String) -> void:
		counter_pack = value
		_render())
	var usage: Dictionary = player.get("priorCardUsage", {})
	var categories: Dictionary = usage.get("byType", {})
	var group := _flow(body)
	for id: String in TYPES:
		var selected: Dictionary = categories.get(counter_pack, {})
		var minimum: int = _plugin_ids(usage).size() if counter_pack == "wulin" and id == "plugin" else 0
		var count := _number(group, TYPES[id], int(selected.get(id, 0)), minimum, 0, _pack_counter.bind(player, usage, counter_pack, id))
		count.name = "PackUsage" + id
	if counter_pack == "wulin":
		var plugins := _flow(body)
		var selected := _plugin_ids(usage)
		for family: Dictionary in catalogue.get("plugins", []):
			var toggle := CheckBox.new()
			toggle.text = family.name
			toggle.button_pressed = family.id in selected
			toggle.disabled = not writable
			plugins.add_child(toggle)
			toggle.toggled.connect(func(enabled: bool) -> void:
				if enabled:
					selected.append(family.id)
				else:
					selected.erase(family.id)
				usage.wulinPlugins = selected.duplicate()
				var used: int = usage.get("byType", {}).get("wulin", {}).get("plugin", 0)
				_pack_counter(maxi(used, selected.size()), player, usage, "wulin", "plugin"))
	_label(body, "其他对局计数", 18)
	var counters: Dictionary = player.get("priorMatchCounters", {})
	var period: Dictionary = counters.get("turn", {})
	var turn_values: Dictionary = period.get("values", {}) if int(period.get("index", -1)) == int(scene.turn) else {}
	var match_values: Dictionary = counters.get("match", {})
	for id: String in COUNTERS:
		var count_turn: int = turn_values.get(id, 0)
		var known := _known_usage(categories, id)
		var row := _flow(body)
		var turn_field := _number(row, "%s · 本回合" % COUNTERS[id], count_turn, 0, 0, func(value: int) -> void:
			if TYPES.has(id):
				player.cardsUsedThisTurn = maxi(0, int(player.get("cardsUsedThisTurn", 0)) - int(turn_values.get(id, 0))) + value
			turn_values[id] = value
			match_values[id] = maxi(int(match_values.get(id, 0)), value - known)
			_value({"match": match_values, "turn": {"index": scene.turn, "values": turn_values}}, player, "priorMatchCounters")
			_refresh_scroll())
		turn_field.name = "CounterTurn" + id
		_number(row, "%s · 本局" % COUNTERS[id], maxi(count_turn, int(match_values.get(id, 0)) + known),
			maxi(count_turn, known), 0, func(value: int) -> void:
				match_values[id] = value - known
				counters.match = match_values
				_value(counters, player, "priorMatchCounters"))


func _pack_counter(value: int, player: Dictionary, usage: Dictionary, pack: String, kind: String) -> void:
	var categories: Dictionary = usage.get("byType", {})
	var counts: Dictionary = categories.get(pack, {})
	var packs: Dictionary = usage.get("packs", {})
	var total := maxi(int(packs.get(pack, 0)), int(_sum(counts.values())))
	packs[pack] = total - int(counts.get(kind, 0)) + value
	counts[kind] = value
	categories[pack] = counts
	usage.packs = packs
	usage.byType = categories
	_value(usage, player, "priorCardUsage")
	_refresh_scroll()


func _known_usage(categories: Dictionary, kind: String) -> int:
	var known := 0
	for counts: Dictionary in categories.values():
		known += int(counts.get(kind, 0))
	return known


func _plugin_ids(usage: Dictionary) -> Array:
	var selected := []
	for plugin: Dictionary in catalogue.get("plugins", []):
		if plugin.ids.any(func(id: String) -> bool: return id in usage.get("wulinPlugins", [])):
			selected.append(plugin.id)
	return selected


func _delayed() -> void:
	_label(body, "延时卡牌效果", 19)
	var presets: Dictionary = catalogue.get("delayed", {})
	var options := {"": "选择卡牌"}
	for id: String in presets:
		options[id] = _card_name(id)
	var row := _flow(body)
	_pick(row, options, delayed_card, func(id: String) -> void:
		delayed_card = id
		delayed_target = ""
		_refresh_scroll()).disabled = not writable
	_pick(row, {"p1": "使用方 · 己方", "p2": "使用方 · 敌方"}, delayed_caster, func(id: String) -> void:
		delayed_caster = id
		delayed_target = ""
		_refresh_scroll()).disabled = not writable
	var current: Dictionary = presets.get(delayed_card, {})
	var target_kind: String = current.get("target", "")
	var input: String = current.get("input", "")
	var button := _button(row, "添加延时效果", func() -> void:
		if not game.waiting:
			delayed_requested.emit(delayed_card, delayed_caster, delayed_target))
	var blocked: bool = delayed_card == "capital-12" and delayed_caster != scene.active
	button.disabled = not writable or delayed_card.is_empty() or blocked or (
		(not target_kind.is_empty() or not input.is_empty()) and delayed_target.is_empty())
	if not target_kind.is_empty() or input == "command":
		var targets := {"": "选择目标"}
		if input == "command":
			targets.merge({"ATTACK": "攻击", "SWAP": "换位", "PLAY_CARD": "出牌"})
		else:
			for id in ["p1", "p2"]:
				if (target_kind == "alliedUnit" and id != delayed_caster) or (target_kind == "enemyUnit" and id == delayed_caster):
					continue
				for unit: Dictionary in scene.players[id].units:
					targets[unit.id] = _target_name(unit.id)
		var picker := _pick(row, targets, delayed_target, func(id: String) -> void:
			delayed_target = id
			button.disabled = not writable or blocked or id.is_empty())
		picker.disabled = not writable
		row.move_child(button, -1)
	elif input == "energy":
		if delayed_target.is_empty():
			delayed_target = "0"
		_number(row, "额外能量", int(delayed_target), 0, 0, func(value: int) -> void: delayed_target = str(value))
		button.disabled = not writable or blocked
		row.move_child(button, -1)
	if blocked:
		_label(body, "熔断须由当前回合的牌手使用。")
	elif not current.is_empty():
		_label(body, current.timing)
	for id in ["turnEndEffects", "timedEffects", "challengeDelayedSetup"]:
		var entries: Array = scene.get(id, [])
		for index in range(entries.size()):
			var entry: Dictionary = entries[index]
			var definition: String = entry.get("definitionId", entry.get("origin", {}).get("definitionId", ""))
			var caster: String = entry.get("caster", entry.get("playerId", ""))
			if definition == "capital-9" and id != "challengeDelayedSetup":
				caster = "p2" if caster == "p1" else "p1"
			var item := _flow(body)
			var description := "%s · 使用方 %s" % [_card_name(definition), _target_name(caster)]
			if entry.has("targetId"):
				description += " · " + _target_name(entry.targetId)
			var timing: Dictionary = presets.get(definition, {})
			if timing.has("timing"):
				description += " · " + timing.timing
			_label(item, description)
			_button(item, "移除", func() -> void:
				if not game.waiting:
					entries.remove_at(index)
					changed.emit()
					_refresh_scroll())


func apply_delayed(effects: Dictionary) -> void:
	scene.merge(effects, true)
	changed.emit()
	_refresh_scroll()


func _card_name(id: String) -> String:
	return cards_by_id.get(id, {}).get("name", id)


func _target_name(id: String) -> String:
	var names := {"p1": "己方", "p2": "敌方"}
	if names.has(id):
		return names[id]
	for owner: String in names:
		for unit: Dictionary in scene.players[owner].units:
			if unit.id == id:
				for item: Dictionary in catalogue.get("units", []):
					if item.id == unit.definitionId:
						return "%s · %s · %s" % [names[owner], LANES[unit.lane], item.name]
	return id


func _unit(player: Dictionary) -> void:
	var unit_id: String = player.slots.get(section, "")
	var slots: Array = player.units
	var index := slots.find_custom(func(item: Dictionary) -> bool: return item.id == unit_id)
	if index < 0:
		_label(body, "这个槽位没有有效的随从。")
		return
	var unit: Dictionary = slots[index]
	var controls := _flow(body)
	_art(controls, unit.definitionId)
	var swaps := VBoxContainer.new()
	controls.add_child(swaps)
	for lane: String in LANES:
		if lane != section:
			_button(swaps, "与%s换位" % LANES[lane], _swap.bind(player, section, lane))
	var units: Dictionary
	for entry: Dictionary in catalogue.get("units", []):
		units[entry.id] = "%s · %s" % [entry.name, entry.pack] if entry.get("pack") else entry.name
	var selector := _pick(body, units, unit.definitionId, _replace_unit.bind(slots, index))
	selector.name = "StartingUnit"
	selector.disabled = not writable
	_pick(body, STATUS, unit.status, func(status: String) -> void:
		_set_status(unit, status)
		changed.emit()
		_render()).disabled = not writable
	var stats := _flow(body)
	if unit.has("infiniteAttack"):
		_pick(stats, {"infinite": "攻击力 ∞", "zero": "攻击力 0"}, unit.infiniteAttack,
			func(value: String) -> void: _value(value, unit, "infiniteAttack")).disabled = not writable
	else:
		_number(stats, "攻击力", _unit_attack(unit), -999999, 0, _adjust_attack.bind(unit))
	var min_health := 1 if unit.status == "ALIVE" else 0
	if unit.get("infiniteHealth", false):
		_label(stats, "生命值 %s  ·  生命上限 ∞" % ("∞" if unit.currentHealth > 0 else "0"))
	else:
		var max_health := _unit_max(unit)
		var health := _number(stats, "生命值", int(unit.currentHealth), 1 if min_health else -999999, max_health,
			_value.bind(unit, "currentHealth"))
		health.name = "UnitHealth"
		health.allow_greater = false
		var limit := _number(stats, "生命上限", max_health, min_health, 0, func(value: int) -> void:
			unit.permanentHealthModifier += value - _unit_max(unit)
			unit.currentHealth = mini(int(unit.currentHealth), value)
			health.max_value = value
			health.set_value_no_signal(unit.currentHealth)
			changed.emit())
		limit.name = "UnitMaxHealth"
	_label(body, "状态与插件", 17)
	var counters := _flow(body)
	for field in [["baseSleep", "基础休眠"], ["sleep", "剩余休眠"], ["stun", "眩晕层数"], ["attacks", "已攻击次数"]]:
		_number(counters, field[1], int(unit[field[0]]), 0, 0, _value.bind(unit, field[0]))
	if unit.get("marks") is Dictionary:
		_number(counters, "印记数", int(unit.marks.count), 0, 0, _value.bind(unit.marks, "count"))
	_plugin(unit)
	_advanced_stats(unit)


func _advanced_stats(unit: Dictionary) -> void:
	var toggle := CheckButton.new()
	toggle.text = "进阶属性"
	toggle.set_pressed_no_signal(advanced_open)
	body.add_child(toggle)
	var fields := _flow(body)
	fields.visible = advanced_open
	toggle.toggled.connect(func(enabled: bool) -> void:
		advanced_open = enabled
		fields.visible = enabled)
	if not unit.has("infiniteAttack"):
		_number(fields, "原攻击力", int(unit.baseAttack + unit.permanentAttackModifier), -999999, 0,
			func(value: int) -> void: _advanced_value(unit, "permanentAttackModifier", value - int(unit.baseAttack)))
		_number(fields, "临时攻击力", int(unit.temporaryAttackModifier), -999999, 0,
			func(value: int) -> void: _advanced_value(unit, "temporaryAttackModifier", value))
	if not unit.get("infiniteHealth", false):
		var original := maxi(int(unit.baseMaxHealth + unit.permanentHealthModifier), int(unit.get("healthRecord", -999999)))
		var minimum := 1 if unit.status == "ALIVE" else 0
		_number(fields, "原生命值", original, original + minimum - _unit_max(unit), 0, func(value: int) -> void:
			if unit.has("healthRecord"):
				unit.healthRecord = value
			_advanced_value(unit, "permanentHealthModifier", int(unit.permanentHealthModifier) + value - original))
		_number(fields, "临时生命值", int(unit.temporaryHealthModifier), int(unit.temporaryHealthModifier) + minimum - _unit_max(unit),
			0, func(value: int) -> void: _advanced_value(unit, "temporaryHealthModifier", value))


func _advanced_value(unit: Dictionary, key: String, value: int) -> void:
	unit[key] = value
	if not unit.get("infiniteHealth", false):
		unit.currentHealth = mini(int(unit.currentHealth), _unit_max(unit))
	changed.emit()
	_refresh_scroll()


func _refresh_scroll() -> void:
	var position := scroll.scroll_vertical
	_render()
	scroll.set_deferred("scroll_vertical", position)


func _set_status(unit: Dictionary, status: String) -> void:
	unit.status = status
	unit.sleep = maxi(1, int(unit.sleep) if int(unit.sleep) > 0 else int(unit.baseSleep)) if status == "DORMANT" else 0
	if status != "ALIVE":
		unit.enteredTurn = null
	if unit.get("infiniteHealth", false):
		unit.currentHealth = 0 if status == "DORMANT" else 1
	else:
		if status == "ALIVE":
			unit.permanentHealthModifier += maxi(0, 1 - _unit_max(unit))
			if int(unit.currentHealth) <= 0:
				unit.currentHealth = maxi(1, int(unit.baseMaxHealth))
		unit.currentHealth = mini(int(unit.currentHealth), _unit_max(unit))


func _replace_unit(definition: String, units: Array, index: int) -> void:
	var definition_rows: Array = catalogue.units.filter(func(item: Dictionary) -> bool: return item.id == definition)
	if definition_rows.is_empty():
		return
	var old: Dictionary = units[index]
	var next: Dictionary = definition_rows[0].template.duplicate(true)
	next.merge({"id": old.id, "lane": old.lane, "order": old.order}, true)
	_set_status(next, old.status)
	units[index] = next
	changed.emit()
	_render()


func _swap(player: Dictionary, from: String, to: String) -> void:
	var first: String = player.slots[from]
	var second: String = player.slots[to]
	player.slots[from] = second
	player.slots[to] = first
	for unit: Dictionary in player.units:
		if unit.id == first:
			unit.lane = to
		elif unit.id == second:
			unit.lane = from
	changed.emit()
	_open_section(to)


func _unit_max(unit: Dictionary) -> int:
	return int(unit.baseMaxHealth + unit.permanentHealthModifier + unit.temporaryHealthModifier + unit.get("lifeStats", {}).get("health", 0))


func _unit_attack(unit: Dictionary) -> int:
	return int(unit.baseAttack + unit.permanentAttackModifier + unit.temporaryAttackModifier + unit.get("lifeStats", {}).get("attack", 0))


func _adjust_attack(amount: int, unit: Dictionary) -> void:
	unit.permanentAttackModifier += amount - _unit_attack(unit)
	changed.emit()


func _plugin(unit: Dictionary) -> void:
	var row := _flow(body)
	var plugin: Dictionary = unit.get("plugin", {})
	_pick(row, _card_options("plugin", "无插件"), plugin.get("card", {}).get("definitionId", ""),
		func(id: String) -> void:
			if id.is_empty():
				unit.erase("plugin")
			else:
				var durability: Variant = cards_by_id[id].get("durability", 1)
				unit.plugin = {"card": _new_card(id), "durability": durability, "maxDurability": durability}
			changed.emit()
			_render()).disabled = not writable
	if plugin.is_empty():
		return
	var durability: Variant = plugin.get("durability")
	if durability == null:
		_label(row, "无限耐久")
	else:
		_number(row, "剩余耐久", int(durability), 1, 0, func(value: int) -> void:
			plugin.maxDurability = maxi(int(plugin.get("maxDurability", plugin.durability)), value)
			_value(value, plugin, "durability"))
	_flag(row, "衍生牌", plugin.card, "derived")


func _image(player: Dictionary) -> void:
	_label(body, "场上影像", 19)
	var row := _flow(body)
	var image: Dictionary = player.image if player.get("image") is Dictionary else {}
	_pick(row, _card_options("image", "无影像"), image.get("card", {}).get("definitionId", ""), func(id: String) -> void:
		player.image = null if id.is_empty() else {"card": _new_card(id), "durability": int(cards_by_id[id].get("durability", 1))}
		changed.emit()
		_render()).disabled = not writable
	if not image.is_empty():
		_art(row, image.card.definitionId)
		_number(row, "剩余耐久", int(image.durability), 1, 0, _value.bind(image, "durability"))
		_flag(row, "衍生牌", image.card, "derived")


func _zones(player: Dictionary) -> void:
	var zone_titles := {}
	for id: String in ZONES:
		var entries: Array = scene.get("removedCards", []) if id == "removed" else player.get(id, [])
		zone_titles[id] = "%s · %d" % [ZONES[id], entries.size()]
	var header := _flow(body)
	_pick(header, zone_titles, zone, func(value: String) -> void:
		zone = value
		_render())
	var stack: Array
	if zone == "removed":
		if not scene.has("removedCards"):
			scene.removedCards = []
		stack = scene.removedCards
	else:
		stack = player[zone]
	if zone == "deck":
		_label(body, "第一张是牌堆顶。")
	var chooser := _flow(body)
	var query := LineEdit.new()
	query.placeholder_text = "卡名、卡包或编号"
	query.custom_minimum_size.x = 160
	chooser.add_child(query)
	var type := "cipher" if zone == "ciphers" else ""
	var picker := _pick(chooser, _card_options(type, "选择游戏牌"), "", Callable())
	picker.name = "ZoneCardPicker"
	picker.custom_minimum_size.x = 200
	query.text_changed.connect(func(value: String) -> void:
		_fill_picker(picker, _card_options(type, "选择游戏牌", value.strip_edges().to_lower()), ""))
	var capacity := mini(int(catalogue.get("handLimit", 7)), int(player.get("handLimit", 7)))
	var add := _button(chooser, "加入", func() -> void:
		var id: String = picker.get_selected_metadata()
		if id.is_empty() or (zone == "hand" and stack.size() >= capacity):
			return
		var card := _new_card(id)
		stack.append({"card": card, "owner": seat} if zone == "removed" else card)
		changed.emit()
		_render())
	add.name = "AddZoneCard"
	if zone == "hand" and stack.size() >= capacity:
		add.disabled = true
		_label(body, "手牌已达起始上限。")
	picker.disabled = not writable
	for index in range(stack.size()):
		var entry: Dictionary = stack[index]
		var card: Dictionary = entry.card if zone == "removed" else entry
		var row := _flow(body)
		_label(row, "%d. %s" % [index + 1, cards_by_id.get(card.definitionId, {}).get("name", card.definitionId)])
		_flag(row, "幻影", card, "phantom", true)
		_flag(row, "衍生", card, "derived")
		if zone == "removed":
			_pick(row, {"": "无归属", "p1": "归属己方", "p2": "归属敌方"}, entry.get("owner", ""), func(owner: String) -> void:
				if owner.is_empty():
					entry.erase("owner")
				else:
					entry.owner = owner
				changed.emit()).disabled = not writable
		_button(row, "↑", _move.bind(stack, index, -1)).disabled = not writable or index == 0
		_button(row, "↓", _move.bind(stack, index, 1)).disabled = not writable or index == stack.size() - 1
		_button(row, "移除", func() -> void:
			stack.remove_at(index)
			changed.emit()
			_render())


func _move(stack: Array, index: int, offset: int) -> void:
	var value: Dictionary = stack[index]
	stack[index] = stack[index + offset]
	stack[index + offset] = value
	changed.emit()
	_render()


func _new_card(id: String) -> Dictionary:
	var card := {"id": "puzzle-card-" + Crypto.new().generate_random_bytes(16).hex_encode(), "definitionId": id}
	if cards_by_id[id].derived:
		card.derived = true
	return card


func _card_options(type: String, placeholder: String, query := "") -> Dictionary:
	var choices := {"": placeholder}
	for card: Dictionary in catalogue.get("cards", []):
		var pack: String = card.get("pack", "")
		if (type.is_empty() or type == card.type) and (query.is_empty() or
				(card.name + " " + card.id + " " + pack).to_lower().contains(query)):
			choices[card.id] = "%s · %s" % [card.name, TYPES.get(card.type, "")]
	return choices


func _value(value: Variant, object: Dictionary, key: String) -> void:
	object[key] = value
	changed.emit()


func _flow(parent: Container) -> HFlowContainer:
	var row := HFlowContainer.new()
	row.add_theme_constant_override("h_separation", 8)
	row.add_theme_constant_override("v_separation", 6)
	parent.add_child(row)
	return row


func _label(parent: Container, title: String, size := 13) -> Label:
	var label: Label = game._label(title, size, game.TEXT)
	parent.add_child(label)
	return label


func _number(parent: Container, title: String, initial: int, min_value: int, max_value: int, change: Callable) -> SpinBox:
	var group := VBoxContainer.new()
	group.custom_minimum_size.x = 118
	parent.add_child(group)
	_label(group, title)
	var field := SpinBox.new()
	field.min_value = min_value
	field.max_value = maxi(min_value, max_value)
	field.allow_greater = max_value == 0
	field.set_value_no_signal(initial)
	field.editable = writable
	group.add_child(field)
	field.value_changed.connect(func(value: float) -> void: change.call(int(value)))
	return field


func _pick(parent: Container, choices: Dictionary, current: String, change: Callable) -> OptionButton:
	var picker := OptionButton.new()
	picker.fit_to_longest_item = false
	picker.custom_minimum_size.x = 135
	picker.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	parent.add_child(picker)
	_fill_picker(picker, choices, current)
	if change.is_valid():
		picker.item_selected.connect(func(index: int) -> void: change.call(picker.get_item_metadata(index)))
	return picker


func _fill_picker(picker: OptionButton, options: Dictionary, current: String) -> void:
	picker.clear()
	for id: String in options:
		picker.add_item(game._message_text(options[id]))
		var index := picker.item_count - 1
		picker.set_item_metadata(index, id)
		if id == current:
			picker.select(index)


func _button(parent: Container, title: String, action: Callable) -> Button:
	var button: Button = game._button(title)
	button.disabled = not writable
	button.pressed.connect(action)
	parent.add_child(button)
	return button


func _flag(parent: Container, label: String, data: Dictionary, key: String, erase_false := false) -> void:
	var toggle := CheckBox.new()
	toggle.text = label
	toggle.button_pressed = data.get(key, false)
	toggle.disabled = not writable
	parent.add_child(toggle)
	toggle.toggled.connect(func(enabled: bool) -> void:
		if not enabled and erase_false:
			data.erase(key)
			changed.emit()
		else:
			_value(enabled, data, key))


func _art(parent: Container, id: String) -> void:
	var face: Control = game._card_surface(game._portrait(id), game.EDGE, false, true)
	face.custom_minimum_size = Vector2(70, 70)
	parent.add_child(face)
