extends SceneTree

const AttackMotion = preload("res://battle_attack_motion.gd")
const DefeatMotion = preload("res://battle_defeat.gd")
const StreamMotion = preload("res://battle_stream.gd")


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	if not _verify_attack_keyframes() or not _verify_defeat_and_stream_keyframes():
		return
	var training: Control = load("res://training.tscn").instantiate()
	if training.get_script() == null:
		training.free()
		_fail("原生战场脚本未加载")
		return
	root.add_child(training)
	var recording := OS.get_cmdline_user_args().has("--record-preview")
	training.playback_rate = 1.0 if recording else 8.0
	if not await _wait_until(func() -> bool: return training.snapshot.has("players")):
		_fail("原生界面没有收到真实局面。%s" % training.status.text)
		return
	if OS.get_cmdline_user_args().has("--verify-development-only"):
		training._open_offline_menu("home")
		if not await _wait_until(func() -> bool: return not training.waiting and is_instance_valid(training.offline_menu)):
			_fail("原生开发测试无法打开大厅")
			return
		if await _verify_native_publication(training):
			quit()
		return
	if not await _verify_effect_draw_commands(training):
		return
	if not await _verify_settings_back(training):
		return
	if not await _verify_team_party(training):
		return
	if not await _verify_layout(training):
		return
	var select_actions: Array = training.snapshot.actions
	if not select_actions.any(func(action: Dictionary) -> bool: return action.type == "KEEP_OPENING"):
		_fail("训练起手没有有效的保留操作")
		return
	var groups: Array = training.snapshot.opening.groups
	if groups.size() < 2:
		_fail("原生起手未使用网页版的多组起手规则")
		return
	var starting_cards: Array = groups[1].cards
	var redraw: Button = training.find_child("RedrawOpening1", true, false)
	redraw.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and training.snapshot.opening.groups[1].replaced):
		_fail("不能单独替换第二组起手牌")
		return
	if starting_cards == training.snapshot.opening.groups[1].cards or not training.find_child("RedrawOpening1", true, false).disabled:
		_fail("起手牌组替换没有换牌或仍可重复替换")
		return
	var keep: Button = training.find_child("KeepOpening0", true, false)
	keep.pressed.emit()
	if not await _wait_until(func() -> bool: return _can_act(training)):
		_fail("保留起手或对手起手结算失败")
		return
	if not training.log_rail.is_visible_in_tree() or training.opening_center.is_visible_in_tree():
		_fail("起手确认后没有恢复战场事件日志")
		return
	training._remember("hints", "actions", true)
	training._render_hints()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.hint_panel) and training.hint_panel.visible):
		_fail("本地行动建议未显示到战场上")
		return
	training._remember("hints", "actions", false)
	training._render_hints()
	var first: Dictionary = training.snapshot.players.p1.units[0]
	var first_face: Button = training.anchors.get(first.id)
	if first_face == null:
		_fail("原生战场缺少己方随从卡面")
		return
	await _drag(training, first_face, training.enemy.get_global_rect().get_center(), recording)
	if not await _wait_until(func() -> bool:
		return _can_act(training) and training.snapshot.players.p1.units.any(func(unit: Dictionary) -> bool: return unit.get("status") == "ALIVE")):
		_fail("拖拽随从入场失败")
		return
	var previous_turn: int = int(training.snapshot.turn)
	for node in training.options.get_children():
		if node.text == "结束回合":
			node.pressed.emit()
			break
	if not await _wait_until(func() -> bool: return int(training.snapshot.turn) >= previous_turn + 2 and _can_act(training)):
		_fail("AI 没有完成回合并交还控制")
		return
	var attacks: Array = training.snapshot.actions.filter(func(move): return move.type == "ATTACK")
	if attacks.is_empty():
		_fail("没有可用于拖拽测试的攻击指令")
		return
	var revision := int(training.snapshot.revision)
	await _drag(training, training.anchors[attacks[0].source], training.enemy.get_global_rect().get_center(), recording)
	if not await _wait_until(func() -> bool: return _can_act(training) and int(training.snapshot.revision) > revision):
		_fail("拖拽攻击没有结算")
		return
	if not training.snapshot.presentation.any(func(step): return step.cues.any(func(cue): return cue.kind == "attack")):
		_fail("攻击缺少原生播放时间轴")
		return
	var hand_moves: Array = training.snapshot.actions.filter(func(move): return move.type == "PLAY_CARD")
	var usable: Array = hand_moves.filter(func(move): return not move.has("target") or training.anchors.has(move.target))
	if usable.is_empty():
		_fail("固定种子的预览没有可拖拽的手牌")
		return
	var move: Dictionary = usable[0]
	var drop: Vector2 = training._bounds(move.target).get_center() if move.has("target") else training.friendly.get_global_rect().get_center()
	revision = int(training.snapshot.revision)
	await _drag(training, training.anchors[move.source], drop, recording)
	if not await _wait_until(func() -> bool: return _can_act(training) and int(training.snapshot.revision) > revision):
		_fail("拖拽手牌没有结算")
		return
	var hit_rows: Array = training.snapshot.log.filter(func(row): return not row.targets.is_empty())
	if hit_rows.is_empty():
		_fail("完整事件日志缺少带目标的伤害行")
		return
	training._toggle_log_pin(hit_rows.back())
	if not training.log_detail_scroll.visible or training.fx.stretches.is_empty():
		_fail("事件日志未展开或目标未高亮")
		return
	if not await _verify_piles(training):
		return
	if not _verify_rewind_graphics(training):
		return
	if not _verify_arena_reels(training):
		return
	if recording:
		await create_timer(2).timeout
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--capture="):
			await process_frame
			await RenderingServer.frame_post_draw
			var output := argument.trim_prefix("--capture=")
			if root.get_texture().get_image().save_png(output) != OK:
				_fail("原生战场截图保存失败")
				return
	training._send("/log-filters", HTTPClient.METHOD_POST, {"hidden": training.snapshot.logFilters.map(func(filter): return filter.kind)})
	if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.log.is_empty()):
		_fail("隐藏全部事件没有生效")
		return
	training.restart.pressed.emit()
	if not await _wait_until(func() -> bool: return training.snapshot.phase == "setup" and training.snapshot.ourDecision):
		_fail("重开训练失败")
		return
	if not await _verify_deck_picker(training):
		return
	if not await _verify_unit_drag_variants(training):
		return
	if not await _verify_battle_details(training):
		return
	if not await _verify_dice_and_result(training):
		return
	if not await _verify_deck_editor(training):
		return
	if not await _verify_team_training(training):
		return
	if not await _verify_offline_menu(training):
		return
	if not await _verify_offline_surfaces(training):
		return
	if OS.get_cmdline_user_args().has("--verify-native-publisher") and not await _verify_native_publication(training):
		return
	print("Native offline smoke passed: 1v1, team handoff, deck builder, tutorial, challenge maps, replay, plaza, catalogue, lottery and music")
	root.remove_child(training)
	training.queue_free()
	await process_frame
	await process_frame
	quit()


func _verify_attack_keyframes() -> bool:
	var source := Rect2(40, 100, 80, 100)
	var target := Rect2(40, 280, 80, 100)
	var impact := AttackMotion.landing(source, target, source.get_center())
	var contact: Rect2 = impact.rect
	var waypoint := Vector2(140, 180)
	var sample := AttackMotion.approach(source, contact, impact.direction, 0.3, 0.6, 1, waypoint)
	var actual: Rect2 = sample.rect
	if not is_equal_approx(contact.end.y, target.position.y) or not actual.get_center().is_equal_approx(waypoint):
		_fail("攻击接触点或跨路中间关键帧与网页版不一致")
		return false
	var settled := AttackMotion.approach(source, contact, impact.direction, 0.768, 0.6, 1)
	var box: Rect2 = settled.rect
	if not box.position.is_equal_approx(contact.position - impact.direction * 5.0):
		_fail("攻击第一次回弹的关键帧不一致")
		return false
	return true


func _verify_defeat_and_stream_keyframes() -> bool:
	if not FileAccess.file_exists("res://generated/art/fx-defeat-scythe.webp"):
		_fail("原生斩杀未从网页生成镰刀素材")
		return false
	var origin := Vector2(100, 100)
	var end := Vector2(300, 100)
	var before := StreamMotion.jet_sample(origin, origin, end, 15, 0, 100, 5, false)
	var after := StreamMotion.jet_sample(origin, origin, end, 25, 0, 100, 5, false)
	var close_to_nozzle := StreamMotion.jet_sample(origin, end, end, 15, 0, 50, 5, true)
	var still_travelling := StreamMotion.jet_sample(origin, end, end, 15, 0, 100, 5, true)
	var bend := StreamMotion.aim(origin, end, Vector2(100, 300), 0.5)
	if (is_finite(before.x) or not is_equal_approx(after.x, 200.0) or is_finite(close_to_nozzle.x)
			or not is_equal_approx(still_travelling.x, 200.0) or not is_equal_approx(bend.x, bend.y)):
		_fail("喷流提前命中、收尾未按飞行时间停止，或跨目标转向偏移")
		return false
	var early := DefeatMotion.portrait_pose(Vector2(50, 80), 50.0, Vector2(820, 640), 0.17, 0.71)
	var late := DefeatMotion.portrait_pose(Vector2(50, 80), 50.0, Vector2(820, 640), 0.71, 0.71)
	var initial: Vector2 = early.position
	var swallowed: Vector2 = late.position
	if not initial.is_equal_approx(Vector2(50, 80)) or not swallowed.is_equal_approx(late.center) or not is_zero_approx(late.opacity):
		_fail("黑洞斩杀未在网页相同的阶段开始卷入或吞没头像")
		return false
	return true


func _verify_effect_draw_commands(training: Control) -> bool:
	var fx: Control = training.fx
	var frame := Rect2(360, 250, 58, 58)
	var origin := Rect2(244, 460, 92, 122)
	var art: Texture2D = training._portrait("skin-Steven")
	var blade: Texture2D = training._portrait("fx-defeat-scythe")
	var flag: Texture2D = training._portrait("fx-surrender-flag")
	if art == null or blade == null or flag == null:
		_fail("斩杀和投降演出缺少素材")
		return false
	var timings := {"slash": {"rise": 0.54}, "scythe": {}, "black-hole": {"swallow": 0.71, "close": 0.76},
		"mordred": {"actionShare": 0.60, "cuts": [0.14, 0.18, 0.21, 0.24, 0.28, 0.31, 0.34],
			"angles": [-29, 213, -54, 196, 55, 166, -38], "lead": 0.01, "cutSpan": 0.057, "shatter": 0.80},
		"virgo": {"impact": 0.2949, "hold": 0.6579, "end": 0.8348}, "card-beam": {}, "skill-beam": {}, "burst": {}}
	var drawn := [0]
	var mark := func() -> void: drawn[0] += 1
	var no_motions: Array[Dictionary] = []
	fx.draw.connect(mark)
	for quality in [0, 1, 2]:
		fx.quality = quality
		for style: String in timings:
			var cue := {"kind": "defeat", "defeatStyle": style, "defeatMotion": timings[style]}
			var motion: Array[Dictionary] = [{"cue": cue, "source": origin, "target": frame, "texture": art, "blade": blade}]
			fx.present(motion, [], 1.0)
			fx.set_process(false)
			for phase in [0.28, 0.54, 0.89]:
				fx.elapsed = phase
				fx.queue_redraw()
				await process_frame
				await process_frame
		for style: String in ["flip", "portal", "eject", "earth", "glow", "mist", "rappel", "spotlight", "window"]:
			var cue := {"kind": "enter", "replacementAnimation": style}
			var entry: Array[Dictionary] = [{"cue": cue, "source": origin, "target": origin,
				"before_art": training._portrait("classic-kc"), "after_art": training._portrait("classic-js")}]
			fx.present(entry, [], 1.0)
			fx.set_process(false)
			for phase in [0.07, 0.30, 0.67, 0.80, 0.96]:
				fx.elapsed = phase
				fx.queue_redraw()
				await process_frame
				await process_frame
		for style in ["fire-sweep", "water-sweep", "dark-column", "holy-column", "laser-column-blue", "laser-column-red", "laser-column-green"]:
			var area := {"id": style, "style": style, "origin": origin.get_center(), "impact": frame.get_center(),
				"phase": "travel", "speed_factor": 1.0, "bounds": Rect2(Vector2.ZERO, fx.size)}
			fx.present(no_motions, [area], 0.36)
			fx.set_process(false)
			fx.elapsed = 0.22
			fx.queue_redraw()
			await process_frame
			await process_frame
			fx.clear_effects()
		var surrender: Array[Dictionary] = [{"cue": {"kind": "surrender", "targets": ["p1", "p3"]},
			"source": Rect2(), "target": Rect2(), "texture": flag, "caption": "A 队一致同意投降"}]
		fx.present(surrender, [], 1.0)
		fx.set_process(false)
		fx.elapsed = 0.55
		fx.queue_redraw()
		await process_frame
		await process_frame
	fx.clear_effects()
	fx.quality = training.graphics_quality
	fx.draw.disconnect(mark)
	if drawn[0] < 60:
		_fail("斩杀与范围特效没有经过 Canvas 绘制回调")
		return false
	return true


func _verify_team_party(training: Control) -> bool:
	training._open_offline_menu("play")
	if not is_instance_valid(training.offline_menu):
		_fail("无法打开原生大厅检查 2v2 房间")
		return false
	var old_state: Dictionary = training.online_state
	var account := {"username": "fixture", "testNotice": {"accepted": true}}
	var fixture := {"account": account, "decks": [{"id": "test", "name": "测试套牌"}]}
	training.offline_menu.open_online_mode("casual", true)
	var online: Control = training.offline_menu.online
	if not is_instance_valid(online):
		_fail("原生 2v2 房间未打开")
		return false
	online.tick.stop()
	training.offline_menu.docks.next_poll = INF
	training.online_state = fixture
	online.receive(fixture.merged({"team": {"party": {"id": "fixture-room", "mode": "casual", "host": "fixture",
		"members": [{"username": "fixture", "ready": false}]}}, "queue": {}}), true)
	var seats: Control = online.find_child("TeamPartySeats", true, false)
	if seats == null or seats.get_child_count() != 2 or online.find_child("TeamPartyDeck", true, false) == null:
		_fail("2v2 房间应显示两个席位和套牌区")
		return false
	var old_size := root.size
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		await process_frame
		await process_frame
		if not _siblings_fit(seats) or not _fits(seats, Rect2(Vector2.ZERO, dimensions)):
			_fail("2v2 房间席位在窗口内发生重叠或溢出")
			return false
	root.size = old_size
	training.online_state = old_state
	training._close_offline_menu(false)
	return await _wait_until(func() -> bool: return not training.waiting)


func _verify_settings_back(training: Control) -> bool:
	var opening_revision: int = training.snapshot.revision
	var escape := InputEventKey.new()
	escape.keycode = KEY_ESCAPE
	escape.pressed = true
	training._open_offline_menu("home")
	if not await _wait_until(func() -> bool: return not training.waiting and is_instance_valid(training.offline_menu)):
		return false
	var menu: Control = training.offline_menu
	menu.open("play")
	training._input(escape)
	if not is_instance_valid(training.offline_menu) or menu.page_name != "home" or training.snapshot.revision != opening_revision:
		_fail("从模式选择按 Esc 应返回大厅并保留原对局状态")
		return false
	if not await _wait_until(func() -> bool: return not training.waiting):
		return false
	for screen: String in ["replay", "backpack", "profile", "missions"]:
		menu.open(screen)
		if not await _wait_until(func() -> bool: return not training.waiting):
			return false
		training._input(escape)
		if not is_instance_valid(training.offline_menu) or menu.page_name != "home" or training.snapshot.revision != opening_revision:
			_fail("从子菜单按 Esc 暴露或改动了后台对局 · " + screen)
			return false
		if not await _wait_until(func() -> bool: return not training.waiting):
			return false
	menu.open("settings")
	var notices: Control = menu.find_child("NoticeSettings", true, false)
	if notices == null:
		_fail("完整设置缺少通告偏好")
		return false
	notices.get_node("all").button_pressed = false
	if not await _wait_until(func() -> bool:
		return not training.waiting and not training.snapshot.profile.noticePreferences.all and notices.get_node("jackpot").disabled):
		_fail("关闭所有通告后偏好未保存或子项未禁用")
		return false
	notices.get_node("all").button_pressed = true
	if not await _wait_until(func() -> bool:
		return not training.waiting and training.snapshot.profile.noticePreferences.all and not notices.get_node("jackpot").disabled):
		_fail("重新开启所有通告后偏好未恢复")
		return false
	if menu.find_child("SettingsThemePreview", true, false) == null or menu.find_child("SettingsEventFilters", true, false) == null:
		_fail("完整设置缺少主题预览或事件日志筛选")
		return false
	training._open_offline_menu("music")
	training._input(escape)
	if menu.page_name != "settings":
		_fail("从设置打开音乐后 Esc 没有回到设置")
		return false
	training._input(escape)
	if not await _wait_until(func() -> bool: return menu.page_name == "home" and not training.waiting):
		_fail("大厅设置关闭后没有回到大厅")
		return false
	training._input(escape)
	if not is_instance_valid(training.offline_menu) or training.snapshot.revision != opening_revision:
		_fail("从大厅退出设置暴露或改动了后台对局")
		return false
	training._close_offline_menu(false)
	training._open_quick_settings()
	var quick: Control = training.find_child("QuickSettings", true, false)
	if not is_instance_valid(quick) or quick.find_child("GraphicsQuality", true, false) == null:
		_fail("战场快设未保留在现有战场上方或缺少画质控件")
		return false
	for name: String in ["QuickDeckPicker", "QuickRestartTraining"]:
		var action := quick.find_child(name, true, false) as Button
		if action == null or action.disabled:
			_fail("战场快设缺少可用的训练入口：" + name)
			return false
	training._input(escape)
	if is_instance_valid(training.quick_settings) or training.snapshot.revision != opening_revision:
		_fail("关闭快设改变了对局或未关闭浮窗")
		return false
	training._open_offline_menu("settings")
	training._input(escape)
	if is_instance_valid(training.offline_menu) or training.snapshot.revision != opening_revision:
		_fail("从对局打开设置后 Esc 没有回到原对局")
		return false
	return true


func _verify_native_publication(training: Control) -> bool:
	var menu: Control = training.offline_menu
	menu.page_name = "home"
	menu._home()
	var dev: Button = menu.find_child("OpenDevelopment", true, false)
	if dev == null:
		_fail("原生测试端缺少开发测试入口")
		return false
	dev.pressed.emit()
	var statistics: Button = menu.find_child("OpenCardStatistics", true, false)
	if statistics == null:
		_fail("开发测试缺少卡牌统计入口")
		return false
	statistics.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and not menu.dev_statistics.data.get("cards", []).is_empty()):
		_fail("卡牌统计未收到牌库与样本来源")
		return false
	menu.open("dev")
	var tester: Button = menu.find_child("OpenEventTester", true, false)
	tester.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_events.data.has("records")):
		_fail("事件测试未加载独立场面")
		return false
	var event_panel: Control = menu.dev_events
	event_panel.execute.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and event_panel.data.get("revision") == 1 and event_panel.data.players.p1.health == 36):
		_fail("事件测试未通过规则引擎执行指定伤害")
		return false
	event_panel._send({"operation": "export"})
	if not await _wait_until(func() -> bool: return not training.waiting and not event_panel.snapshot_text.text.is_empty()):
		_fail("事件测试无法导出可导入的快照")
		return false
	event_panel._send({"operation": "import", "text": event_panel.snapshot_text.text})
	if not await _wait_until(func() -> bool: return not training.waiting and event_panel.data.get("revision") == 2):
		_fail("事件测试无法重新导入原生快照")
		return false
	menu.open("challenge-editor")
	if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_challenges.list.item_count == 2):
		_fail("挑战编辑器没有读取草稿：" + menu.feedback.text)
		return false
	menu.dev_challenges._choose(0)
	if menu.dev_challenges.editor.editable or not menu.dev_challenges.save.disabled:
		_fail("原生挑战编辑器没有锁定作者关卡")
		return false
	var editor: Control = menu.dev_challenges
	var protected_level: Dictionary = editor.data.levels[0].duplicate(true)
	var locked_health: SpinBox = editor.scene_panel.find_child("PlayerHealth", true, false)
	if locked_health == null or locked_health.editable:
		_fail("作者关卡的可视化控件应为只读")
		return false
	editor._choose(1)
	var editor_scene: Control = editor.scene_panel
	var player_health: SpinBox = editor_scene.find_child("PlayerHealth", true, false)
	var energy_cap: SpinBox = editor_scene.find_child("energyCap", true, false)
	player_health.value = 26
	energy_cap.value = 10
	editor_scene._open_section("left")
	var unit_health: SpinBox = editor_scene.find_child("UnitMaxHealth", true, false)
	unit_health.value = 2
	var player: Dictionary = editor_scene.scene.players.p1
	var original_left: String = player.slots.left
	var unit: Array = player.units.filter(func(item: Dictionary) -> bool: return item.id == original_left)
	if unit.size() != 1 or unit[0].currentHealth > 2:
		_fail("随从生命上限降低后未同步夹紧当前生命")
		return false
	editor_scene._swap(player, "left", "middle")
	if player.slots.middle != original_left or unit[0].lane != "middle":
		_fail("快速换位未同步随从与路位")
		return false
	editor_scene.zone = "removed"
	editor_scene._open_section("zones")
	var picker: OptionButton = editor_scene.find_child("ZoneCardPicker", true, false)
	picker.select(1)
	editor_scene.find_child("AddZoneCard", true, false).pressed.emit()
	editor_scene._open_section("dice")
	var die: SpinBox = editor_scene.find_child("DieFace1", true, false)
	die.value = 50
	var other_face: SpinBox = editor_scene.find_child("DieFace2", true, false)
	if not is_equal_approx(other_face.value, 10.0):
		_fail("修改骰点概率后其余点数未按原比例调整")
		return false
	editor_scene._open_section("counters")
	editor_scene.find_child("PackUsageaudio", true, false).value = 2
	editor_scene.find_child("CounterTurnattack", true, false).value = 2
	editor_scene._open_section("delayed")
	editor._request_delayed("classic-15", "p2", original_left)
	if not await _wait_until(func() -> bool:
		return not training.waiting and not editor_scene.scene.turnEndEffects.is_empty()):
		_fail("延时效果表单未能调用共享规则：" + menu.feedback.text)
		return false
	editor.save.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and editor.data.get("revision") == "simulated-saved"):
		_fail("原生可视化挑战草稿未保存：" + menu.feedback.text)
		return false
	var saved: Dictionary = editor.data.levels[1].scene
	if (saved.players.p1.health != 26 or saved.players.p1.energyCap != 10 or saved.players.p1.slots.middle != original_left
			or saved.removedCards.size() != 1 or saved.removedCards[0].owner != "p1"
			or int(saved.players.p1.priorCardUsage.byType.classic.audio) != 2 or int(saved.players.p1.priorMatchCounters.turn.values.attack) != 2
			or saved.turnEndEffects[0].playerId != "p2" or saved.turnEndEffects[0].targetId != original_left
			or editor.data.levels[0] != protected_level):
		_fail("原生挑战编辑器回读不一致或修改了作者关卡")
		return false
	editor._change_catalogue({"operation": "create-page", "title": "界面验收地图"})
	if not await _wait_until(func() -> bool:
		return not training.waiting and editor.data.pages.size() == 2):
		_fail("挑战编辑器没有保存新地图页：" + menu.feedback.text)
		return false
	var test_page: String = editor.data.pages[1].id
	editor._change_catalogue({"operation": "create-level", "pageId": test_page, "kind": "lethal"})
	if not await _wait_until(func() -> bool:
		return not training.waiting and editor.data.levels.size() == 3 and editor.record.get("kind") == "lethal"):
		_fail("挑战编辑器没有建立并选中新谜题：" + menu.feedback.text)
		return false
	var moved_id: String = editor.selected_id
	editor._change_catalogue({"operation": "move-level", "id": moved_id, "position": {"x": 40, "y": 61}})
	if not await _wait_until(func() -> bool: return not training.waiting and editor.record.get("position", {}).get("y") == 61):
		_fail("挑战编辑器无法保存地图坐标")
		return false
	editor._change_catalogue({"operation": "delete-level", "id": editor.selected_id})
	if not await _wait_until(func() -> bool: return not training.waiting and editor.data.levels.size() == 2):
		_fail("挑战编辑器无法删除未锁定的测试关卡")
		return false
	editor._change_catalogue({"operation": "delete-page", "pageId": test_page})
	if not await _wait_until(func() -> bool: return not training.waiting and editor.data.pages.size() == 1):
		_fail("挑战编辑器无法删除空地图页")
		return false
	if editor.data.levels[0] != protected_level:
		_fail("地图编辑操作改动了作者关卡")
		return false
	menu.open("effect-editor")
	if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_effects.list.item_count > 0):
		_fail("特效配置没有读取可编辑条目")
		return false
	var effect_panel: Control = menu.dev_effects
	var effect_key: String = effect_panel.selected.key
	training._send("/development/effects", HTTPClient.METHOD_POST, {"key": effect_key, "value": "none"})
	if not await _wait_until(func() -> bool:
		return not training.waiting and effect_panel.selected.key == effect_key and effect_panel.selected.modified):
		_fail("特效配置没有保存在模拟开发会话中")
		return false
	menu.open("dev")
	for entry: Array in [["OpenAccountConsole", "account-console"], ["OpenMatchStatistics", "match-statistics"],
			["OpenKeywordPreview", "keyword-preview"], ["OpenDeckEvolution", "evolution"],
			["OpenMissionTester", "mission-tester"], ["OpenRatingTester", "rating-tester"], ["OpenBugReports", "bug-reports"],
			["OpenArtCropEditor", "art-crops"], ["OpenPlazaEditor", "plaza-editor"], ["OpenRegistration", "registration"],
			["OpenSkinUnlocks", "skin-unlocks"], ["OpenBatchTraining", "batch-training"]]:
		var shortcut: Button = menu.find_child(entry[0], true, false)
		if not shortcut:
			_fail("开发测试缺少入口 " + entry[0])
			return false
		shortcut.pressed.emit()
		if not await _wait_until(func() -> bool:
			if training.waiting:
				return false
			match entry[1]:
				"account-console":
					return is_instance_valid(menu.dev_tool.output)
				"match-statistics":
					return not menu.dev_tool.data.is_empty() and menu.dev_tool.table.get_root() != null
				"keyword-preview":
					return menu.dev_tool.units.item_count > 0 and menu.dev_tool.card.has_node("KeywordLayers")
				"evolution":
					return not menu.dev_tool.catalogue.is_empty()
				"mission-tester", "bug-reports":
					return not menu.dev_tool.summary.text.is_empty()
				"rating-tester":
					return menu.dev_tool.ratings.size() == 2
				"art-crops":
					return menu.dev_tool.saved.has("units") and menu.dev_tool.asset.item_count > 0
				"plaza-editor":
					return menu.dev_tool.layout.has("tables") and menu.dev_tool.markers.get_child_count() > 0
				"registration":
					return not menu.dev_tool.registration.get("skins", []).is_empty()
				"skin-unlocks":
					return not menu.dev_tool.skins.is_empty()
				"batch-training":
					return menu.dev_tool.decks.item_count > 2
			return false):
			_fail("开发测试未加载 " + entry[1])
			return false
		if entry[1] == "account-console":
			menu.dev_tool._send("command", {"target": "online", "username": "fixture", "line": "info"})
			if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_tool.output.text.contains("模拟结果")):
				_fail("模拟账户控制台未返回结果")
				return false
		elif entry[1] == "rating-tester":
			menu.dev_tool._simulate("win")
			if not await _wait_until(func() -> bool: return menu.dev_tool.results.get("self", {}).get("outcome") == "win"):
				_fail("排位积分测试未返回结果")
				return false
		elif entry[1] == "plaza-editor":
			training._send("/development/local-plaza-queue", HTTPClient.METHOD_POST, {"operation": "list"})
			if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_tool.queue_source == "本地"):
				_fail("广场编辑器无法读取本地实时队列")
				return false
		elif entry[1] == "batch-training":
			var training_tool: Control = menu.dev_tool
			training_tool.decks.select(1)
			training_tool.limits.heavy.value = 0
			training_tool.limits.medium.value = 0
			training_tool.limits.light.value = 1
			training_tool._send("start")
			if not await _wait_until(func() -> bool:
				if training.waiting: return false
				if training_tool.phase in ["running", "paused"]: training_tool._send("status")
				return training_tool.phase == "complete" and training_tool.result.get("finished") == 1):
				_fail("批量训练未完成一场测试对局。%s" % training_tool.report.text)
				return false
		menu.open("dev")
	var publish: Button = menu.find_child("OpenNativePublication", true, false)
	if publish == null:
		_fail("开发测试缺少联机发布入口")
		return false
	publish.pressed.emit()
	var start: Button = menu.find_child("build-player-installer", true, false)
	if start == null or not await _wait_until(func() -> bool: return not training.waiting and not start.disabled):
		_fail("Steam 客户端入口未显示可用的模拟发行版本")
		return false
	var release_panel: Control = menu.release_panel
	if not release_panel.state_label.text.contains("20261212000000") or menu.find_child("BuildNativeOnlineInstaller", true, false):
		_fail("Steam 发布页未显示当前联机版本或还显示旧打包入口")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		await process_frame
		await process_frame
		if not _fits(start, Rect2(Vector2.ZERO, dimensions)):
			_fail("Steam 客户端打包按钮溢出窗口")
			return false
	start.pressed.emit()
	var confirmation: ConfirmationDialog
	for node in release_panel.get_children():
		if node is ConfirmationDialog:
			confirmation = node
	if not is_instance_valid(confirmation):
		_fail("Steam 打包未弹出确认")
		return false
	confirmation.confirmed.emit()
	if not await _wait_until(func() -> bool: return release_panel.state.get("installer", {}).get("phase", "") == "building" and start.disabled):
		_fail("Steam 客户端打包期间仍可重复提交")
		return false
	if not await _wait_until(func() -> bool: return release_panel.state.get("installer", {}).get("phase", "") == "ready" and not start.disabled):
		_fail("Steam 客户端打包状态未自动刷新")
		return false
	if not release_panel.installer_status.text.contains("模拟 Steam 发布包") or not release_panel.installer_status.text.contains("模拟 Windows 安装包"):
		_fail("Steam 客户端打包页未正确显示两种交付格式")
		return false
	if not await _wait_until(func() -> bool: return menu.release_panel.state.get("version") == "20261212000000"):
		_fail("原生联机发布未接通网页版的版本状态")
		return false
	release_panel._send("build-server-update", {"baseline": {"version": "20261211000000", "files": []}})
	if not await _wait_until(func() -> bool:
		return not training.waiting and release_panel.message.text == training._message_text("已提交")):
		_fail("原生发布页未提交模拟增量包请求")
		return false
	menu.open("example-decks")
	if not await _wait_until(func() -> bool: return not training.waiting and menu.dev_tool.ready_to_edit):
		_fail("开发测试未能读取示例套牌：" + menu.dev_tool.status.text)
		return false
	var examples: Control = menu.dev_tool
	examples._select(1)
	examples.english_title.text = "Native Example Smoke"
	examples._save()
	if not await _wait_until(func() -> bool:
		return not training.waiting and examples.decks[0].get("englishName") == "Native Example Smoke"):
		_fail("开发测试未能保存模拟的示例套牌：" + examples.status.text)
		return false
	menu.open("challenge-editor", "native-fixture")
	if not await _wait_until(func() -> bool:
		return not training.waiting and menu.dev_challenges.selected_id == "native-fixture"):
		_fail("无法重新打开用于试跑的测试关卡")
		return false
	editor = menu.dev_challenges
	editor.command_input.text = "set p1 health 17"
	editor.execute_command.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and editor.dirty and editor.record.scene.players.p1.health == 17):
		_fail("挑战控制台没有通过共享命令修改草稿：" + menu.feedback.text)
		return false
	editor.trial.pressed.emit()
	if not await _wait_until(func() -> bool:
		return not training.waiting and not is_instance_valid(training.offline_menu) and training.snapshot.get("campaign", {}).get("trial", false)):
		_fail("未保存的关卡无法试跑：" + (menu.feedback.text if is_instance_valid(menu) else str(training.snapshot.get("campaign", {}))))
		return false
	if training.snapshot.players.p1.health != 17:
		_fail("试跑使用了错误的开局生命值")
		return false
	training._open_offline_menu()
	if not await _wait_until(func() -> bool:
		return (not training.waiting and is_instance_valid(training.offline_menu)
			and training.offline_menu.page_name == "challenge-editor"
			and training.offline_menu.dev_challenges.dirty and training.offline_menu.dev_challenges.record.scene.players.p1.health == 17)):
		_fail("试跑返回后未恢复未保存的关卡草稿")
		return false
	menu = training.offline_menu
	menu.open("online")
	var online: Control = menu.online
	var update: Button = online.find_child("NativeClientUpdateAction", true, false)
	if not update:
		_fail("原生联机大厅没有客户端更新入口")
		return false
	update.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and training.native_update_state.get("phase") == "available"):
		_fail("原生联机大厅没有显示可用更新")
		return false
	update.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and training.native_update_state.get("phase") == "ready"):
		_fail("原生联机大厅没有更新到重启提示")
		return false
	print("Native online publisher smoke passed with a simulated builder")
	return true


func _verify_arena_reels(training: Control) -> bool:
	var reels: Control = load("res://arena_pack_reels.gd").new()
	training.add_child(reels)
	reels.setup(training, ["次元召唤", "粤朋克", "武林大会"], 3.0, true)
	reels.set_process(false)
	var valid: bool = reels.reels[0].locked and not reels.reels[1].locked and not reels.reels[2].locked
	reels.elapsed = 1.87
	reels._position_reels(false)
	valid = valid and reels.reels[1].locked and not reels.reels[2].locked and reels.reels[2].slow > reels.reels[1].stop
	reels.elapsed = 2.90
	reels._position_reels(false)
	valid = valid and reels.reels[2].locked
	reels.queue_free()
	var plaza: Control = load("res://plaza_panel.gd").new()
	training.add_child(plaza)
	plaza.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	plaza.setup(training, null, true)
	var draft := {
		"revision": 1, "serverTime": 5000, "draftSeat": "p1",
		"packs": ["次元召唤", "粤朋克", "武林大会"],
		"draft": {"serverTime": 5000, "revealUntil": 8000, "packs": ["classic", "canton", "wulin"], "action": "ban",
			"actor": "p1", "offers": [], "step": 0, "pool": ["classic-as", "classic-kc"], "units": {}, "banned": ["classic-kc"]}
	}
	plaza.show_battle_loading(draft)
	var first_render: Control = plaza.find_child("ArenaPackReels", true, false)
	var pool: Control = plaza.find_child("ArenaPublicPool", true, false)
	valid = valid and pool.get_child_count() == 2 and pool.get_child(0).disabled and pool.get_child(1).disabled
	draft.draft.serverTime = 5300
	draft.serverTime = 5300
	plaza.show_battle_loading(draft)
	valid = valid and plaza.find_child("ArenaPackReels", true, false) == first_render
	first_render.finished.emit()
	pool = plaza.find_child("ArenaPublicPool", true, false)
	valid = valid and not pool.get_child(0).disabled and pool.get_child(1).disabled
	training.remove_child(plaza)
	plaza.queue_free()
	if not valid:
		_fail("传统禁选轮盘未按第二、第三轮顺序减速并锁定")
	return valid


func _can_act(training: Control) -> bool:
	return training.snapshot.phase == "action" and training.snapshot.ourDecision and not training.playback and not training.waiting


func _verify_team_training(training: Control) -> bool:
	training._open_offline_menu("play")
	if not is_instance_valid(training.offline_menu):
		_fail("无法打开开始游戏页面")
		return false
	var menu: Control = training.offline_menu
	var escape := InputEventKey.new()
	escape.keycode = KEY_ESCAPE
	escape.pressed = true
	var revision: int = training.snapshot.revision
	var modes: GridContainer = menu.find_child("PlayModes", true, false)
	if modes.get_child_count() != 7:
		_fail("开始游戏页缺少入口")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		if not _siblings_fit(modes) or not _fits(modes, Rect2(Vector2.ZERO, dimensions)):
			_fail("七个模式入口超出窗口或相互重叠 · %s" % dimensions)
			return false
	for mode in ["training", "casual", "ranked", "arena", "event"]:
		menu.find_child("Cover_" + mode, true, false).pressed.emit()
		var solo: Button = menu.find_child("Format1v1", true, false)
		var team: Button = menu.find_child("Format2v2", true, false)
		if menu.page_name != "format" or not solo or not team:
			_fail("模式缺少独立的对战人数选择 · " + mode)
			return false
		await process_frame
		var bounds := solo.get_parent_control().get_global_rect()
		if (absf(team.get_global_rect().end.y - bounds.get_center().y) > 1.0
				or absf(solo.get_global_rect().position.y - bounds.get_center().y) > 1.0
				or absf(solo.size.x - bounds.size.x) > 1.0 or absf(team.size.x - bounds.size.x) > 1.0):
			_fail("对战人数没有沿图片的水平中线分区 · " + mode)
			return false
		training._input(escape)
		if not is_instance_valid(training.offline_menu) or menu.page_name != "play" or training.snapshot.revision != revision:
			_fail("从对战人数按 Esc 应返回模式选择 · " + mode)
			return false
	menu.find_child("Cover_training", true, false).pressed.emit()
	menu.find_child("Format1v1", true, false).pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.deck_menu)):
		_fail("1v1 入口没有打开训练选牌")
		return false
	if training.deck_picks.size() != 2:
		_fail("1v1 入口的席位不符")
		return false
	training._input(escape)
	if is_instance_valid(training.deck_menu) or not is_instance_valid(training.offline_menu) or menu.page_name != "format":
		_fail("从训练选牌按 Esc 应先关闭选牌窗口")
		return false
	menu.find_child("Format2v2", true, false).pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.deck_menu) and training.deck_picks.size() == 4):
		_fail("2v2 入口没有打开四席训练选牌")
		return false
	training.deck_controls.p3.select(0)
	training._send_deck_selection("/new-match")
	if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.get("team", false)):
		_fail("无法开始四席训练")
		return false
	if training.opening_view.get_child_count() != 2 or training.log_rail.is_visible_in_tree() or not training.snapshot.has("teamOpening"):
		_fail("2v2 起手应显示己方两席，并收起事件日志")
		return false
	var ally: Control = training.opening_view.get_child(0)
	if ally.find_child("KeepOpening*", true, false) or ally.find_child("RedrawOpening*", true, false):
		_fail("队友的起手牌只能查看")
		return false
	var keep: Dictionary = training.snapshot.actions.filter(func(move: Dictionary) -> bool: return move.type == "KEEP_OPENING")[0]
	training._act(int(keep.index))
	if not await _wait_until(func() -> bool: return not training.waiting and is_instance_valid(training.handoff_panel)):
		_fail("四席训练没有提示交接给队友")
		return false
	if not training.snapshot.hand.is_empty() or training.snapshot.handoff.seat != "p3":
		_fail("玩家交接泄漏了手牌或交接给错误席位")
		return false
	training._send("/handoff", HTTPClient.METHOD_POST, {"revision": training.snapshot.revision})
	if not await _wait_until(func() -> bool: return training.snapshot.handSeat == "p3" and not training.waiting):
		_fail("四席训练没有交接到队友起手")
		return false
	keep = training.snapshot.actions.filter(func(move: Dictionary) -> bool: return move.type == "KEEP_OPENING")[0]
	training._act(int(keep.index))
	if not await _wait_until(func() -> bool: return training.snapshot.phase == "action" and not training.waiting and not training.playback):
		_fail("真人与电脑起手未全部完成")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		var arena: Control = training.arena
		if not _fits(arena, Rect2(Vector2.ZERO, dimensions)):
			_fail("2v2 战场超出窗口：%s。%s" % [dimensions, arena.size])
			return false
		for pair in [[training.enemy, training.enemy_partner], [training.friendly, training.friendly_partner]]:
			if pair[0].get_global_rect().intersects(pair[1].get_global_rect()):
				_fail("2v2 席位互相覆盖")
				return false
		for seat in ["p1", "p2", "p3", "p4"]:
			for lane in ["left", "middle", "right"]:
				var marker: Control = training.anchors.get(seat + ":lane:" + lane)
				if not is_instance_valid(marker) or not _fits(marker, arena.get_global_rect()):
					_fail("2v2 缺少可见随从槽：%s %s" % [seat, lane])
					return false
	return await _verify_piles(training)


func _verify_piles(training: Control) -> bool:
	var original: Dictionary = training.snapshot
	var fixture: Dictionary = original.duplicate(true)
	fixture.erase("choice")
	fixture.erase("handoff")
	var seat: String = fixture.handSeat
	var card := {"id": "test-pile-card", "art": "classic-09", "name": "密谋禁令", "kind": "游戏牌", "description": "牌张说明"}
	fixture.players[seat].knownDeck = [card.merged({"count": 2, "uncertain": true})]
	fixture.players[seat].discard = []
	for index in range(41):
		fixture.players[seat].discard.append(card.merged({"id": "discard-%d" % index}, true))
	fixture.removedCards = [card.merged({"id": "removed-card", "ownerName": "测试牌手"}, true)]
	training.snapshot = fixture
	training._render()
	for frame in range(4):
		await process_frame
	var piles: Control = training.battle_piles
	var arena: Rect2 = training.arena.get_global_rect()
	if training.removed_pile.get_global_rect().intersects(training.log_scroll.get_global_rect()):
		_fail("移出对局按钮遮住事件日志")
		return false
	var seats := ["p1", "p2", "p3", "p4"] if fixture.team else ["p1", "p2"]
	for player_seat in seats:
		var deck: Button = training.anchors[player_seat + ":deck"]
		var discard: Button = training.anchors[player_seat + ":discard"]
		if not _siblings_fit(deck.get_parent()) or not _fits(deck, arena) or not _fits(discard, arena):
			_fail("牌堆缩略图与相邻战场控件重叠 · " + player_seat)
			return false
	var deck_button: Button = training.anchors[seat + ":deck"]
	var discard_button: Button = training.anchors[seat + ":discard"]
	var deck_preview: Control = deck_button._make_custom_tooltip(deck_button.tooltip_text)
	var discard_preview: Control = discard_button._make_custom_tooltip(discard_button.tooltip_text)
	var valid_previews: bool = (
		deck_button.thumbnails.size() == mini(4, int(fixture.players[seat].deck))
		and deck_preview.get_child(0).get_child(2).get_child(0).get_child(2).text == "×2（？）"
		and discard_button.thumbnails.size() == 3 and discard_button.cards[0].id == "discard-40"
		and discard_preview.get_child(0).get_child(1).get_child_count() == 3)
	deck_preview.free()
	discard_preview.free()
	if not valid_previews:
		_fail("牌堆悬停预览缺少卡图、堆顶顺序或待确认标记")
		return false
	for entry in [[training.anchors[seat + ":deck"], 1, "test-pile-card"],
			[training.anchors[seat + ":discard"], 40, "discard-40"],
			[training.removed_pile, 1, "removed-card"]]:
		entry[0].pressed.emit()
		await process_frame
		await process_frame
		if not is_instance_valid(piles.layer) or piles.tiles.get_child_count() != entry[1] or piles.selected_id != entry[2]:
			_fail("牌堆窗口卡数、排序或默认选中项不符 · %s · %s · %s" % [entry[0].name, piles.selected_id, fixture.phase])
			return false
		if not _fits(piles.layer.get_child(0), Rect2(Vector2.ZERO, root.size)) or training.arena.get_global_rect() != arena:
			_fail("牌堆窗口超出视口或移动了战场 · %s · 窗口 %s/%s · 战场 %s/%s" %
				[piles.source, piles.layer.get_child(0).get_global_rect(), root.size, arena, training.arena.get_global_rect()])
			return false
		if piles.source == "discard":
			piles.faces["discard-39"].pressed.emit()
			if piles.selected_id != "discard-39" or piles.faces.has("discard-0"):
				_fail("弃牌窗口选牌失败或显示了最新 40 张之外的牌")
				return false
		var escape := InputEventKey.new()
		escape.pressed = true
		escape.keycode = KEY_ESCAPE
		training._input(escape)
		if is_instance_valid(piles.layer):
			_fail("无法通过 Esc 关闭牌堆窗口")
			return false
	training.snapshot = original
	training._render()
	return true


func _verify_rewind_graphics(training: Control) -> bool:
	var fx: Control = training.fx
	var saved_quality: int = fx.quality
	for tier in range(3):
		fx.quality = tier
		var effects: Array[Dictionary] = [{"cue": {"kind": "rewind-obscure"}}]
		fx.present(effects, [], 1.65)
		fx.elapsed = fx.duration
		fx._update_rewind()
		if fx.rewind_phase != "rewind-obscure" or fx.rewind.visible != (tier > 0):
			_fail("战场回溯收拢未按画质分档")
			return false
		if tier > 0 and fx.rewind_material.get_shader_parameter("progress") != 1.0:
			_fail("战场回溯切换布局前未完全遮盖")
			return false
		effects = [{"cue": {"kind": "rewind-clear"}}]
		fx.present(effects, [], 1.25)
		if tier > 0 and (not fx.rewind_material.get_shader_parameter("revealing") or
				fx.rewind_material.get_shader_parameter("distort") != (tier == 2)):
			_fail("战场回溯揭开未接入相同的画质设置")
			return false
		fx.clear_effects()
		if fx.rewind.visible or not fx.rewind_phase.is_empty():
			_fail("战场回溯结束后仍然遮挡界面")
			return false
	fx.quality = saved_quality
	return true


func _verify_offline_menu(training: Control) -> bool:
	if not await _wait_until(func() -> bool: return not training.waiting and not training.playback):
		_fail("2v2 演出未结束，无法验收返回大厅")
		return false
	training._open_offline_menu("challenge")
	if not await _wait_until(func() -> bool:
		return is_instance_valid(training.offline_menu) and not training.waiting and training.offline_menu.data.has("levels")):
		var detail: String = training.offline_menu.feedback.text if is_instance_valid(training.offline_menu) else training.status.text
		_fail("挑战地图未加载 · " + detail)
		return false
	var challenge: Dictionary = training.offline_menu.data
	if challenge.pages.size() != 4 or challenge.levels.size() != 120:
		_fail("原生挑战地图与当前四页 120 关的内容不符")
		return false
	var routes: Control = training.offline_menu.find_child("ChallengeRoutes", true, false)
	var challenge_tabs: Control = training.offline_menu.find_child("ChallengeMapTabs", true, false)
	if not is_instance_valid(routes) or not is_instance_valid(challenge_tabs) or challenge_tabs.get_child_count() != 4:
		_fail("挑战页没有按网页版提供分页卡片和关卡列表")
		return false
	if not await _verify_campaign_cards(training, 30):
		return false
	training.offline_menu.open("tutorial")
	if not await _wait_until(func() -> bool: return not training.waiting and training.offline_menu.data.levels.size() == 8):
		_fail("教学关卡列表没有加载八关")
		return false
	if not await _verify_campaign_cards(training, 8):
		return false
	training._start_offline_level("tutorial", "1")
	if not await _wait_until(func() -> bool: return training.tutorial_guide.visible and not training.waiting):
		_fail("新手教学没有加载指导和实际战场")
		return false
	if training.tutorial_guide.z_index <= training.log_rail.z_index:
		_fail("教学遮罩没有盖住事件栏")
		return false
	root.size = Vector2i(1280, 800)
	await process_frame
	var count: Control = training.find_child("BattleHandCount_p1", true, false)
	if count == null or not count.is_visible_in_tree():
		_fail("教学对局缺少手牌计数")
		return false
	training._open_offline_menu("play")
	if count.is_visible_in_tree() or training.log_stack.is_visible_in_tree() or training.removed_pile.is_visible_in_tree():
		_fail("返回菜单后仍然显示战场浮层")
		return false
	training._close_offline_menu()
	if not count.is_visible_in_tree() or not training.log_stack.is_visible_in_tree():
		_fail("关闭菜单后未恢复战场浮层")
		return false
	for index in range(4):
		training.tutorial_guide.navigate(1)
		if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.lesson.index == index + 1):
			_fail("无法推进教学指导")
			return false
	var actions: Array = training.snapshot.actions
	if actions.is_empty() or actions.any(func(move: Dictionary) -> bool: return move.type != "ATTACK"):
		_fail("教学首关没有限制到正确的攻击操作")
		return false
	training._act(int(actions[0].index))
	if not await _wait_until(func() -> bool:
		return is_instance_valid(training.match_panels.outro) and training.snapshot.get("profile", {}).get("tutorialStage", 0) == 1):
		_fail("教学首关没有结算进度")
		return false
	training.match_panels.finish_outro()
	var next_lesson: Button = training.match_panels.settlement.find_child("NextLesson", true, false)
	if next_lesson == null:
		_fail("教学结算没有下一关")
		return false
	if (training.log_stack.is_visible_in_tree() or training.removed_pile.is_visible_in_tree()
			or training.find_child("BattleHandCount_p1", true, false).is_visible_in_tree()
			or training.find_child("BattleHandCount_p2", true, false).is_visible_in_tree()):
		_fail("教学结算遮罩上仍显示事件栏、移出对局或手牌计数")
		return false
	next_lesson.pressed.emit()
	if not await _wait_until(func() -> bool:
		return is_instance_valid(training.offline_menu) and not training.waiting and training.offline_menu.focus_level == "2"):
		_fail("教学结算没有自动选取第二关")
		return false
	training._open_offline_menu("replay")
	training._send("/replay", HTTPClient.METHOD_GET)
	if not await _wait_until(func() -> bool: return not training.waiting and not training.replay_data.is_empty()):
		_fail("教学录像无法生成")
		return false
	training._send("/replay/open", HTTPClient.METHOD_POST, {"text": training.replay_data})
	if not await _wait_until(func() -> bool: return not training.waiting and training.replay_transport.visible):
		_fail("原生录像播放器未加载实际对局")
		return false
	var current: Dictionary = training.replay_transport.current
	training._request_replay_frame(int(current.last), "p1", false)
	if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.phase == "ended"):
		_fail("原生录像无法跳到结算帧")
		return false
	training._end_replay()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.offline_menu) and not training.waiting):
		_fail("无法返回原生回放库")
		return false
	return true


func _verify_campaign_cards(training: Control, expected: int) -> bool:
	var menu: Control = training.offline_menu
	var dock: Control = menu.find_child("ChallengeDetails", true, false)
	var tiles: Array[Node] = menu.find_children("ChallengeStage_*", "Button", true, false)
	if tiles.size() != expected or dock == null:
		_fail("关卡卡片或详情区未完整加载")
		return false
	var saved_size := root.size
	for dimensions in [Vector2i(2560, 1370), Vector2i(1440, 900), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(5):
			await process_frame
		var routes: Control = menu.find_child("ChallengeRoutes", true, false)
		if not _fits(dock, Rect2(Vector2.ZERO, dimensions)) or dock.size.y > routes.get_parent().size.y + 1 or (dimensions.x >= 1440 and dock.size.y >= routes.size.y):
			_fail("详情区未按内容收紧或超出可用空间：%s，详情 %s，列表 %s" % [dimensions, dock.get_global_rect(), routes.get_global_rect()])
			return false
		for tile: Button in tiles:
			var badge: Label = tile.find_child("PackBadge", true, false)
			if badge.text.strip_edges().is_empty():
				continue
			var font: Font = badge.get_theme_font("font")
			var needed := font.get_string_size(badge.text, HORIZONTAL_ALIGNMENT_LEFT, -1, badge.get_theme_font_size("font_size")).x
			if badge.autowrap_mode != TextServer.AUTOWRAP_OFF or not _fits(badge, tile.get_global_rect()) or badge.size.x < needed:
				_fail("第 %s 关卡包奖励串行或越过卡片：%s" % [tile.name, dimensions])
				return false
		var selection: Button = tiles[-1]
		selection.button_pressed = true
		selection.pressed.emit()
		if not menu.find_child("ChallengeStart", true, false).disabled:
			_fail("预览锁定关卡时仍可开始")
			return false
		var label: Label = selection.find_child("StageTitle", true, false)
		var fill: Color = selection.get_theme_stylebox("pressed").bg_color
		if training.ui_theme._contrast(label.get_theme_color("font_color"), fill) < 4.5:
			_fail("选中卡片的标题对比度不足")
			return false
	root.size = saved_size
	return true


func _verify_offline_surfaces(training: Control) -> bool:
	var menu: Control = training.offline_menu
	menu.page_name = "home"
	menu._home()
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		var title: Label = menu.find_child("HomeTitle", true, false)
		var english_title: Label = menu.find_child("EnglishGameTitle", true, false)
		if english_title == null or english_title.text != "The Spark of Dimensions":
			_fail("大厅的游戏英文名称不正确")
			return false
		var missions: PanelContainer = menu.find_child("HomeMissions", true, false)
		var play: Button = menu.find_child("Cover_start-game", true, false)
		var plaza_cover: Button = menu.find_child("Cover_plaza", true, false)
		if not menu.wallpaper.visible or not menu.wallpaper.texture:
			_fail("原生大厅没有加载当前主题的背景")
			return false
		if not _siblings_fit(play.get_parent()) or not _siblings_fit(missions.get_parent()) \
				or not _fits(missions, Rect2(Vector2.ZERO, dimensions)) or not _fits(play, Rect2(Vector2.ZERO, dimensions)):
			_fail("大厅入口或任务栏溢出或重叠：%s" % dimensions)
			return false
		if play.get_global_rect().position.y < title.get_global_rect().end.y or absf(plaza_cover.size.x - play.size.x) > 1:
			_fail("大厅入口与标题间距或双入口尺寸不一致：%s" % dimensions)
			return false
		var links: Container = menu.find_child("HomeLinks", true, false)
		if (links.get_children().filter(func(node): return node is Button).map(func(button): return str(button.name)) != ["Home_builder", "Home_lottery", "Home_backpack", "Home_replay", "Home_settings"]
				or not menu.find_child("HomeProfile", true, false).visible or not menu.find_child("HomeMusic", true, false).visible):
			_fail("大厅快捷入口没有按网页版归位")
			return false
		if training.log_stack.is_visible_in_tree() or training.removed_pile.is_visible_in_tree():
			_fail("大厅仍显示战斗事件栏或移出对局按钮")
			return false
	menu.open("plaza")
	if not await _wait_until(func() -> bool:
		return is_instance_valid(menu.plaza) and menu.plaza.latest.has("tables") and not training.waiting):
		_fail("原生广场没有加载地图")
		return false
	var plaza: Control = menu.plaza
	await process_frame
	if plaza.map_count.autowrap_mode != TextServer.AUTOWRAP_OFF or plaza.map_count.size.x < plaza.map_count.get_minimum_size().x:
		_fail("广场人数被挤窄导致标题竖排")
		return false
	var gate: Button = plaza.find_child("portal-game-hall", true, false)
	if gate == null or not gate.is_visible_in_tree() or not plaza.find_child("portal-casual", true, false):
		_fail("广场缺少与网页版对应的地图入口")
		return false
	for mode in ["casual", "ranked", "arena", "activity"]:
		plaza.find_child("portal-" + mode, true, false).pressed.emit()
		if not await _wait_until(func() -> bool: return menu.page_name == "format"):
			_fail("广场传送门未打开模式页面 · " + mode)
			return false
		var back: Button = menu.find_child("ReturnHome", true, false)
		if back.text != "返回广场":
			_fail("广场传送门没有显示返回广场")
			return false
		if mode == "casual":
			back.pressed.emit()
		else:
			var escape := InputEventKey.new()
			escape.keycode = KEY_ESCAPE
			escape.pressed = true
			training._input(escape)
		if not await _wait_until(func() -> bool: return is_instance_valid(menu.plaza) and menu.plaza.latest.has("tables") and not training.waiting):
			_fail("无法从模式页面返回广场 · " + mode)
			return false
		plaza = menu.plaza
	for team in [false, true]:
		if not await _verify_plaza_wager(training, team):
			return false
	menu = training.offline_menu
	plaza = menu.plaza
	if not await _wait_until(func() -> bool: return plaza.latest.has("tables") and not training.waiting):
		_fail("退出观战后广场没有重新加载")
		return false
	gate = plaza.find_child("portal-game-hall", true, false)
	gate.pressed.emit()
	if not await _wait_until(func() -> bool: return plaza.area == "game-hall" and not training.waiting):
		_fail("无法通过广场进入游戏厅")
		return false
	if not plaza.find_child("portal-square", true, false):
		_fail("游戏厅缺少通往广场的左侧出口")
		return false
	var table: Dictionary
	for entry: Dictionary in plaza.latest.tables:
		if entry.get("game", "") == "round-table":
			table = entry
			break
	if table.is_empty():
		_fail("游戏厅缺少阿瓦隆桌")
		return false
	await process_frame
	var map_bounds: Rect2 = plaza.map.get_global_rect()
	plaza._approach(table, "阿瓦隆")
	await process_frame
	if (plaza.map.get_global_rect() != map_bounds or not plaza.window_slot.visible
			or absf(plaza.window_slot.get_global_rect().end.x - plaza.window_slot.get_parent_control().get_global_rect().end.x + 12.0) > 1.0):
		_fail("打开桌子导致地图重新排版")
		return false
	if not await _wait_until(func() -> bool:
		var own: Dictionary = plaza._actor(plaza.latest.get("self", ""))
		return not training.waiting and not own.is_empty() and Time.get_unix_time_from_system() * 1000.0 >= float(own.motion.end)):
		_fail("玩家没有走到游戏桌")
		return false
	plaza._table("join", {})
	if not await _wait_until(func() -> bool: return plaza.table_mode == "table" and not training.waiting):
		_fail("玩家无法在阿瓦隆桌入座")
		return false
	plaza._table("round-table-setup", {"setup": {"size": 10, "optional": ["mordred", "oberon"], "lake": true}})
	if not await _wait_until(func() -> bool:
		return not training.waiting and plaza.table_view.get("roundTableSetup", {}).get("size", 0) == 10):
		_fail("十人阿瓦隆的配置未应用")
		return false
	plaza._table("start", {})
	if not await _wait_until(func() -> bool:
		return not training.waiting and plaza.table_view.has("state") and plaza.table_view.state.game == "round-table"):
		_fail("游戏厅无法开出实际的阿瓦隆对局")
		return false
	var seats: GridContainer = plaza.find_child("PlazaPlayerSeats", true, false)
	if seats == null or seats.get_child_count() != 10 or not plaza.window_slot.visible or plaza.map.get_global_rect() != map_bounds:
		_fail("阿瓦隆开局后没有切到十席游戏桌界面")
		return false
	menu.open("builder")
	if not await _wait_until(func() -> bool: return not training.waiting and is_instance_valid(training.deck_editor)):
		_fail("图鉴未加载")
		return false
	if not training.deck_editor.cards.values().any(func(entry: Dictionary) -> bool: return entry.get("name", "") == "宗师" and entry.has("catalogOnly")):
		_fail("图鉴没有正确区分仅图鉴展示的随从")
		return false
	var skin_tab: Button = training.deck_editor.find_child("DeckSkinCatalogueTab", true, false)
	if not is_instance_valid(skin_tab):
		_fail("构筑与图鉴没有共享同一入口")
		return false
	skin_tab.pressed.emit()
	if not training.deck_editor.find_child("DeckSkinCatalogue", true, false).visible:
		_fail("无法在构筑与图鉴中查看牌手皮肤")
		return false
	var skin: Dictionary = training.deck_editor.catalogue.skins[0]
	training.deck_editor._show_skin_art(skin)
	var full: TextureRect = training.deck_editor.find_child("OriginalSkinArt", true, false)
	if not is_instance_valid(full) or not full.texture or full.texture.get_width() <= 360:
		_fail("牌手原画仍然使用小尺寸缩略图")
		return false
	training.deck_editor.request_close()
	if is_instance_valid(training.deck_editor.artwork_dialog):
		_fail("Esc 没有先关闭牌手原画")
		return false
	training._close_deck_editor()
	await _wait_until(func() -> bool: return not training.waiting)
	menu.open("lottery")
	if not await _wait_until(func() -> bool: return not training.waiting and is_instance_valid(menu.reveal_all)):
		_fail("抽卡页面未加载")
		return false
	var sample: Dictionary = menu.data.duplicate()
	sample.prizes = [{"type": "unit", "art": "classic-kc", "name": "凯文博士"},
		{"type": "skin", "art": "skin-Steven", "name": "史蒂文"}]
	menu.receive(sample, true)
	if not await _wait_until(func() -> bool: return is_instance_valid(menu.reveal_all) and not menu.reveal_all.disabled):
		_fail("抽卡奖励动画没有开放翻牌")
		return false
	menu.reveal_all.pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(menu.prize_overlay)):
		_fail("皮肤奖励未进入放大揭晓队列")
		return false
	if menu.shown_prizes.size() != 2 or not menu.reveal_all.disabled:
		_fail("全部翻开没有逐项登记奖励")
		return false
	menu.prize_overlay.pressed.emit()
	menu.open("music")
	if training.music.entries.size() < 19:
		_fail("原生音乐列表缺少游戏内置曲目")
		return false
	if training.ui_theme.themes.size() != 16:
		_fail("原生外观设置没有加载全部主题")
		return false
	var rim_count := 0
	for entry: Dictionary in training.ui_theme.themes:
		training._apply_ui_theme(entry.id)
		if not _verify_text_control_contrast(training):
			_fail("文本框、下拉菜单或选中项对比度不足 · " + str(entry.id))
			return false
		for marker in ["table", "table-game", "table-watch", "table-wait", "portal"]:
			if not training._portrait("plaza-marker-%s-%s" % [entry.id, marker]):
				_fail("广场主题牌桌或传送门素材缺失 · " + str(entry.id))
				return false
		if entry.has("rim"):
			if not training._portrait(entry.rim):
				_fail("主题窗口边框资源缺失 · " + str(entry.id))
				return false
			rim_count += 1
		var popup: StyleBoxFlat = training.theme.get_stylebox("panel", "PopupMenu")
		var ink: Color = training.theme.get_color("font_color", "PopupMenu")
		if not training.table_stage.draw.is_connected(training._draw_table_surface) or training.ui_theme._contrast(ink, popup.bg_color) < 3.8:
			_fail("主题窗口或下拉菜单对比度不足 · " + str(entry.id))
			return false
		var felt: GradientTexture2D = training._table_gradient(
			training.ui_theme.color("panel", Color("#0d1b2e")), training.ui_theme.color("edge", Color("#395674")))
		for position in [0.0, 0.12, 0.24, 0.46, 0.68, 0.84, 1.0]:
			if training.ui_theme._contrast(training.ui_theme.foreground(training.TEXT), felt.gradient.sample(position)) < 4.5:
				_fail("主题战场文字与底色对比度不足 · " + str(entry.id))
				return false
		await process_frame
		menu.open("play")
		var title: Label = menu.page_title
		var surface := training._text_surface_at(title) as Color
		for label: Label in [title, menu.coins]:
			if surface.a <= 0.0 or training.ui_theme._contrast(label.get_theme_color("font_color"), surface) < 4.5:
				_fail("从大厅进入模式时页头文字对比度不足 · " + str(entry.id))
				return false
		menu._choose_mode("training")
		for button: Button in menu.page_title.get_parent().find_children("*", "Button", false, false):
			if button.visible and not _verify_button_contrast(training, button):
				_fail("对战人数页头的按钮状态对比度不足 · " + str(entry.id))
				return false
	if rim_count != 15:
		_fail("窗口边框应包含 15 套美术和一套简约线框")
		return false
	training._apply_ui_theme("sci-fi")
	for language in ["en", "zh-CN"]:
		training.locale = language
		training._translate_controls()
		training._send("/language", HTTPClient.METHOD_POST, {"locale": language})
		if not await _wait_until(func() -> bool:
			return not training.waiting and root.title == ("The Spark of Dimensions" if language == "en" else "次元召唤")):
			_fail("原生语言设置没有更新中文和英文界面")
			return false
	for screen in ["home", "settings", "profile", "missions", "arcade", "backpack", "rules", "replay"]:
		menu.open(screen)
		if not await _wait_until(func() -> bool: return not training.waiting and menu.body.get_child_count() > 0):
			_fail("原生界面未能打开：" + screen)
			return false
		if screen in ["profile", "missions", "arcade"]:
			await process_frame
			var dialog: Control = menu.find_child("Auxiliary" + screen, true, false)
			if not is_instance_valid(dialog) or not _fits(dialog, Rect2(Vector2.ZERO, root.size)):
				_fail("大厅的居中窗口在窄窗口溢出：" + screen)
				return false
		if screen == "arcade":
			var games: HBoxContainer = menu.find_child("ArcadeTabs", true, false)
			if games.get_child_count() != 3:
				_fail("小游戏缺少切换标签")
				return false
			games.get_child(1).pressed.emit()
			if menu.arcade_mode != "race":
				_fail("小游戏没有切换到猜拳比赛")
				return false
		for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
			root.size = dimensions
			for frame in range(3):
				await process_frame
			if not _fits(menu, Rect2(Vector2.ZERO, dimensions)):
				_fail("%s 界面没有适配 %s：%s" % [screen, dimensions, menu.size])
				return false
	return true


func _verify_plaza_wager(training: Control, team: bool) -> bool:
	var plaza: Control = training.offline_menu.plaza
	var offered := func(entry: Dictionary) -> bool:
		return entry.has("teamRoom") == team and entry.get("match", {}).get("open", false)
	if not await _wait_until(func() -> bool: return not training.waiting and plaza.latest.get("tables", []).any(offered)):
		_fail("广场没有开放可下注的对局 · 2v2=%s" % team)
		return false
	var table: Dictionary = plaza.latest.tables.filter(offered)[0]
	plaza._approach(table, "验收牌桌")
	await process_frame
	var bounds: Rect2 = plaza.map.get_global_rect()
	plaza.dock_toggle.pressed.emit()
	await process_frame
	if not plaza.window_slot.visible or plaza.dock_contents.visible or plaza.map.get_global_rect() != bounds:
		_fail("牌桌详情最小化后没有保留标题，或移动了地图")
		return false
	plaza.dock_toggle.pressed.emit()
	await process_frame
	if not plaza.dock_contents.visible or not is_instance_valid(plaza.wager_amount):
		_fail("重新展开没有恢复原牌桌详情")
		return false
	var balance: int = plaza.coins
	var revision: int = training.snapshot.revision
	plaza.wager_side.select(1)
	plaza.wager_amount.text = "7"
	plaza.wager_amount.text_changed.emit("7")
	var submit: Button = plaza.find_child("PlazaWagerSubmit", true, false)
	if submit.disabled:
		_fail("有余额和有效下注金额时提交被禁用")
		return false
	if not training.waiting:
		plaza._poll()
	submit.pressed.emit()
	if not await _wait_until(func() -> bool:
		return training.snapshot.get("spectator", false) and training.snapshot.team == team and not training.waiting and not training.playback):
		_fail("成功下注后没有自动进入观战 · 2v2=%s，%s" % [team, plaza.message.text if is_instance_valid(plaza) else training.status.text])
		return false
	if int(training.plaza_restore.profile.coins) != balance - 7:
		_fail("下注后的余额没有立即扣除实际金额")
		return false
	var step: Dictionary = {"board": training.board_view, "cues": [], "areas": [], "sounds": [], "duration": 8000, "contactAt": 0}
	training._play_events([step])
	training._send_plaza_battle({"operation": "poll"})
	training.battle_exit.pressed.emit()
	training.battle_exit.pressed.emit()
	if not await _wait_until(func() -> bool:
		return (is_instance_valid(training.offline_menu) and is_instance_valid(training.offline_menu.plaza)
			and training.offline_menu.plaza.latest.has("tables") and not training.waiting)):
		_fail("下注观看的对局无法正常退出")
		return false
	if training.plaza_battle_active or training.playback or not training.plaza_timer.is_stopped() or training.snapshot.revision != revision:
		_fail("退出观战后仍在轮询或未还原原本的对局")
		return false
	if training.offline_menu.plaza.table_id != int(table.id) or not training.offline_menu.plaza.window_slot.visible:
		_fail("退出观战后没有恢复下注的桌况窗口")
		return false
	return true


func _verify_deck_editor(training: Control) -> bool:
	training.deck_picker_button.pressed.emit()
	if not await _wait_until(func() -> bool:
		return is_instance_valid(training.deck_menu) and not training.waiting):
		_fail("原生套牌选择入口没有加载")
		return false
	training.deck_editor_button.pressed.emit()
	if not await _wait_until(func() -> bool:
		return is_instance_valid(training.deck_editor) and training.deck_editor.gallery != null and not training.waiting):
		_fail("原生套牌构筑入口没有加载")
		return false
	var editor: Control = training.deck_editor
	editor.find_child("NewNativeDeck", true, false).pressed.emit()
	var first_card: Dictionary = editor.cards[editor.filtered_ids[0]]
	var unit_tiles: Array[Button] = []
	var game_tiles: Array[Button] = []
	for id: String in editor.filtered_ids:
		var card: Dictionary = editor.cards[id]
		if card.pack == first_card.pack:
			if card.kind == "unit":
				unit_tiles.append(editor.gallery_tiles[id])
			else:
				game_tiles.append(editor.gallery_tiles[id])
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		if not _fits(editor, Rect2(Vector2.ZERO, dimensions)) or not _fits(editor.use_button, editor.get_global_rect()):
			_fail("原生构筑界面或操作按钮超出窗口：%s。构筑尺寸 %s" % [dimensions, editor.size])
			return false
		for column in range(mini(3, unit_tiles[0].get_parent().columns)):
			var unit_tile := unit_tiles[column]
			var game_tile := game_tiles[column]
			if not is_equal_approx(unit_tile.global_position.x, game_tile.global_position.x) or not is_equal_approx(unit_tile.size.x, game_tile.size.x):
				_fail("同一卡包的随从牌与游戏牌列宽或位置不一致：%s" % dimensions)
				return false
	var art_card: Dictionary = editor.cards["classic-duoluolisi"]
	var tile_with_art: Button = editor.gallery_tiles[art_card.id]
	tile_with_art.pressed.emit()
	if editor.card_art_trigger.disabled or not editor.card_art_trigger.has_meta("ui_feedback_connected"):
		_fail("右侧卡绘没有原画入口或点击音效")
		return false
	editor.card_art_trigger.pressed.emit()
	var original: TextureRect = editor.find_child("OriginalCardArt", true, false)
	var next_art: Button = editor.find_child("ArtworkNext", true, false)
	if original == null or original.texture == null or original.texture.get_width() <= 360 or next_art == null or next_art.disabled:
		_fail("原画预览没有打开高分辨率原画和衍生卡绘分页")
		return false
	var original_art := original.texture
	for index in range(1, art_card.artworkPages.size()):
		next_art.pressed.emit()
		if original.texture == null or original.texture == original_art:
			_fail("衍生卡绘翻页后没有载入相应的原图")
			return false
	editor.request_close()
	if is_instance_valid(editor.artwork_dialog) or not is_instance_valid(training.deck_editor):
		_fail("关闭卡绘预览应留在构筑界面")
		return false
	if not FileAccess.file_exists("res://generated/audio/ui-button.wav") or not FileAccess.file_exists("res://generated/audio/ui-field.wav"):
		_fail("原生界面通用点击音效未生成")
		return false
	editor.name_field.text = "后台验收 · 草稿"
	editor.name_field.text_changed.emit(editor.name_field.text)
	editor.kind.select(2)
	editor._filter()
	var tile: Button = editor.gallery_tiles[editor.filtered_ids[0]]
	var double_click := InputEventMouseButton.new()
	double_click.button_index = MOUSE_BUTTON_LEFT
	double_click.pressed = true
	double_click.double_click = true
	tile.gui_input.emit(double_click)
	if editor.draft.units.size() != 1:
		_fail("构筑卡库没有向草稿加入随从")
		return false
	editor.request_close()
	if not is_instance_valid(editor.confirmation):
		_fail("离开编辑中的草稿没有提示")
		return false
	for frame in range(3):
		await process_frame
	if not _fits(editor.confirmation, editor.get_global_rect()):
		_fail("未保存确认界面超出构筑区域")
		return false
	editor.request_close()
	editor.save_button.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and not editor.saved.is_empty()):
		_fail("原生构筑草稿无法保存：%s" % editor.notice.text)
		return false
	if not editor.use_button.disabled:
		_fail("不完整草稿可以进入训练")
		return false
	var draft_id: String = editor.saved.id
	editor._import_code(editor.examples[0].code)
	if not await _wait_until(func() -> bool:
		return not training.waiting and editor.saved.is_empty() and editor.draft.cards.size() == 20):
		_fail("构筑界面无法从示例套牌码新建：%s" % editor.notice.text)
		return false
	editor.name_field.text = "后台验收 · 完整套牌"
	editor.name_field.text_changed.emit(editor.name_field.text)
	editor.save_button.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and not editor.use_button.disabled):
		_fail("完整套牌无法用于训练：%s" % editor.notice.text)
		return false
	var playable_id: String = editor.saved.id
	var original_version: String = editor.saved.version
	var original_units: Array = editor.draft.units.duplicate()
	editor._move(0, 1)
	editor.name_field.text = "后台验收 · 换位"
	editor.name_field.text_changed.emit(editor.name_field.text)
	editor.save_button.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and editor.saved.version != original_version):
		_fail("原生构筑无法编辑现有套牌")
		return false
	editor.use_button.pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.deck_menu) and not training.waiting):
		_fail("用这套训练按钮没有打开套牌选择")
		return false
	if training.deck_list[training.deck_picks.p1.selected].id != playable_id or training.deck_list.any(func(deck: Dictionary) -> bool: return deck.id == draft_id):
		_fail("训练选牌没有选中保存的套牌，或包含无效草稿")
		return false
	for button: Button in training.deck_menu.find_children("*", "Button", true, false):
		if button.text == "开始新对局":
			button.pressed.emit()
			break
	if not await _wait_until(func() -> bool:
		return not is_instance_valid(training.deck_menu) and training.snapshot.decks.p1.id == playable_id):
		_fail("保存的原生套牌无法开始 1v1")
		return false
	var lineup: Array = training.snapshot.players.p1.units.map(func(unit: Dictionary) -> String: return unit.art)
	if lineup != [original_units[1], original_units[0], original_units[2]]:
		_fail("实际对局套牌没有保持编辑时的随从站位")
		return false
	return true


func _drag(training: Control, face: Button, destination: Vector2, recording: bool) -> void:
	var origin := face.get_global_rect().get_center()
	var press := InputEventMouseButton.new()
	press.button_index = MOUSE_BUTTON_LEFT
	press.pressed = true
	press.position = origin
	if recording:
		await create_timer(0.35).timeout
	training._input(press)
	for step in range(1, 21 if recording else 2):
		var motion := InputEventMouseMotion.new()
		motion.position = origin.lerp(destination, step / 20.0 if recording else 1.0)
		training._input(motion)
		if recording:
			await create_timer(0.027).timeout
	var release := InputEventMouseButton.new()
	release.button_index = MOUSE_BUTTON_LEFT
	release.position = destination
	training._input(release)


func _verify_layout(training: Control) -> bool:
	var original_hand: Array = training.snapshot.hand
	if original_hand.is_empty():
		_fail("起手没有卡牌")
		return false
	if training.log_rail.is_visible_in_tree() or not training.opening_view.is_visible_in_tree():
		_fail("1v1 起手选牌暴露了左侧事件日志")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		if not _fits(training.opening_view, Rect2(Vector2.ZERO, dimensions)) or not _siblings_fit(training.opening_view):
			_fail("起手牌组超出窗口或互相覆盖：%s，实际 %s" % [dimensions, training.opening_view.get_global_rect()])
			return false
	var test_hand: Array = []
	for index in range(7):
		var card: Dictionary = original_hand[index % original_hand.size()].duplicate()
		if training._portrait(card.art) == null:
			_fail("无法加载真实起手卡绘")
			return false
		card.id = "layout-test-%d" % index
		test_hand.append(card)
	var opening_snapshot: Dictionary = training.snapshot
	training.snapshot = opening_snapshot.duplicate()
	training.snapshot.phase = "action"
	training.snapshot.erase("opening")
	training.snapshot.hand = test_hand
	training._render()
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		var columns := training.find_child("BattleColumns", true, false)
		var screen := Rect2(Vector2.ZERO, dimensions)
		if not _fits(columns, screen) or not _fits(training.hand, screen):
			_fail("战场或手牌超出窗口：%s，实际战场 %s，手牌 %s" % [dimensions, columns.get_global_rect(), training.hand.get_global_rect()])
			return false
		if not _siblings_fit(columns) or not _siblings_fit(training.hand):
			_fail("战场、侧栏或七张手牌互相覆盖：%s" % dimensions)
			return false
		for lanes: HBoxContainer in training.find_children("CardLanes", "HBoxContainer", true, false):
			if not _siblings_fit(lanes):
				_fail("随从与影像栏互相覆盖：%s" % dimensions)
				return false
		for face: Button in training.selection_buttons:
			if face.size.y < 42 or not is_equal_approx(face.size.x / face.size.y, 0.75) or not _fits(face, screen):
				_fail("卡面超出战场或比例错误：%s，卡面 %s" % [dimensions, face.get_global_rect()])
				return false
	root.size = Vector2i(1280, 800)
	training.snapshot = opening_snapshot
	if not await _verify_spectator_opening_layout(training):
		return false
	training._render()
	return true


func _verify_spectator_opening_layout(training: Control) -> bool:
	var original: Dictionary = training.snapshot
	var cards: Array = original.opening.groups[0].cards
	for mode: String in ["solo", "team-public", "team-full"]:
		var team := mode != "solo"
		var full := mode == "team-full"
		var fixture := original.duplicate(true)
		fixture.erase("opening")
		fixture.erase("teamOpening")
		fixture.team = team
		fixture.spectator = true
		if full:
			fixture.spectatorOpeningVisibility = "full"
		var offers := {}
		for seat: String in (["p1", "p2", "p3", "p4"] if team else ["p1", "p2"]):
			if not fixture.players.has(seat):
				fixture.players[seat] = {"name": seat, "friendly": seat == "p3"}
			var groups := []
			for index in range(3):
				var group := {"size": cards.size()}
				if full or seat == "p1" and not team:
					group.cards = cards
				groups.append(group)
			offers[seat] = {"confirmed": seat == "p1", "groups": groups}
		fixture.spectatorOpening = offers
		training.snapshot = fixture
		training._render_opening()
		await process_frame
		await process_frame
		var seats := training.opening_view.find_child("SpectatorOpeningSeats", true, false) as GridContainer
		if not seats or seats.get_child_count() != offers.size() or seats.columns != (2 if team else 1) or not _siblings_fit(seats):
			_fail("观战起手没有按席位排版，或席位互相覆盖")
			return false
		var allowed_faces := 36 if full else (9 if not team else 0)
		var faces := seats.find_children("OpeningCardFace", "Control", true, false)
		var backs := seats.find_children("OpeningCardBack", "Control", true, false)
		if faces.size() != allowed_faces or backs.size() != offers.size() * 9 - allowed_faces or seats.find_child("KeepOpening*", true, false) or training.log_rail.is_visible_in_tree():
			_fail("观战起手泄漏了隐藏牌、操作按钮或事件日志")
			return false
		if not faces.is_empty():
			var face := faces.back() as Control
			face.mouse_entered.emit()
			if not training.card_detail_scroll.is_visible_in_tree() or not training.note.text.contains(cards.back().description):
				_fail("观战起手悬停没有显示牌名和描述")
				return false
			face.mouse_exited.emit()
			if training.card_detail_scroll.visible:
				_fail("移出起手牌后描述窗口仍可见")
				return false
	training.snapshot = original
	return true


func _verify_deck_picker(training: Control) -> bool:
	training.deck_picker_button.pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.deck_menu) and not training.waiting):
		_fail("原生套牌入口未打开")
		return false
	if training.deck_list.size() < 2:
		_fail("没有加载已发布的示例套牌")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		if not _fits(training.deck_menu, Rect2(Vector2.ZERO, dimensions)):
			_fail("套牌选择超出窗口：%s" % dimensions)
			return false
	root.size = Vector2i(1280, 800)
	var missing := PackedStringArray()
	for deck: Dictionary in training.deck_list:
		for card: Dictionary in deck.units + deck.cards:
			if training._portrait(card.art) == null and card.art not in missing:
				missing.append(card.art)
	if not missing.is_empty():
		_fail("示例套牌缺少卡绘：" + ", ".join(missing))
		return false
	var original: Dictionary = training.deck_list[1]
	training.deck_code.text = "invalid"
	training._send_deck_selection("/new-match")
	var original_revision: int = int(training.snapshot.revision)
	if not await _wait_until(func() -> bool: return not training.waiting and not training.deck_error.text.is_empty()):
		_fail("无效套牌码没有给出错误")
		return false
	if int(training.snapshot.revision) != original_revision:
		_fail("无效套牌码改变了当前对局")
		return false
	training.deck_code.text = original.code
	training._send_deck_selection("/inspect-decks")
	if not await _wait_until(func() -> bool: return not training.waiting and training.deck_error.text.is_empty()):
		_fail("无法预览网页版套牌码")
		return false
	training.deck_picks.p2.select(1)
	training.deck_order.select(1)
	training._send_deck_selection("/new-match")
	if not await _wait_until(func() -> bool:
		return not training.waiting and not is_instance_valid(training.deck_menu) and int(training.snapshot.revision) > original_revision):
		_fail("无法用导入套牌和所选对手开始训练")
		return false
	if training.snapshot.decks.p1.id != "imported" or training.snapshot.decks.p2.id != original.id or training.snapshot.firstSeat != "p2":
		_fail("导入套牌、对手套牌或先后手没有应用到规则引擎")
		return false
	return true


func _verify_unit_drag_variants(training: Control) -> bool:
	var revision := int(training.snapshot.revision)
	training._send("/new-match", HTTPClient.METHOD_POST,
		{"revision": revision, "player": "native-sample", "rival": "native-sample", "first": "p1"})
	if not await _wait_until(func() -> bool:
		return not training.waiting and training.snapshot.phase == "setup" and int(training.snapshot.revision) > revision):
		_fail("无法启动换位及技能测试对局")
		return false
	training.find_child("KeepOpening0", true, false).pressed.emit()
	if not await _wait_until(func() -> bool: return _can_act(training)):
		_fail("换位及技能测试未进入首回合")
		return false
	var doctor: Dictionary = training.snapshot.players.p1.units[1]
	var center: Button = training.anchors[doctor.id]
	training._begin_drag(center.get_global_rect().get_center())
	training._move_drag(training.enemy.get_global_rect().get_center())
	training._cancel_drag()
	if not training.drag.is_empty() or center.modulate.a != 1.0 or not training.fx.stretches.is_empty():
		_fail("取消拖拽留下了卡面或落点残影")
		return false
	await _drag(training, center, training.enemy.get_global_rect().get_center(), false)
	if not await _wait_until(func() -> bool:
		return _can_act(training) and training.snapshot.players.p1.units[1].get("status") == "ALIVE"):
		_fail("凯文博士未成功拖入场")
		return false
	var actions: Array = training.snapshot.actions
	if not actions.any(func(action): return action.type == "ACTIVE_SKILL" and action.source == doctor.id):
		_fail("未找到凯文博士的主动技能")
		return false
	revision = int(training.snapshot.revision)
	await _drag(training, training.anchors[doctor.id], training.hand.get_global_rect().get_center(), false)
	if not await _wait_until(func() -> bool: return _can_act(training) and int(training.snapshot.revision) > revision):
		_fail("向下拖拽没有发动主动技能")
		return false
	if not training.snapshot.presentation.any(func(step): return step.cues.any(func(cue): return cue.kind == "skill")):
		_fail("主动技能没有播放事件")
		return false
	for node in training.options.get_children():
		if node.text == "结束回合":
			node.pressed.emit()
			break
	if not await _wait_until(func() -> bool: return _can_act(training) and int(training.snapshot.turn) >= 3):
		_fail("换位测试未进入下一回合")
		return false
	var left_id: String = training.snapshot.players.p1.units[0].id
	var left_box: Rect2 = training._bounds(left_id)
	if not training._moves_for(doctor.id).any(func(move): return move.type == "SWAP" and move.lane == "left"):
		_fail("未找到中路与左路的换位指令")
		return false
	await _drag(training, training.anchors[doctor.id], left_box.get_center(), false)
	if not await _wait_until(func() -> bool:
		return _can_act(training) and training.snapshot.players.p1.units[0].id == doctor.id and training.snapshot.players.p1.units[1].id == left_id):
		_fail("拖拽换位没有交换两路随从")
		return false
	return true


func _start_with_card(training: Control, preset: String, card_id: String) -> bool:
	var revision := int(training.snapshot.revision)
	training._send("/new-match", HTTPClient.METHOD_POST,
		{"revision": revision, "player": preset, "rival": "native-sample", "first": "p1"})
	if not await _wait_until(func() -> bool:
		return not training.waiting and training.snapshot.phase == "setup" and int(training.snapshot.revision) > revision):
		return false
	for attempt in range(training.snapshot.opening.groups.size() + 1):
		var groups: Array = training.snapshot.opening.groups
		for index in range(groups.size()):
			if groups[index].cards.any(func(card): return card.art == card_id):
				var button: Button = training.find_child("KeepOpening%d" % index, true, false)
				button.pressed.emit()
				return await _wait_until(func() -> bool: return _can_act(training))
		if attempt == groups.size():
			break
		var redraw: Button = training.find_child("RedrawOpening%d" % attempt, true, false)
		redraw.pressed.emit()
		if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.opening.groups[attempt].replaced):
			return false
	return false


func _play_by_art(training: Control, art: String) -> bool:
	for card: Dictionary in training.snapshot.hand:
		if card.art != art:
			continue
		for move: Dictionary in training.snapshot.actions:
			if move.type == "PLAY_CARD" and move.source == card.id and not move.has("target"):
				var revision := int(training.snapshot.revision)
				training._act(int(move.index))
				return await _wait_until(func() -> bool: return _can_act(training) and int(training.snapshot.revision) > revision)
	return false


func _verify_battle_details(training: Control) -> bool:
	if not await _start_with_card(training, "native-sample", "classic-13") or not await _play_by_art(training, "classic-13"):
		_fail("未能布置用于验证的密文")
		return false
	var grid: GridContainer = training.find_child("OwnCipherSlots", true, false)
	if grid.get_child_count() != 4 or training.snapshot.players.p1.ciphers.size() != 1:
		_fail("己方密文槽数量不正确")
		return false
	grid.get_child(0).pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and training.snapshot.players.p1.ciphers[0].muted):
		_fail("密文按钮没有关闭询问")
		return false
	var slot: Button = training.find_child("CipherSlot0", true, false)
	if not slot.get_meta("muted") or slot.modulate == Color.WHITE or not slot.has_node("BattleCardSurface"):
		_fail("关闭询问的密文没有明确的暗色状态")
		return false
	slot.pressed.emit()
	if not await _wait_until(func() -> bool: return not training.waiting and not training.snapshot.players.p1.ciphers[0].muted):
		_fail("密文按钮没有恢复询问")
		return false

	var clean: Dictionary = training.snapshot
	training.snapshot = clean.duplicate(true)
	var unit: Dictionary = training.snapshot.players.p1.units[1]
	unit.details.keywords = [{"id": "cardImmune", "name": "魔免", "meaning": "要求避开魔免的游戏牌无法选中该角色。"}]
	unit.details.plugin = {"id": "equipped-test", "art": "wulin-16", "name": "插件", "description": "耐久验证",
		"durability": null, "maxDurability": null, "marks": ["derived"], "keywords": []}
	training._render()
	var plugin: Button = training.find_child("PluginSlot", true, false)
	if plugin == null or plugin.text != "∞" or not plugin.tooltip_text.contains("衍生") or not plugin.has_node("BattleCardSurface"):
		_fail("插件没有正确显示无限耐久及衍生属性")
		return false
	var row: HBoxContainer = plugin.get_parent()
	var keyword: Button = row.get_child(1)
	keyword.pressed.emit()
	if not is_instance_valid(training.panels.glossary_layer) or not training.panels.glossary_layer.find_children("*", "Label", true, false).any(
			func(label): return label.text.contains("无法选中")):
		_fail("随从关键词未打开对应词条")
		return false
	training.panels.close_glossary()
	training.snapshot.choice = {"key": "cipher-fixture", "label": "密文触发", "title": "是否发动",
		"cipher": {"cause": "对手的攻击", "target": "你"}, "clock": {"key": "cipher-demo", "seconds": 15},
		"options": [
			{"id": "test-cipher", "decline": false, "kind": "card", "role": "display", "name": "预谋",
				"art": "classic-13", "typeLabel": "密文", "description": "受到伤害后恢复生命"},
			{"id": "cipher:decline", "decline": true, "kind": "text", "role": "control", "label": "放弃发动", "action": "cancel"},
		]}
	training._render()
	var cipher_layer: Control = training.panels.choice_layer
	var buttons := cipher_layer.find_children("*", "Button", true, false)
	var decline := buttons.any(func(button): return button.text == "放弃发动" and not button.get_meta("mute_wave", false))
	var suppress := buttons.any(func(button): return button.text == "本次事件链不再询问" and button.get_meta("mute_wave", false))
	if not decline or not suppress:
		_fail("密文询问未区分放弃发动与本次事件链静音")
		return false
	if training.panels.choice_clock.text != "15 秒":
		_fail("密文询问倒计时没有显示")
		return false
	training.snapshot = clean
	training._render()

	if not await _start_with_card(training, "example-after-disaster", "classic-11") or not await _play_by_art(training, "classic-11"):
		_fail("未能触发军用望远镜的真实选牌")
		return false
	var layer: Control = training.panels.choice_layer
	if not is_instance_valid(layer) or training.snapshot.choice.options.size() != 4:
		_fail("原生选牌界面没有展示完整候选")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		var cards: HBoxContainer = layer.find_child("ChoiceFaces", true, false)
		if cards == null or not _siblings_fit(cards) or not _fits(cards, Rect2(Vector2.ZERO, dimensions)):
			_fail("选牌界面超出窗口或候选项互相覆盖：%s" % dimensions)
			return false
	layer.find_child("HideChoice", true, false).pressed.emit()
	if is_instance_valid(training.panels.choice_layer) or not training.snapshot.has("choice"):
		_fail("隐藏选牌窗口改变了待处理的结算")
		return false
	training.find_child("RestoreChoice", true, false).pressed.emit()
	layer = training.panels.choice_layer
	if not is_instance_valid(layer):
		_fail("无法恢复选牌窗口")
		return false
	var face: Button = layer.find_child("ChoiceFaces", true, false).get_child(0)
	face.pressed.emit()
	if not await _wait_until(func() -> bool: return _can_act(training) and not training.snapshot.has("choice")):
		_fail("从恢复后的面板选牌未完成结算")
		return false
	return true


func _verify_dice_and_result(training: Control) -> bool:
	var clean: Dictionary = training.snapshot
	if training.find_child("DiceOddsp1", true, false) or training.find_child("DiceOddsp2", true, false):
		_fail("均匀骰子出现了概率入口")
		return false
	training.snapshot = clean.duplicate(true)
	for seat in ["p1", "p2"]:
		var size := 20 if seat == "p2" else 6
		var faces: Array = []
		for face in range(1, size + 1):
			faces.append({"face": face, "percent": "100%" if face == size else "0%"})
		training.snapshot.players[seat].dice = {"size": size, "faces": faces}
	training._render()
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		for seat in ["p1", "p2"]:
			var button: Button = training.find_child("DiceOdds" + seat, true, false)
			if button == null or not _siblings_fit(button.get_parent()) or not _fits(button, Rect2(Vector2.ZERO, dimensions)):
				_fail("骰子按钮被头像或能量区挤住：%s" % dimensions)
				return false
	training.find_child("DiceOddsp2", true, false).pressed.emit()
	var faces: Array = training.dice_details.find_children("DiceOddsFace*", "HBoxContainer", true, false)
	if not training.dice_detail_scroll.visible or faces.size() != 20 or faces[0].get_child(1).text != "0%" or faces[-1].get_child(1).text != "100%":
		_fail("对手的 20 面骰没有完整显示所有概率")
		return false
	training.find_child("DiceOddsp1", true, false).pressed.emit()
	if training.dice_details.find_children("DiceOddsFace*", "HBoxContainer", true, false).size() != 6:
		_fail("无法查看己方六面骰概率")
		return false
	training.snapshot = clean
	training._render()
	if training.dice_detail_scroll.visible:
		_fail("恢复均匀概率后仍显示旧骰子数值")
		return false

	var revision := int(training.snapshot.revision)
	training.surrender_button.pressed.emit()
	var confirm: Control = training.match_panels.confirmation
	if not is_instance_valid(confirm):
		_fail("投降没有确认面板")
		return false
	confirm.find_child("CancelSurrender", true, false).pressed.emit()
	if is_instance_valid(training.match_panels.confirmation) or int(training.snapshot.revision) != revision:
		_fail("取消投降改变了对局")
		return false
	training.surrender_button.pressed.emit()
	training.match_panels.confirmation.find_child("ConfirmSurrender", true, false).pressed.emit()
	if not await _wait_until(func() -> bool:
		return training.snapshot.phase == "ended" and not training.playback and is_instance_valid(training.match_panels.outro)):
		_fail("未在战斗动画结算之后进入赛后演出")
		return false
	if is_instance_valid(training.match_panels.settlement):
		_fail("结算页提前遮住了赛后演出")
		return false
	training.match_panels.outro.find_child("SkipOutro", true, false).pressed.emit()
	var settlement: Control = training.match_panels.settlement
	if (not is_instance_valid(settlement) or training.snapshot.settlement.kind != "loss"
			or not training.snapshot.settlement.details[0].contains("投降")):
		_fail("跳过演出后未出现正确的战败结算")
		return false
	for dimensions in [Vector2i(1280, 800), Vector2i(820, 640)]:
		root.size = dimensions
		for frame in range(4):
			await process_frame
		var photo: PanelContainer = settlement.find_child("FinishPhoto", true, false)
		if photo == null or not _fits(photo, Rect2(Vector2.ZERO, dimensions)):
			_fail("终局留影超出窗口：%s" % dimensions)
			return false
		for row: HBoxContainer in photo.find_children("FinishPhotoRow*", "HBoxContainer", true, false):
			if not _siblings_fit(row):
				_fail("终局留影中的卡位或状态互相覆盖：%s" % dimensions)
				return false
	if not await _verify_replay_file(training):
		return false
	settlement.find_child("ReturnToTraining", true, false).pressed.emit()
	if not await _wait_until(func() -> bool: return is_instance_valid(training.deck_menu)):
		_fail("结算页无法返回训练套牌入口")
		return false
	training._close_deck_picker()
	settlement.find_child("ReplayTraining", true, false).pressed.emit()
	if not await _wait_until(func() -> bool: return training.snapshot.phase == "setup" and not is_instance_valid(training.match_panels.settlement)):
		_fail("再练一局未清除旧结算界面")
		return false
	return true


func _verify_replay_file(training: Control) -> bool:
	var request := HTTPRequest.new()
	request.timeout = 12.0
	root.add_child(request)
	var headers := PackedStringArray(["Authorization: Bearer " + str(training.token)])
	if request.request(str(training.endpoint) + "/replay", headers) != OK:
		request.queue_free()
		_fail("录像请求不能发出")
		return false
	var response: Array = await request.request_completed
	request.queue_free()
	if int(response[1]) != 200:
		_fail("赛后录像接口无法导出")
		return false
	var data: Variant = JSON.parse_string(response[3].get_string_from_utf8())
	if not data is Dictionary or not data.get("replay", "") is String:
		_fail("无法读取赛后录像")
		return false
	training.replay_data = data.replay
	var name := Crypto.new().generate_random_bytes(5).hex_encode()
	var path := ProjectSettings.globalize_path("res://generated/replay-smoke-" + name + ".tsod-replay.json")
	training._save_replay_file(path)
	var replay: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
	if not replay is Dictionary or not replay.has("frames") or replay.frames.back().board.winner != "p2":
		_fail("写出的录像文件无法复现赛后赢家")
		return false
	return true


func _verify_text_control_contrast(training: Control) -> bool:
	var theme: Theme = training.theme
	for control in ["LineEdit", "TextEdit"]:
		if training.ui_theme._contrast(theme.get_color("font_selected_color", control), theme.get_color("selection_color", control)) < 4.5:
			return false
	for example: Array in [["LineEdit", "normal", "font_color"], ["LineEdit", "normal", "font_placeholder_color"], ["TextEdit", "normal", "font_color"],
			["TextEdit", "read_only", "font_readonly_color"], ["PopupMenu", "panel", "font_color"], ["PopupMenu", "hover", "font_hover_color"],
			["PopupMenu", "panel", "font_disabled_color"], ["ItemList", "panel", "font_color"], ["Tree", "panel", "font_color"],
			["OptionButton", "normal", "font_color"], ["OptionButton", "hover", "font_hover_color"],
			["OptionButton", "disabled", "font_disabled_color"],
			["OptionButton", "pressed", "font_pressed_color"], ["ItemList", "selected_focus", "font_selected_color"],
			["ItemList", "selected", "font_selected_color"], ["Tree", "selected", "font_selected_color"],
			["ChallengeList", "selected", "font_selected_color"], ["ChallengeTabs", "tab_selected", "font_selected_color"]]:
		var background := theme.get_stylebox(example[1], example[0]) as StyleBoxFlat
		if not background or training.ui_theme._contrast(theme.get_color(example[2], example[0]), background.bg_color) < 4.5:
			push_error("Contrast failed for %s / %s / %s" % [example[0], example[1], example[2]])
			return false
	return true


func _verify_button_contrast(training: Control, button: Button) -> bool:
	var background: Color = training._text_surface_at(button.get_parent())
	for state: Array in [["normal", "font_color"], ["hover", "font_hover_color"], ["pressed", "font_pressed_color"], ["disabled", "font_disabled_color"]]:
		var style := button.get_theme_stylebox(state[0]) as StyleBoxFlat
		if style and training.ui_theme._contrast(button.get_theme_color(state[1]), background.blend(style.bg_color)) < 4.5:
			return false
	return true


func _siblings_fit(parent: Container) -> bool:
	var placed: Array[Rect2] = []
	for child: Control in parent.get_children():
		var bounds := child.get_global_rect()
		if not _fits(child, parent.get_global_rect()) or placed.any(func(rect: Rect2): return rect.intersects(bounds)):
			return false
		placed.append(bounds)
	return true


func _fits(control: Control, boundary: Rect2) -> bool:
	return boundary.grow(0.1).encloses(control.get_global_rect())


func _wait_until(predicate: Callable) -> bool:
	for attempt in range(160):
		if predicate.call():
			return true
		await create_timer(0.1).timeout
	return false


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
