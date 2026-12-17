extends Control

class HandRow extends Container:
	var fan_direction := 0.0
	var touch_angle_scale := 1.0
	var center_bias := 0.0
	var card_gap := 5.0
	var fan_padding := 14.0
	var height_limit := 0.0
	var align_bottom := false

	func _notification(what: int) -> void:
		if what != NOTIFICATION_SORT_CHILDREN or get_child_count() == 0:
			return
		var count := get_child_count()
		var is_fanned := fan_direction != 0.0 and count > 1
		var gap := card_gap if is_fanned else 7.0
		var padding := minf(fan_padding, size.x * 0.05) if is_fanned else 0.0
		var card_height := maxf(1.0, size.y - minf(10.0, size.y * 0.16)) if is_fanned else size.y
		if height_limit > 0.0:
			card_height = minf(card_height, height_limit)
		var card_width := maxf(1.0, minf(card_height * 0.75, (size.x - padding * 2.0 - gap * (count - 1)) / count))
		var occupied := card_width * count + gap * (count - 1)
		var x := clampf((size.x - occupied) / 2.0 + center_bias, 0.0, maxf(0.0, size.x - occupied))
		var angle_step := minf(10.0, 22.0 / maxf(1.0, count - 1)) * fan_direction * touch_angle_scale
		var spare_height := size.y - card_height
		var y := maxf(0.0, spare_height - clampf(get_viewport_rect().size.x * 0.004 - 4.0, 1.0, 6.0)) if align_bottom else spare_height * 0.5
		for index in range(count):
			var child := get_child(index) as Control
			fit_child_in_rect(child, Rect2(x, y, card_width, card_height))
			if is_fanned:
				var angle := deg_to_rad((index - (count - 1) * 0.5) * angle_step)
				var face: Control = child.get_child(0)
				if face is HandFace:
					face.set_fan_angle(angle)
				elif face is HandBack:
					face.set_fan_angle(angle, 0.1 if fan_direction < 0.0 else 0.9)
			x += card_width + gap


class HandFace extends Button:
	var resting_angle := 0.0

	func _ready() -> void:
		resized.connect(_update_fan)
		mouse_entered.connect(_update_fan)
		mouse_exited.connect(_update_fan)
		focus_entered.connect(_update_fan)
		focus_exited.connect(_update_fan)

	func set_fan_angle(angle: float) -> void:
		resting_angle = angle
		_update_fan()

	func _update_fan() -> void:
		var art := get_node_or_null("BattleCardSurface") as Control
		if not art:
			return
		art.pivot_offset = size * Vector2(0.5, 0.9)
		art.rotation = 0.0 if is_hovered() or has_focus() or get_meta("hand_selected", false) else resting_angle

	func _has_point(point: Vector2) -> bool:
		var unrotated := Rect2(Vector2.ZERO, size)
		var pivot := size * Vector2(0.5, 0.9)
		# Keep the resting hit area when the artwork straightens.
		return unrotated.has_point((point - pivot).rotated(-resting_angle) + pivot) or (
			(is_hovered() or has_focus() or get_meta("hand_selected", false)) and unrotated.has_point(point))


class HandBack extends Control:
	var angle := 0.0
	var pivot_y := 0.9

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE
		resized.connect(_update_fan)

	func set_fan_angle(value: float, pivot: float) -> void:
		angle = value
		pivot_y = pivot
		_update_fan()

	func _update_fan() -> void:
		if get_child_count() == 0:
			return
		var art := get_child(0) as Control
		art.pivot_offset = size * Vector2(0.5, pivot_y)
		art.rotation = angle

class UnitSlot extends Container:
	var team := false
	var opposing := false
	var uniform_card := Vector2.ZERO
	var uniform_sidebar := true

	func horizontal_at(extent: Vector2) -> bool:
		return extent.x >= 179.0 and extent.y >= 145.0 and extent.x > extent.y * 1.15 if team else extent.x >= 115.0

	func card_capacity(extent: Vector2, horizontal: bool) -> float:
		var compact_reserve := 33.0 if team else 20.0
		return minf(maxf(1.0, extent.y - (0.0 if horizontal else compact_reserve)) * 0.75,
			floorf(extent.x * 0.56) if horizontal else extent.x)

	func _notification(what: int) -> void:
		if what != NOTIFICATION_SORT_CHILDREN or get_child_count() < 2:
			return
		const GAP := 7.0
		var horizontal := horizontal_at(size) if uniform_card == Vector2.ZERO else uniform_sidebar
		var card_width := card_capacity(size, horizontal) if uniform_card == Vector2.ZERO else uniform_card.x
		var card_height := card_width / 0.75
		var card_x := 0.0 if horizontal else floorf((size.x - card_width) * 0.5)
		var label_height := 21.0 if team else 20.0
		var card_y := floorf(maxf(0.0, size.y - card_height - (0.0 if horizontal else label_height)) * 0.5)
		if team and opposing and get_viewport_rect().size.x >= 1150.0:
			card_y += clampf(size.y - card_height - label_height, 0.0, 14.0)
		fit_child_in_rect(get_child(0), Rect2(card_x, card_y, card_width, card_height))
		var sidebar: Control = get_child(1)
		sidebar.set_meta("compact_slot", not horizontal)
		fit_child_in_rect(sidebar, Rect2(card_width + GAP, 0, maxf(0.0, size.x - card_width - GAP), size.y)
			if horizontal else Rect2(0, card_y + card_height, size.x, label_height))

const CYAN := Color("#6be6f8")
const RED := Color("#faa0af")
const EDGE := Color("#456985")
const GOLD := Color("#ebc78a")
const TEXT := Color("#e0e9f2")
const MUTED := Color("#9eb7c9")
const BattleFx = preload("res://battle_fx.gd")
const AttackMotion = preload("res://battle_attack_motion.gd")
const KeywordLayers = preload("res://battle_keyword_layers.gd")
const CardSurface = preload("res://battle_card_surface.gd")
const DeckBuilderPanel = preload("res://deck_builder.gd")
const BattlePanels = preload("res://battle_panels.gd")
const BattlePiles = preload("res://battle_piles.gd")
const BattlePileButton = preload("res://battle_pile_button.gd")
const MatchPanels = preload("res://match_panels.gd")
const OfflineMenuPanel = preload("res://offline_menu.gd")
const TutorialGuide = preload("res://tutorial_guide.gd")
const ReplayTransport = preload("res://replay_transport.gd")
const MusicPlayer = preload("res://music_player.gd")
const NativeTheme = preload("res://native_theme.gd")

var endpoint := ""
var token := ""
var connection_file := ""
var packaged_verification := false
var show_home_on_start := true
var development_client := false
var online_client := false
var verify_online_target := false
var online_server := ""
var online_state: Dictionary
var native_update_enabled := false
var native_update_state: Dictionary = {}
var online_preferred_deck := ""
var online_deck_operation := ""
var online_auto_enter := false
var resume_surrender := false
var remote_battle := false
var remote_return := "online"
var test_session := false
var match_started := false
var limit_notice: Label
var limit_sequence := -1
var limit_animation: Tween
var offline_menu: OfflineMenuPanel
var tutorial_guide: TutorialGuide
var campaign_deck_id := ""
var challenge_trial_draft: Dictionary = {}
var settings := ConfigFile.new()
var master_volume := 0.8
var effects_volume := 1.0
var voice_volume := 1.0
var graphics_quality := 1
var reduce_motion := false
var last_keyword_speed := -1
var keywords_button: Button
var replay_transport: ReplayTransport
var music: MusicPlayer
var ui_theme := NativeTheme.new()
var backdrop: TextureRect
var battlefield_shade: ColorRect
var opening_backdrop: GradientTexture2D
var locale := "zh-CN"
var english: Dictionary
var live_snapshot: Dictionary
var plaza_restore: Dictionary
var plaza_restore_table := -1
var plaza_battle_active := false
var plaza_spectating := false
var plaza_close_requested := false
var plaza_close_sent := false
var plaza_timer := Timer.new()
var plaza_catalog: Dictionary
var snapshot: Dictionary = {}
var hint_panel: PanelContainer
var hint_request: HTTPRequest
var hint_revision := -1
var hint_data: Array
var hint_detail := false
var notice_settings_box: VBoxContainer
var selected_id := ""
var selected_text := ""
var textures: Dictionary = {}
var battle_icons: Dictionary = {}
var battle_icon_textures: Dictionary = {}
var desktop_font := SystemFont.new()
var desktop_bold := SystemFont.new()
var desktop_semibold := SystemFont.new()
var table_gradients: Dictionary = {}
var artwork_framing: Dictionary = {}
var quick_settings: Control
var request := HTTPRequest.new()
var ai_timer := Timer.new()
var waiting := false
var headline: Label
var status: Label
var note: Label
var enemy: VBoxContainer
var friendly: VBoxContainer
var enemy_partner: VBoxContainer
var friendly_partner: VBoxContainer
var handoff_panel: Control
var hand: HandRow
var hand_tray: HBoxContainer
var partner_hand: HandRow
var options: HFlowContainer
var restart: Button
var history: VBoxContainer
var preview: TextureRect
var selected_art := ""
var selection_buttons: Array[Button] = []
var unit_slots: Array[UnitSlot] = []
var team_commanders: Array[HBoxContainer] = []
var solo_resource_spacers: Array[Control] = []
var unit_size_update_pending := false
var playable: Dictionary = {}
var anchors: Dictionary = {}
var board_view: Dictionary = {}
var fx: BattleFx
var battle_surfaces: Array[PanelContainer] = []
var presentation_sequence := 0
var sweep_audio: AudioStreamPlayer
var sweep_audio_style := ""
var sweep_attack: Tween
var panels: BattlePanels
var battle_piles: BattlePiles
var removed_pile: Button
var removed_count: Label
var match_panels: MatchPanels
var surrender_button: Button
var battle_exit: Button
var result_export := false
var replay_id := ""
var replay_data := ""
var export_dialog: FileDialog
var choice_key := ""
var choice_stashed := false
var choice_clocks: Dictionary = {}
var choice_clock_key := ""
var choice_clock_turn := -1
var last_choice_second := -1
var expired_choice_revision := -1
var selected_keywords: Array = []
var detail_tags: HFlowContainer
var card_detail_scroll: ScrollContainer
var dice_detail_scroll: ScrollContainer
var battle_details_panel: PanelContainer
var battle_actions_scroll: ScrollContainer
var orders_footer: VBoxContainer
var orders_column: Control
var orders_bottom_gap: Control
var orders_right_gap: Control
var turn_clock_label: Label
var turn_seconds_label: Label
var turn_clock_panel: PanelContainer
var turn_clock_timer := Timer.new()
var turn_clock_data: Dictionary = {}
var turn_clock_ms := 0.0
var turn_clock_sample := 0
var turn_clock_last_tick := -1
var turn_clock_restored_revision := -1
var turn_clock_remote_deadline := 0
var turn_clock_paused := false
var turn_clock_toggle: Button
var speed_controls: HBoxContainer
var forecast_meter: VBoxContainer
var forecast_text: Label
var forecast_value: Label
var forecast_bar: ProgressBar
var battle_header: PanelContainer
var header_home: HBoxContainer
var header_actions: HBoxContainer
var header_tools: HBoxContainer
var header_title: Label
var header_glyph: Label
var header_turn: PanelContainer
var header_round: Label
var header_music: Button
var header_settings: Button
var header_speed_plate: PanelContainer
var battle_layout: MarginContainer
var arena_field_margin: MarginContainer
var team_supports: Array[Control] = []
var enemy_hand: HandRow
var table_stage: VBoxContainer
var dice_details: VBoxContainer
var dice_hover := ""
var dice_pinned := ""
var arena: PanelContainer
var field: VBoxContainer
var opening_view: VBoxContainer
var opening_center: CenterContainer
var opening_preview_source: Control
var opening_scroll: ScrollContainer
var opening_panel: PanelContainer
var log_scroll: ScrollContainer
var log_rail: Control
var log_stack: VBoxContainer
var log_toggle: Button
var log_detail: VBoxContainer
var log_detail_scroll: ScrollContainer
var log_detail_text: Label
var log_targets: HFlowContainer
var log_dialog: AcceptDialog
var inspected_log: Dictionary = {}
var pinned_log_id := -1
var log_row_buttons: Dictionary = {}
var hidden_log: Array = []
var pending_saved_filters: Variant = null
var log_expanded := false
var mute := false
var sound_streams: Dictionary = {}
var playback := false
var playback_rate := 1.0
var drag: Dictionary = {}
var released: Dictionary = {}
var request_route := ""
var deck_menu: PanelContainer
var deck_editor: DeckBuilderPanel
var deck_editor_import := ""
var deck_editor_button: Button
var preferred_deck_id := ""
var deck_picker_button: Button
var deck_list: Array = []
var deck_picks: Dictionary = {}
var deck_previews: Dictionary = {}
var deck_error: Label
var deck_code: LineEdit
var deck_order: OptionButton
var deck_controls: Dictionary
var team_training := false
var awaiting_deck_start := false


func _ready() -> void:
	desktop_font.font_names = PackedStringArray(["Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC"])
	desktop_bold.font_names = desktop_font.font_names
	desktop_bold.font_weight = 700
	desktop_semibold.font_names = desktop_font.font_names
	desktop_semibold.font_weight = 650
	if FileAccess.file_exists("res://generated/art/battle-icons.json"):
		battle_icons = JSON.parse_string(FileAccess.get_file_as_string("res://generated/art/battle-icons.json"))
	if FileAccess.file_exists("res://generated/art/battle-armor.json"):
		CardSurface.load_armor_colors(JSON.parse_string(FileAccess.get_file_as_string("res://generated/art/battle-armor.json")))
	get_window().min_size = Vector2i(820, 640)
	set_process(false)
	var framing_path := "res://generated/art/artwork-framing.json"
	if FileAccess.file_exists(framing_path):
		var framing: Variant = JSON.parse_string(FileAccess.get_file_as_string(framing_path))
		if framing is Dictionary:
			artwork_framing = framing
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--engine-url="):
			endpoint = argument.trim_prefix("--engine-url=")
		elif argument.begins_with("--engine-token="):
			token = argument.trim_prefix("--engine-token=")
		elif argument == "--verify-startup":
			packaged_verification = true
		elif argument == "--verify-online-target":
			verify_online_target = true
		elif argument == "--development-client":
			development_client = true
		elif argument == "--online-client":
			online_client = true
		elif argument.begins_with("--online-server="):
			online_server = argument.trim_prefix("--online-server=")
		elif argument == "--test-session":
			show_home_on_start = false
			test_session = true
	if not test_session and not packaged_verification and settings.load("user://battle-settings.cfg") == OK:
		pending_saved_filters = settings.get_value("log", "hidden", null)
		log_expanded = bool(settings.get_value("log", "expanded", false))
		playback_rate = clampf(float(settings.get_value("graphics", "speed", 1.0)), 0.5, 1.0 / 0.38)
		graphics_quality = clampi(int(settings.get_value("graphics", "quality", 1)), 0, 2)
		reduce_motion = bool(settings.get_value("graphics", "no_animation", false))
		master_volume = clampf(float(settings.get_value("audio", "master", 0.8)), 0, 1)
		effects_volume = clampf(float(settings.get_value("audio", "effects", 1.0)), 0, 1)
		voice_volume = clampf(float(settings.get_value("audio", "voice", 1.0)), 0, 1)
		locale = settings.get_value("appearance", "language", "zh-CN")
	var messages: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://generated/art/english.json"))
	if messages is Dictionary:
		english = messages
	var packaged_online := "res://generated/art/online-client.json"
	if FileAccess.file_exists(packaged_online):
		var config: Variant = JSON.parse_string(FileAccess.get_file_as_string(packaged_online))
		if config is Dictionary and config.get("target", "") == "native-online-windows-x64":
			online_client = true
			online_server = str(settings.get_value("online", "server", config.get("serverUrl", "")))
	if verify_online_target and not online_client:
		push_error("Missing native online target configuration")
		get_tree().quit(1)
		return
	get_window().title = _message_text("次元召唤")
	ui_theme.load_themes()
	var theme_id: String = settings.get_value("appearance", "theme", "sci-fi")
	if theme_id == "random" and not ui_theme.themes.is_empty():
		theme_id = ui_theme.themes.pick_random().id
	ui_theme.select(theme_id)
	_apply_control_theme()
	get_tree().node_added.connect(_register_ui_feedback)
	_build_ui()
	music = MusicPlayer.new()
	add_child(music)
	music.setup(self, settings)
	if DisplayServer.get_name() != "headless" and music.autoplay:
		music.next()
	add_child(request)
	request.timeout = 12.0
	request.request_completed.connect(_receive)
	add_child(ai_timer)
	ai_timer.one_shot = true
	ai_timer.wait_time = 0.28
	ai_timer.timeout.connect(func() -> void: _send("/step", HTTPClient.METHOD_POST))
	add_child(plaza_timer)
	plaza_timer.wait_time = 0.30
	plaza_timer.timeout.connect(func() -> void:
		if plaza_battle_active and not waiting and not playback:
			var operation := "ready" if snapshot.get("playbackReady", false) else "poll"
			_send_plaza_battle({"operation": operation}))
	if endpoint.begins_with("http://127.0.0.1:") and not token.is_empty():
		_initialize_rules()
	else:
		_start_packaged_host()


func _start_packaged_host() -> void:
	var runtime := OS.get_executable_path().get_base_dir().path_join("tsod-rules")
	var executable := runtime.path_join("node.exe")
	var script := runtime.path_join("training.mjs")
	if not FileAccess.file_exists(executable) or not FileAccess.file_exists(script):
		_connection_error("找不到游戏规则组件。请修复安装，或从完整的游戏目录启动。")
		return
	var nonce := Crypto.new().generate_random_bytes(12).hex_encode()
	connection_file = ProjectSettings.globalize_path("user://training-" + nonce + ".json")
	var arguments := PackedStringArray([script, "--native-host", connection_file, str(OS.get_process_id())])
	if packaged_verification:
		arguments.append("--verify")
	var pid := OS.create_process(executable, arguments, false)
	if pid < 0:
		_connection_error("无法启动本地训练引擎。")
		return
	for attempt in range(120):
		if FileAccess.file_exists(connection_file):
			var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(connection_file))
			DirAccess.remove_absolute(connection_file)
			connection_file = ""
			if data is Dictionary:
				endpoint = str(data.get("url", ""))
				token = str(data.get("token", ""))
				if endpoint.begins_with("http://127.0.0.1:") and not token.is_empty():
					_initialize_rules()
					return
			break
		if not OS.is_process_running(pid):
			break
		await get_tree().create_timer(0.1).timeout
	_connection_error("本地训练引擎启动失败。")


func _initialize_rules() -> void:
	var hidden: Variant = pending_saved_filters
	pending_saved_filters = null
	_send("/language", HTTPClient.METHOD_POST, {"locale": locale, "hidden": hidden})


func _exit_tree() -> void:
	if not connection_file.is_empty() and FileAccess.file_exists(connection_file):
		DirAccess.remove_absolute(connection_file)


func _connection_error(message: String) -> void:
	status.text = message
	if packaged_verification:
		push_error(message)
		get_tree().quit(1)


func _build_ui() -> void:
	backdrop = _picture(_portrait(ui_theme.asset("field", "battlefield")), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	add_child(backdrop)
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	battlefield_shade = ColorRect.new()
	battlefield_shade.color = Color("#060e1b70")
	battlefield_shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(battlefield_shade)
	battlefield_shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_update_opening_backdrop()

	var layout := MarginContainer.new()
	battle_layout = layout
	var battle_font := Theme.new()
	battle_font.default_font = desktop_font
	layout.theme = battle_font
	add_child(layout)
	layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["top", "bottom", "left", "right"]:
		layout.add_theme_constant_override("margin_" + side, 12)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 8)
	layout.add_child(page)

	var header_slot := Control.new()
	header_slot.custom_minimum_size.y = 48
	header_slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	page.add_child(header_slot)
	battle_header = PanelContainer.new()
	battle_header.name = "BattleHeader"
	battle_header.mouse_filter = Control.MOUSE_FILTER_IGNORE
	header_slot.add_child(battle_header)
	header_slot.item_rect_changed.connect(_place_battle_header, CONNECT_DEFERRED)
	var bar := HBoxContainer.new()
	bar.name = "HeaderBar"
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	battle_header.add_child(bar)
	header_home = HBoxContainer.new()
	header_home.name = "HeaderBrand"
	header_home.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(header_home)
	header_glyph = _battle_label("◈", 32, GOLD)
	header_home.add_child(header_glyph)
	header_title = _battle_label(_message_text("次元召唤"), 34, TEXT, true)
	header_title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	header_home.add_child(header_title)
	headline = _battle_label("本地 AI 对战", 19, MUTED)
	headline.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	bar.add_child(headline)
	var header_space := Control.new()
	header_space.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header_space.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(header_space)
	header_turn = _panel(bar, Color.TRANSPARENT, Color.TRANSPARENT, 0)
	header_turn.name = "HeaderTurn"
	header_turn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var turn_lines := VBoxContainer.new()
	turn_lines.add_theme_constant_override("separation", 2)
	header_turn.add_child(turn_lines)
	header_round = _battle_label("第 1 轮", 16, MUTED)
	header_round.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	turn_lines.add_child(header_round)
	status = _battle_label("连接本地训练引擎", 16, GOLD, true)
	status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	status.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	turn_lines.add_child(status)
	forecast_meter = VBoxContainer.new()
	forecast_meter.name = "PositionForecast"
	forecast_meter.add_theme_constant_override("separation", 1)
	forecast_meter.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	bar.add_child(forecast_meter)
	var forecast_labels := HBoxContainer.new()
	forecast_labels.add_theme_constant_override("separation", 7)
	forecast_meter.add_child(forecast_labels)
	forecast_text = _label("", 12, TEXT)
	forecast_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	forecast_text.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	forecast_labels.add_child(forecast_text)
	forecast_value = _battle_label("", 12, CYAN, true)
	forecast_labels.add_child(forecast_value)
	forecast_bar = ProgressBar.new()
	forecast_bar.show_percentage = false
	forecast_bar.custom_minimum_size.y = 10
	forecast_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	forecast_meter.add_child(forecast_bar)
	forecast_meter.hide()
	header_actions = HBoxContainer.new()
	header_actions.name = "HeaderActions"
	header_actions.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(header_actions)
	header_tools = HBoxContainer.new()
	header_tools.name = "HeaderTools"
	header_tools.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(header_tools)
	var header_training_actions := HBoxContainer.new()
	header_training_actions.hide()
	add_child(header_training_actions)
	battle_exit = _button("返回大厅")
	battle_exit.name = "BattleExit"
	battle_exit.tooltip_text = battle_exit.text
	battle_exit.pressed.connect(_open_offline_menu)
	header_actions.add_child(battle_exit)
	keywords_button = _button("关键词")
	keywords_button.name = "HeaderKeywords"
	keywords_button.pressed.connect(_open_glossary)
	header_actions.add_child(keywords_button)
	deck_picker_button = _button("选择套牌")
	deck_picker_button.disabled = true
	deck_picker_button.pressed.connect(_open_deck_picker)
	header_training_actions.add_child(deck_picker_button)
	restart = _button("重开训练")
	restart.disabled = true
	restart.pressed.connect(_restart)
	header_training_actions.add_child(restart)
	header_speed_plate = _panel(header_actions, Color("#142337"), EDGE, 2)
	header_speed_plate.name = "HeaderSpeeds"
	header_speed_plate.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	speed_controls = HBoxContainer.new()
	speed_controls.add_theme_constant_override("separation", 2)
	header_speed_plate.add_child(speed_controls)
	var group := ButtonGroup.new()
	for index in range(4):
		var rate := _compact_button("", EDGE)
		rate.draw.connect(_paint_speed_button.bind(rate, index))
		rate.tooltip_text = ["正常动画", "快速动画", "极快动画", "不播放动画"][index]
		rate.custom_minimum_size.x = 24
		rate.toggle_mode = true
		rate.button_group = group
		rate.pressed.connect(_set_battle_animation.bind(index))
		speed_controls.add_child(rate)
	turn_clock_toggle = _button("停止倒计时")
	turn_clock_toggle.name = "HeaderClock"
	turn_clock_toggle.pressed.connect(func() -> void:
		turn_clock_paused = not turn_clock_paused
		_refresh_turn_clock())
	header_actions.add_child(turn_clock_toggle)
	surrender_button = _button("投降")
	surrender_button.name = "HeaderSurrender"
	surrender_button.disabled = true
	surrender_button.pressed.connect(_open_surrender)
	header_actions.add_child(surrender_button)
	header_music = _battle_icon_button("music", "♫", EDGE, 19)
	header_music.name = "HeaderMusic"
	header_music.tooltip_text = _message_text("音乐播放器")
	header_music.pressed.connect(_open_offline_menu.bind("music"))
	header_tools.add_child(header_music)
	header_settings = _battle_icon_button("settings", "⚙", EDGE, 20)
	header_settings.name = "HeaderSettings"
	header_settings.tooltip_text = _message_text("游戏设置")
	header_settings.pressed.connect(_open_quick_settings)
	header_tools.add_child(header_settings)
	replay_transport = ReplayTransport.new()
	replay_transport.setup(self)
	page.add_child(replay_transport)

	var body := HBoxContainer.new()
	body.name = "BattleColumns"
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 8)
	page.add_child(body)

	log_rail = Control.new()
	log_rail.name = "EventRail"
	log_rail.z_index = 7
	log_rail.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.add_child(log_rail)
	log_toggle = _battle_icon_button("eventLog", "▤", EDGE, 15)
	log_toggle.tooltip_text = "事件日志"
	log_toggle.toggle_mode = true
	log_toggle.button_pressed = log_expanded
	log_toggle.toggled.connect(_set_log_expanded)
	var filters := _battle_icon_button("settings", "⚙", EDGE, 13)
	filters.tooltip_text = "日志显示事件"
	filters.pressed.connect(_open_log_filters)
	removed_pile = _compact_button("", EDGE)
	removed_pile.name = "RemovedPile"
	removed_pile.top_level = true
	removed_pile.add_theme_font_size_override("font_size", 12)
	removed_pile.tooltip_text = _message_text("移出对局区")
	removed_pile.pressed.connect(_open_battle_pile.bind("removed"))
	log_rail.add_child(removed_pile)
	var removed_readout := _battle_value("exile", "0", MUTED, 12)
	removed_pile.add_child(removed_readout)
	removed_readout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	removed_count = removed_readout.get_child(1)
	log_stack = VBoxContainer.new()
	log_stack.add_theme_constant_override("separation", 2)
	log_stack.top_level = true
	log_rail.add_child(log_stack)
	var log_bar := HBoxContainer.new()
	log_stack.add_child(log_bar)
	log_toggle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	log_bar.add_child(log_toggle)
	log_bar.add_child(filters)
	history = VBoxContainer.new()
	history.add_theme_constant_override("separation", 4)
	history.alignment = BoxContainer.ALIGNMENT_END
	history.size_flags_vertical = Control.SIZE_EXPAND_FILL
	log_scroll = _scroll(log_stack, history)
	log_scroll.add_theme_stylebox_override("panel", _style(Color("#0d1b2e"), EDGE, 6, 1, 2))
	log_stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	log_rail.resized.connect(_layout_log_rail)

	var stage := VBoxContainer.new()
	table_stage = stage
	stage.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stage.add_theme_constant_override("separation", 6)
	body.add_child(stage)
	stage.draw.connect(_draw_table_surface)
	stage.resized.connect(stage.queue_redraw)
	arena = _panel(stage, Color("#162b3bdc"), Color("#5b96b1"))
	var rim := _style(Color("#162b3bdc"), Color("#5b96b1"), 23, 2, 8)
	rim.border_blend = true
	rim.shadow_color = Color("#03101ba0")
	rim.shadow_size = 6
	rim.shadow_offset = Vector2(0, 3)
	arena.add_theme_stylebox_override("panel", rim)
	arena.name = "Arena"
	arena.size_flags_vertical = Control.SIZE_EXPAND_FILL
	field = VBoxContainer.new()
	field.add_theme_constant_override("separation", 4)
	arena_field_margin = MarginContainer.new()
	arena.add_child(arena_field_margin)
	arena_field_margin.add_child(field)
	resized.connect(_update_battle_field_margin)
	resized.connect(_resize_team_commanders)
	resized.connect(_sync_battle_header)
	arena.resized.connect(_position_enemy_hand)
	enemy_hand = HandRow.new()
	enemy_hand.name = "EnemyHand"
	enemy_hand.fan_direction = -1.0
	enemy_hand.mouse_filter = Control.MOUSE_FILTER_IGNORE
	enemy_hand.top_level = true
	arena.add_child(enemy_hand)
	enemy_hand.hide()
	var enemy_side := HBoxContainer.new()
	enemy_side.size_flags_vertical = Control.SIZE_EXPAND_FILL
	field.add_child(enemy_side)
	enemy = _board_row(enemy_side)
	enemy_partner = _board_row(enemy_side)
	enemy_partner.hide()
	var midfield := HSeparator.new()
	midfield.custom_minimum_size.y = 12
	midfield.add_theme_stylebox_override("separator", StyleBoxEmpty.new())
	midfield.draw.connect(_draw_board_trim.bind(midfield))
	midfield.resized.connect(midfield.queue_redraw)
	field.add_child(midfield)
	var friendly_side := HBoxContainer.new()
	friendly_side.size_flags_vertical = Control.SIZE_EXPAND_FILL
	field.add_child(friendly_side)
	friendly = _board_row(friendly_side)
	friendly_partner = _board_row(friendly_side)
	friendly_partner.hide()
	hand_tray = HBoxContainer.new()
	hand_tray.add_theme_constant_override("separation", 14)
	stage.add_child(hand_tray)
	hand = HandRow.new()
	hand.name = "Hand"
	hand.fan_direction = 1.0
	hand.custom_minimum_size.y = 107
	hand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hand_tray.add_child(hand)
	partner_hand = HandRow.new()
	partner_hand.name = "PartnerHand"
	partner_hand.fan_direction = 1.0
	partner_hand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hand_tray.add_child(partner_hand)
	opening_center = CenterContainer.new()
	opening_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	opening_center.theme = battle_font
	add_child(opening_center)
	opening_scroll = ScrollContainer.new()
	opening_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	opening_center.add_child(opening_scroll)
	opening_panel = _panel(opening_scroll, Color("#162b3b"), EDGE, 14)
	opening_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_dress_window(opening_panel)
	opening_view = VBoxContainer.new()
	opening_view.name = "OpeningGroups"
	opening_view.add_theme_constant_override("separation", 8)
	opening_panel.add_child(opening_view)
	opening_center.hide()
	opening_panel.minimum_size_changed.connect(_fit_opening, CONNECT_DEFERRED)
	resized.connect(_fit_opening, CONNECT_DEFERRED)

	var action_panel := _panel(stage, Color("#172333ed"), EDGE)
	battle_details_panel = action_panel
	action_panel.top_level = true
	action_panel.z_index = 12
	_dress_window(action_panel)
	action_panel.name = "BattleDetails"
	action_panel.hide()
	resized.connect(_position_battle_details)
	var side_column := VBoxContainer.new()
	side_column.add_theme_constant_override("separation", 7)
	action_panel.add_child(side_column)
	log_detail = VBoxContainer.new()
	log_detail_scroll = _scroll(side_column, log_detail)
	log_detail_scroll.size_flags_stretch_ratio = 1.1
	log_detail_scroll.hide()
	var log_detail_title := _label("事件详情", 14, CYAN)
	log_detail.add_child(log_detail_title)
	log_detail_text = _label("", 13, TEXT)
	log_detail_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	log_detail.add_child(log_detail_text)
	log_targets = HFlowContainer.new()
	log_detail.add_child(log_targets)
	var preview_column := VBoxContainer.new()
	preview = _picture(null, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	preview.custom_minimum_size.y = 124
	preview.hide()
	preview_column.add_child(preview)
	note = _label("", 14, TEXT)
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	preview_column.add_child(note)
	detail_tags = HFlowContainer.new()
	preview_column.add_child(detail_tags)
	card_detail_scroll = _scroll(side_column, preview_column)
	card_detail_scroll.size_flags_stretch_ratio = 1.0
	dice_details = VBoxContainer.new()
	dice_details.add_theme_constant_override("separation", 6)
	dice_detail_scroll = _scroll(side_column, dice_details)
	dice_detail_scroll.hide()
	options = HFlowContainer.new()
	options.add_theme_constant_override("h_separation", 5)
	options.add_theme_constant_override("v_separation", 5)
	orders_footer = VBoxContainer.new()
	orders_footer.name = "OrdersFooter"
	orders_footer.custom_minimum_size.x = 134
	orders_footer.add_theme_constant_override("separation", 3)
	orders_column = Control.new()
	orders_column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hand_tray.add_child(orders_column)
	orders_column.add_child(orders_footer)
	orders_column.resized.connect(_position_orders_footer)
	orders_footer.minimum_size_changed.connect(_position_orders_footer)
	hand_tray.item_rect_changed.connect(_position_team_hands, CONNECT_DEFERRED)
	turn_clock_panel = _panel(orders_footer, Color("#10263c"), EDGE, 5)
	var readout := HBoxContainer.new()
	turn_clock_panel.add_child(readout)
	turn_clock_label = _label("回合剩余", 12, TEXT)
	turn_clock_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	readout.add_child(turn_clock_label)
	turn_seconds_label = _label("", 15, GOLD)
	readout.add_child(turn_seconds_label)
	turn_clock_panel.hide()
	add_child(turn_clock_timer)
	turn_clock_timer.wait_time = 0.1
	turn_clock_timer.timeout.connect(_refresh_turn_clock)
	battle_actions_scroll = _scroll(orders_footer, options)
	battle_actions_scroll.name = "BattleActions"
	battle_actions_scroll.custom_minimum_size.x = 134
	battle_actions_scroll.hide()
	orders_bottom_gap = Control.new()
	orders_bottom_gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	orders_footer.add_child(orders_bottom_gap)
	orders_bottom_gap.hide()
	orders_right_gap = Control.new()
	orders_right_gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hand_tray.add_child(orders_right_gap)
	battle_surfaces.assign([action_panel])
	fx = BattleFx.new()
	fx.quality = graphics_quality
	fx.texture_for = _portrait
	_refresh_motion_card_look()
	add_child(fx)
	fx.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panels = BattlePanels.new()
	add_child(panels)
	panels.setup(self)
	battle_piles = BattlePiles.new()
	add_child(battle_piles)
	battle_piles.setup(self)
	battle_piles.z_index = 14
	match_panels = MatchPanels.new()
	add_child(match_panels)
	match_panels.setup(self)
	tutorial_guide = TutorialGuide.new()
	add_child(tutorial_guide)
	tutorial_guide.setup(self)
	tutorial_guide.z_index = 13
	limit_notice = _label("", 23, GOLD)
	limit_notice.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	limit_notice.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	limit_notice.mouse_filter = Control.MOUSE_FILTER_IGNORE
	limit_notice.add_theme_stylebox_override("normal", _style(Color("#0c192cf8"), GOLD, 7, 2, 12))
	add_child(limit_notice)
	limit_notice.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	limit_notice.hide()


func _board_row(page: Container) -> VBoxContainer:
	var row := VBoxContainer.new()
	row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.size_flags_vertical = Control.SIZE_EXPAND_FILL
	row.add_theme_constant_override("separation", 4)
	page.add_child(row)
	return row


func _draw_board_trim(separator: Control) -> void:
	var center := Vector2(separator.size.x * 0.5, separator.size.y * 0.5)
	var ring := minf(separator.size.x * 0.22, clampf(size.y * 0.175, 64.0, 143.0))
	var ink := Color(ui_theme.color("edge", Color("#7db9d3")), 0.26)
	separator.draw_line(Vector2(4, center.y), center - Vector2(ring, 0), ink, 1.0, true)
	separator.draw_line(center + Vector2(ring, 0), Vector2(separator.size.x - 4, center.y), ink, 1.0, true)
	separator.draw_arc(center, ring, 0.0, TAU, 48, ink, 1.0, true)
	var corners := PackedVector2Array([center + Vector2(0, -ring), center + Vector2(ring, 0),
		center + Vector2(0, ring), center - Vector2(ring, 0), center + Vector2(0, -ring)])
	separator.draw_polyline(corners, ink, 1.0, true)


func _draw_table_surface() -> void:
	if not is_instance_valid(arena) or not field.visible:
		return
	var height := table_stage.size.y - clampf(size.y * 0.031, 18.0, 34.0)
	var box := Rect2(0, 3, maxf(0.0, table_stage.size.x - size.x * 0.012), height)
	var edge := ui_theme.color("edge", Color("#395674"))
	var panel := ui_theme.color("panel", Color("#0d1b2e"))
	var corner := clampi(roundi(size.x * 0.03), 16, 38)
	var outside := _style(panel, edge.lightened(0.22), corner, 3)
	outside.bg_color = panel.lerp(Color("#274857"), 0.29)
	outside.border_color = edge.lightened(0.22)
	outside.shadow_color = Color("#040c18bd")
	outside.shadow_size = 7
	outside.shadow_offset = Vector2(0, 4)
	table_stage.draw_style_box(outside, box)
	var felt := box.grow(-6.0)
	if felt.has_area():
		var polygon := CardSurface._corners(felt, corner - 6)
		var uv := PackedVector2Array()
		for point in polygon:
			uv.append((point - felt.position) / felt.size)
		table_stage.draw_polygon(polygon, PackedColorArray([Color.WHITE]), uv, _table_gradient(panel, edge))
	var rim := _style(Color.TRANSPARENT, edge.lightened(0.12), corner - 3, 1)
	table_stage.draw_style_box(rim, box.grow(-5.0))


func _table_gradient(panel: Color, edge: Color) -> Texture2D:
	var theme_id: String = ui_theme.selected.get("id", "sci-fi")
	if table_gradients.has(theme_id):
		return table_gradients[theme_id]
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.24, 0.68, 1.0])
	var base := panel.lerp(Color("#274857"), 0.16 if panel.get_luminance() < 0.17 else 0.03)
	var colors := PackedColorArray([base.lerp(Color("#c0eff0"), 0.23), base.lerp(edge, 0.16), base, base.lerp(edge, 0.28)])
	var ink := ui_theme.foreground(TEXT)
	for index in range(colors.size()):
		if ui_theme._contrast(ink, colors[index]) < 4.5:
			colors[index] = panel
	gradient.colors = colors
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill_from = Vector2(0.02, 0.0)
	texture.fill_to = Vector2(1.0, 0.87)
	table_gradients[theme_id] = texture
	return texture


func _open_surrender() -> void:
	if snapshot.is_empty() or snapshot.phase != "action" or waiting or playback:
		return
	ai_timer.stop()
	match_panels.show_surrender()


func _confirm_surrender() -> void:
	if not is_instance_valid(match_panels.confirmation) or waiting or playback:
		return
	match_panels.cancel_surrender()
	ai_timer.stop()
	if plaza_battle_active:
		_send_plaza_battle({"operation": "surrender", "revision": snapshot.revision})
	else:
		_send("/surrender", HTTPClient.METHOD_POST, {"revision": snapshot.revision})


func _request_replay(export_file: bool) -> void:
	if waiting or snapshot.phase != "ended":
		return
	result_export = export_file
	if replay_data.is_empty():
		match_panels.set_replay_notice("正在生成录像…")
		if plaza_battle_active:
			_send_plaza_battle({"operation": "replay"})
		else:
			_send("/replay")
	else:
		_finish_replay_request()


func _finish_replay_request() -> void:
	var filename := replay_id + ".tsod-replay.json"
	if result_export:
		if is_instance_valid(export_dialog):
			export_dialog.queue_free()
		export_dialog = FileDialog.new()
		export_dialog.title = "导出录像"
		export_dialog.use_native_dialog = false
		export_dialog.access = FileDialog.ACCESS_FILESYSTEM
		export_dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE
		export_dialog.current_file = filename
		export_dialog.add_filter("*.tsod-replay.json", "次元召唤录像")
		export_dialog.file_selected.connect(_save_replay_file)
		add_child(export_dialog)
		export_dialog.popup_centered_ratio(0.65)
		return
	var directory := _replay_directory()
	if int(settings.get_value("replay", "limit", 30)) == 0:
		match_panels.set_replay_notice("已在设置中关闭本地录像保存。")
		return
	if DirAccess.make_dir_recursive_absolute(directory) != OK:
		match_panels.set_replay_notice("无法创建本地录像目录。")
		return
	_save_replay_file(directory.path_join(filename), true)


func _save_replay_file(path: String, library: bool = false) -> void:
	if not path.ends_with(".tsod-replay.json"):
		path += ".tsod-replay.json"
	var temporary := path + "." + Crypto.new().generate_random_bytes(5).hex_encode() + ".tmp"
	var file := FileAccess.open(temporary, FileAccess.WRITE)
	if file == null:
		match_panels.set_replay_notice("无法写入录像文件。")
		return
	file.store_string(replay_data)
	file.flush()
	var failed := file.get_error() != OK
	file.close()
	if not failed:
		failed = DirAccess.rename_absolute(temporary, path) != OK
	if failed:
		DirAccess.remove_absolute(temporary)
	elif library:
		_trim_replays()
	match_panels.set_replay_notice("写入录像失败。" if failed else "录像已保存 · " + path.get_file())


func _replay_directory() -> String:
	var folder: String = settings.get_value("replay", "directory", "")
	return ProjectSettings.globalize_path("user://replays") if folder.is_empty() else folder


func _replay_files() -> Array[String]:
	var directory := _replay_directory()
	var result: Array[String] = []
	if DirAccess.dir_exists_absolute(directory):
		for file: String in DirAccess.get_files_at(directory):
			if file.ends_with(".tsod-replay.json"):
				result.append(file)
		result.sort_custom(func(a: String, b: String) -> bool:
			return FileAccess.get_modified_time(directory.path_join(a)) > FileAccess.get_modified_time(directory.path_join(b)))
	return result


func _trim_replays() -> void:
	var limit: int = int(settings.get_value("replay", "limit", 30))
	if limit <= 0:
		return
	var directory := _replay_directory().simplify_path()
	var entries := _replay_files()
	for file: String in entries.slice(limit):
		var target := directory.path_join(file).simplify_path()
		if target.get_base_dir() == directory:
			DirAccess.remove_absolute(target)


func _open_replay_file(path: String) -> void:
	if waiting or path.is_empty():
		return
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null or file.get_length() > 30 * 1024 * 1024:
		offline_menu.feedback.text = "无法读取这份录像，或文件超过 30 MiB。"
		return
	_send("/replay/open", HTTPClient.METHOD_POST, {"text": file.get_as_text()})


func _request_replay_frame(index: int, seat: String, animate: bool) -> void:
	if not waiting and not playback and not live_snapshot.is_empty():
		_send("/replay/frame", HTTPClient.METHOD_POST, {"index": index, "seat": seat, "animate": animate})


func _end_replay() -> void:
	battle_piles.close()
	if waiting or playback or live_snapshot.is_empty():
		return
	_send("/replay/close", HTTPClient.METHOD_POST, {})


func _receive_replay(route: String, code: int, data: Dictionary) -> void:
	if code != 200:
		var error: String = data.get("error", "录像读取失败。")
		if is_instance_valid(offline_menu):
			offline_menu.feedback.text = error
		status.text = error
		return
	if route == "/replay/close":
		snapshot = live_snapshot
		live_snapshot = {}
		replay_transport.reset()
		match_panels.show()
		_render()
		_open_offline_menu("replay")
		return
	if route == "/replay/open":
		ai_timer.stop()
		live_snapshot = snapshot
		match_panels.hide()
		_close_offline_menu(false)
	data.profile = live_snapshot.profile
	data.hidden = live_snapshot.hidden
	data.logFilters = live_snapshot.logFilters
	snapshot = data
	selected_id = ""
	selected_text = ""
	selected_art = ""
	selected_keywords = []
	pinned_log_id = -1
	if not reduce_motion and not data.presentation.is_empty():
		await _play_events(data.presentation)
	_render()
	replay_transport.show_frame(data)


func _scroll(parent: Container, content: Control) -> ScrollContainer:
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	parent.add_child(scroll)
	content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(content)
	return scroll


func _style(fill: Color, edge: Color, radius: int = 6, border: int = 1, padding: int = 0) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = edge
	style.set_border_width_all(border)
	style.set_corner_radius_all(radius)
	for side in [SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM, SIDE_LEFT]:
		style.set_content_margin(side, padding)
	ui_theme.apply_style(style)
	return style


func _panel(parent: Container, fill: Color, edge: Color, padding: int = 8) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _style(fill, edge, 8, 1, padding))
	parent.add_child(panel)
	return panel


func _dress_window(control: Control) -> void:
	control.set_meta("themed_window", true)
	control.draw.connect(_draw_window_rim.bind(control))
	control.resized.connect(control.queue_redraw)


func _draw_window_rim(control: Control) -> void:
	if not control.get_meta("themed_window", false) or control.size.x < 52 or control.size.y < 38:
		return
	if control.name == "BattleHeader" and ui_theme.selected.get("id", "sci-fi") == "sci-fi":
		return
	var edge := ui_theme.color("edge", EDGE)
	var gold := ui_theme.color("gold", CYAN)
	var frame := Rect2(Vector2(3.0, 3.0), control.size - Vector2(6.0, 6.0))
	control.draw_rect(frame, Color(edge, 0.62), false, 1.0)
	var decoration := _portrait(ui_theme.asset("rim", ""))
	var side := minf(26.0, frame.size.y * 0.44)
	for direction in [Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
		var corner := Vector2(frame.position.x if direction.x > 0 else frame.end.x,
			frame.position.y if direction.y > 0 else frame.end.y)
		if decoration:
			var source_size := decoration.get_size() * 0.28
			var source_corner := Vector2(0 if direction.x > 0 else decoration.get_width() - source_size.x,
				0 if direction.y > 0 else decoration.get_height() - source_size.y)
			var destination := corner - Vector2(side if direction.x < 0 else 0, side if direction.y < 0 else 0)
			control.draw_texture_rect_region(decoration, Rect2(destination, Vector2(side, side)),
				Rect2(source_corner, source_size), Color.WHITE)
		else:
			control.draw_line(corner, corner + Vector2(direction.x * side, 0), Color(gold, 0.8), 2.0)
			control.draw_line(corner, corner + Vector2(0, direction.y * side), Color(gold, 0.8), 2.0)


func _apply_control_theme() -> void:
	var material := Theme.new()
	var fill := Color("#12273e")
	var raised := Color("#1a3b54")
	var dark := Color("#0c192c")
	var selection := ui_theme.color("home", Color("#5ea9db")).lerp(ui_theme.color("panel", dark), 0.21)
	var selected_ink := ui_theme.readable_ink(TEXT, selection)
	for control in ["LineEdit", "TextEdit"]:
		material.set_color("selection_color", control, selection)
		material.set_color("font_selected_color", control, selected_ink)
		material.set_stylebox("normal", control, _style(dark, EDGE, 5, 1, 6))
		material.set_stylebox("read_only", control, _style(dark, EDGE, 5, 1, 6))
		material.set_color("font_color", control, ui_theme.readable_ink(TEXT, ui_theme.surface(dark)))
		material.set_color("font_readonly_color", control, ui_theme.readable_ink(MUTED, ui_theme.surface(dark)))
	for control in ["ItemList", "Tree"]:
		var list_plate := _style(dark, EDGE, 5, 1, 4)
		material.set_stylebox("panel", control, list_plate)
		material.set_color("font_color", control, ui_theme.readable_ink(TEXT, list_plate.bg_color))
		for state in ["selected", "selected_focus"]:
			var plate := _style(selection, EDGE, 4)
			plate.bg_color = selection
			material.set_stylebox(state, control, plate)
		material.set_color("font_selected_color", control, selected_ink)
	var hover_plate := _style(raised, EDGE, 4, 1, 4)
	material.set_stylebox("panel", "PopupMenu", _style(fill, EDGE, 8, 2, 6))
	material.set_stylebox("hover", "PopupMenu", hover_plate)
	material.set_color("font_color", "PopupMenu", ui_theme.readable_ink(TEXT, ui_theme.surface(fill)))
	material.set_color("font_hover_color", "PopupMenu", ui_theme.readable_ink(TEXT, ui_theme.surface(raised)))
	material.set_color("font_disabled_color", "PopupMenu", ui_theme.readable_ink(MUTED, ui_theme.surface(fill)))
	material.set_stylebox("normal", "LineEdit", _style(dark, EDGE, 5, 1, 6))
	material.set_stylebox("read_only", "LineEdit", _style(dark, EDGE, 5, 1, 6))
	material.set_stylebox("focus", "LineEdit", _style(Color.TRANSPARENT, CYAN, 5, 2))
	for control in ["CheckBox", "CheckButton", "LineEdit", "OptionButton"]:
		material.set_color("font_color", control, ui_theme.foreground(TEXT))
		material.set_color("font_hover_color", control, ui_theme.foreground(TEXT))
		material.set_color("font_pressed_color", control, ui_theme.foreground(TEXT))
	material.set_color("font_placeholder_color", "LineEdit", ui_theme.foreground(MUTED))
	for design in ["normal", "disabled", "hover", "pressed"]:
		material.set_stylebox(design, "OptionButton", _style(fill if design in ["normal", "disabled"] else raised, EDGE, 6, 1, 6))
	material.set_color("font_color", "OptionButton", ui_theme.readable_ink(TEXT, ui_theme.surface(fill)))
	material.set_color("font_disabled_color", "OptionButton", ui_theme.readable_ink(MUTED, ui_theme.surface(fill)))
	material.set_color("font_hover_color", "OptionButton", ui_theme.readable_ink(TEXT, ui_theme.surface(raised)))
	material.set_color("font_pressed_color", "OptionButton", ui_theme.readable_ink(TEXT, ui_theme.surface(raised)))
	material.set_color("font_color", "LineEdit", ui_theme.readable_ink(TEXT, ui_theme.surface(dark)))
	material.set_color("font_placeholder_color", "LineEdit", ui_theme.readable_ink(MUTED, ui_theme.surface(dark)))
	material.set_type_variation("ChallengeList", "ItemList")
	material.set_stylebox("panel", "ChallengeList", _style(dark, EDGE, 6, 1, 4))
	for state in ["selected", "selected_focus"]:
		material.set_stylebox(state, "ChallengeList", material.get_stylebox(state, "ItemList"))
	material.set_color("font_color", "ChallengeList", ui_theme.readable_ink(TEXT, ui_theme.surface(dark)))
	material.set_color("font_selected_color", "ChallengeList", selected_ink)
	material.set_type_variation("ChallengeTabs", "TabContainer")
	material.set_stylebox("panel", "ChallengeTabs", _style(Color("#10171d"), EDGE, 6, 1, 7))
	for state in ["selected", "unselected", "hovered", "disabled"]:
		var tab_fill := raised if state in ["selected", "hovered"] else dark
		var tab_style := _style(tab_fill, EDGE, 5, 1, 6)
		if state == "selected":
			tab_style.bg_color = selection
		material.set_stylebox("tab_" + state, "ChallengeTabs", tab_style)
		material.set_color("font_" + state + "_color", "ChallengeTabs", ui_theme.readable_ink(TEXT, tab_style.bg_color))
	material.set_type_variation("ChallengeJson", "TextEdit")
	for state in ["normal", "read_only"]:
		material.set_stylebox(state, "ChallengeJson", _style(dark, EDGE, 6, 1, 7))
	for state in ["font_color", "font_readonly_color", "font_placeholder_color"]:
		material.set_color(state, "ChallengeJson", ui_theme.readable_ink(TEXT, ui_theme.surface(dark)))
	var border := _style(fill, EDGE, 8, 2, 7)
	border.expand_margin_top = 30
	material.set_stylebox("embedded_border", "Window", border)
	material.set_stylebox("embedded_unfocused_border", "Window", border)
	material.set_color("title_color", "Window", ui_theme.foreground(TEXT))
	theme = material


func _button(title: String) -> Button:
	var button := Button.new()
	button.text = _message_text(title)
	button.set_meta("native_title", title)
	button.add_theme_font_size_override("font_size", 14)
	button.add_theme_color_override("font_color", ui_theme.foreground(TEXT))
	button.add_theme_color_override("font_disabled_color", ui_theme.foreground(MUTED))
	button.add_theme_color_override("font_hover_color", ui_theme.foreground(TEXT))
	button.add_theme_color_override("font_pressed_color", ui_theme.foreground(TEXT))
	button.add_theme_stylebox_override("normal", _style(Color("#152e46"), EDGE, 5, 1, 7))
	button.add_theme_stylebox_override("hover", _style(Color("#1a3b54"), CYAN, 5, 1, 7))
	button.add_theme_stylebox_override("pressed", _style(Color("#124459"), CYAN, 5, 1, 7))
	button.add_theme_stylebox_override("disabled", _style(Color("#122236"), EDGE, 5, 1, 7))
	button.add_theme_stylebox_override("focus", _style(Color.TRANSPARENT, CYAN))
	return button


func _register_ui_feedback(node: Node) -> void:
	if not is_ancestor_of(node) or node.has_meta("ui_feedback_connected"):
		return
	if node is Label and node.has_meta("native_ink"):
		_sync_label_ink_by_id.call_deferred(node.get_instance_id())
	if node is BaseButton:
		if node is Button:
			_sync_button_ink_by_id.call_deferred(node.get_instance_id())
		node.set_meta("ui_feedback_connected", true)
		var tone := "field" if node is OptionButton or node is CheckBox or node is CheckButton else "button"
		node.button_down.connect(_play_button_feedback.bind(node, tone))
		if node is OptionButton:
			node.item_selected.connect(func(_index: int) -> void: _play_sound("ui-field"))
	elif node is LineEdit or node is TextEdit or node is Slider or node is ItemList:
		node.set_meta("ui_feedback_connected", true)
		node.gui_input.connect(_play_field_feedback.bind(node))


func _sync_button_ink(button: Button) -> void:
	if not is_instance_valid(button):
		return
	var inks := {"normal": "font_color", "hover": "font_hover_color", "pressed": "font_pressed_color",
		"hover_pressed": "font_hover_pressed_color", "disabled": "font_disabled_color"}
	var under := _text_surface_at(button.get_parent())
	for state: String in inks:
		var plate_state := "pressed" if state == "hover_pressed" and not button.has_theme_stylebox_override(state) and button.has_theme_stylebox_override("pressed") else state
		var plate := button.get_theme_stylebox(plate_state) as StyleBoxFlat
		var background := under
		if plate and plate.bg_color.a > 0.0:
			if background.a <= 0.0:
				background = ui_theme.color("panel", Color("#102338"))
			background = background.blend(plate.bg_color)
		if background.a > 0.0:
			var preferred := button.get_theme_color(inks[state])
			if ui_theme._contrast(preferred, background) < 4.5:
				button.add_theme_color_override(inks[state], ui_theme.readable_ink(preferred, background))


func _sync_button_ink_by_id(id: int) -> void:
	_sync_button_ink(instance_from_id(id) as Button)


func _sync_label_ink_by_id(id: int) -> void:
	_sync_label_ink(instance_from_id(id) as Label)


func _sync_label_ink(label: Label) -> void:
	if not is_instance_valid(label) or label.has_meta("fixed_ink") or not label.has_meta("native_ink"):
		return
	var ink: Color = label.get_meta("native_ink")
	var background := _text_surface_at(label)
	label.add_theme_color_override("font_color", ui_theme.readable_ink(ink, background) if background.a > 0.0 else ui_theme.foreground(ink))


func _text_surface_at(origin: Node) -> Color:
	var current := origin
	var composed := Color.TRANSPARENT
	while current is Control and current != self:
		var panel := current is Panel or current is PanelContainer
		var role := "panel" if panel else "normal"
		if panel or current is Button or current.has_theme_stylebox_override(role):
			var plate := current.get_theme_stylebox(role) as StyleBoxFlat
			if plate and plate.bg_color.a > 0.0:
				composed = plate.bg_color.blend(composed)
		elif current is ColorRect:
			composed = current.color.blend(composed)
		if composed.a >= 0.995:
			return Color(composed, 1.0)
		if current.get_meta("artwork_backdrop", false):
			break
		current = current.get_parent()
	return ui_theme.color("panel", Color("#102338")).blend(composed) if composed.a > 0.0 else composed


func refresh_text_ink(scope: Control) -> void:
	for label: Label in scope.find_children("*", "Label", true, false):
		_sync_label_ink(label)
	for button: Button in scope.find_children("*", "Button", true, false):
		_sync_button_ink(button)


func _play_button_feedback(button: BaseButton, default_tone: String) -> void:
	var tone: String = button.get_meta("ui_feedback", default_tone)
	if not button.disabled and tone != "":
		_play_sound("ui-" + tone)


func _play_field_feedback(event: InputEvent, field: Control) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if field is ItemList:
		var index: int = field.get_item_at_position(event.position, true)
		if index < 0 or field.is_item_disabled(index) or not field.is_item_selectable(index):
			return
	if (field is LineEdit or field is TextEdit or field is Slider) and not field.editable:
		return
	_play_sound("ui-field")


func _picture(texture: Texture2D, stretch: TextureRect.StretchMode) -> TextureRect:
	var picture := TextureRect.new()
	picture.texture = texture
	picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	picture.stretch_mode = stretch
	picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return picture


func _gradient(from: Vector2, to: Vector2, stops: PackedFloat32Array, colors: PackedColorArray) -> TextureRect:
	var texture := GradientTexture2D.new()
	texture.width = 128
	texture.height = 128
	texture.fill_from = from
	texture.fill_to = to
	texture.gradient = Gradient.new()
	texture.gradient.offsets = stops
	texture.gradient.colors = colors
	return _picture(texture, TextureRect.STRETCH_SCALE)


func _label(content: String, font_size: int, color: Color) -> Label:
	var label := Label.new()
	label.text = _message_text(content)
	label.set_meta("native_title", content)
	label.add_theme_font_size_override("font_size", font_size)
	label.set_meta("native_ink", color)
	label.add_theme_color_override("font_color", ui_theme.foreground(color))
	return label


func _battle_label(content: String, pixels: int, color: Color, bold := false) -> Label:
	var label := _label(content, pixels, color)
	label.add_theme_font_override("font", desktop_bold if bold else desktop_font)
	return label


func _battle_line(label: Label, pixels: int, line_height: int, bold := false, semibold := false) -> void:
	var font := desktop_semibold if semibold else (desktop_bold if bold else desktop_font)
	label.add_theme_font_override("font", _battle_line_font(font, pixels, line_height))
	label.add_theme_font_size_override("font_size", pixels)


func _battle_line_font(font: Font, pixels: int, line_height: int) -> FontVariation:
	var metrics := FontVariation.new()
	metrics.base_font = font
	var spacing := line_height - ceili(font.get_height(pixels))
	metrics.spacing_top = floori(spacing / 2.0)
	metrics.spacing_bottom = spacing - metrics.spacing_top
	return metrics


func _solo_battle_rem() -> float:
	return clampf(minf(size.x * 0.017, size.y * 0.029), 16.0, 22.4)


func _battle_icon(key: String, tint: Color, pixels: int) -> TextureRect:
	if not battle_icon_textures.has(key):
		var svg: String = battle_icons.get(key, "")
		if not svg.is_empty():
			var bitmap := Image.new()
			if bitmap.load_svg_from_string(svg, 2.0) == OK:
				battle_icon_textures[key] = ImageTexture.create_from_image(bitmap)
	var texture: Texture2D = battle_icon_textures.get(key)
	var icon := _picture(texture, TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	icon.custom_minimum_size = Vector2(pixels, pixels)
	icon.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	icon.modulate = ui_theme.foreground(tint)
	icon.set_meta("battle_icon", key)
	return icon


func _battle_icon_button(key: String, fallback: String, tint: Color, pixels: int) -> Button:
	var button := _compact_button(fallback, tint)
	var icon := _battle_icon(key, tint, pixels)
	if icon.texture:
		button.text = ""
		button.custom_minimum_size = Vector2(pixels + 12, pixels + 7)
		button.add_child(icon)
		icon.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
		icon.position = (button.size - Vector2.ONE * pixels) * 0.5
		button.resized.connect(func() -> void: icon.position = (button.size - Vector2.ONE * pixels) * 0.5)
	else:
		icon.free()
	return button


func _battle_value(key: String, value: String, tint: Color, pixels: int) -> HBoxContainer:
	var line := HBoxContainer.new()
	line.alignment = BoxContainer.ALIGNMENT_CENTER
	line.add_theme_constant_override("separation", 3)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(_battle_icon(key, tint, pixels))
	var label := _battle_label(value, pixels, TEXT, true)
	label.name = "Value"
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(label)
	return line


func _message_text(source: String) -> String:
	return english.get(source, source) if locale == "en" else source


func _send(route: String, method := HTTPClient.METHOD_GET, payload := {}) -> void:
	if waiting or endpoint.is_empty():
		return
	var headers := PackedStringArray(["Authorization: Bearer " + token, "Content-Type: application/json"])
	waiting = true
	request_route = route
	var body := JSON.stringify(payload) if method == HTTPClient.METHOD_POST else ""
	if request.request(endpoint + route, headers, method, body) != OK:
		waiting = false
		_connection_error("无法连接本地训练引擎。")


func _receive(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	waiting = false
	var route := request_route
	if plaza_close_requested and route not in ["/plaza/battle", "/online/battle"]:
		_flush_plaza_close.call_deferred()
	if packaged_verification and route in ["/campaign/challenge", "/campaign/tutorial"]:
		var campaign: Variant = JSON.parse_string(body.get_string_from_utf8())
		var expected := (1 if verify_online_target else 120) if route == "/campaign/challenge" else 8
		if result != HTTPRequest.RESULT_SUCCESS or code != 200 or not campaign is Dictionary or campaign.get("levels", []).size() < expected:
			_connection_error("发行包未能加载完整关卡目录。")
		elif route == "/campaign/challenge":
			_send("/campaign/tutorial")
		else:
			print("Packaged native startup passed: battle art, seven mode covers, formats, plaza, themes, music and campaigns")
			get_tree().quit()
		return
	if route == "/notice-settings":
		var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if code == 200 and data is Dictionary:
			if data.has("origin"):
				online_state = data
			else:
				snapshot.profile.merge(data, true)
		if is_instance_valid(offline_menu):
			offline_menu.docks.refresh(online_state)
			if code != 200:
				offline_menu.feedback.text = data.get("error", "无法保存通告设置。") if data is Dictionary else "无法保存通告设置。"
		_sync_notice_settings()
		return
	if route in ["/plaza/battle", "/online/battle"]:
		var decoded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		await _receive_plaza_battle(code if result == HTTPRequest.RESULT_SUCCESS else 0, decoded if decoded is Dictionary else {})
		return
	if route == "/online/campaign":
		var decoded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu):
			offline_menu.receive(decoded if decoded is Dictionary else {}, code == 200 and decoded is Dictionary)
		return
	if route in ["/online", "/online/lobby-status"]:
		var decoded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if decoded is Dictionary and decoded.has("origin"):
			if decoded.get("account", {}).get("username") != online_state.get("account", {}).get("username"):
				online_preferred_deck = ""
			online_state = decoded
			if code == 200 and native_update_enabled and not str(decoded.get("remoteVersion", "")).is_empty():
				var address: String = decoded.origin
				if not address.is_empty() and address != online_server:
					online_server = address
					_remember("online", "server", address)
		if is_instance_valid(offline_menu):
			offline_menu.docks.refresh(online_state)
		if route == "/online/lobby-status":
			if code != 200:
				var feedback: String = decoded.get("error", "联机状态暂不可用。") if decoded is Dictionary else "联机状态暂不可用。"
				if is_instance_valid(offline_menu):
					offline_menu.feedback.text = feedback
					if decoded is Dictionary and _native_release_mismatch(decoded) and is_instance_valid(offline_menu.online):
						offline_menu.online.receive(decoded, false)
				else:
					status.text = feedback
			return
		if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.online):
			if decoded is Dictionary and decoded.get("profile") is Dictionary:
				offline_menu.coins.text = "%d 金币　" % int(decoded.profile.get("coins", 0))
			offline_menu.online.receive(decoded if decoded is Dictionary else {}, code == 200 and decoded is Dictionary)
		elif is_instance_valid(offline_menu) and offline_menu.page_name in ["challenge", "tutorial"]:
			if code == 200 and decoded is Dictionary and decoded.has("soloRoom"):
				_open_remote_battle(false, str(decoded.soloRoom), false)
			else:
				offline_menu.feedback.text = decoded.get("error", "无法开始联机关卡。") if decoded is Dictionary else "无法开始联机关卡。"
		return
	if route == "/online/deck-editor":
		var decoded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		var payload: Dictionary = decoded if decoded is Dictionary else {}
		var success := code == 200 and decoded is Dictionary
		var operation := online_deck_operation
		online_deck_operation = ""
		if payload.has("onlineState"):
			online_state = payload.onlineState
			_refresh_online_decks()
		elif payload.has("origin") and not payload.has("account"):
			online_state = payload
			_refresh_online_decks()
		if operation == "open":
			if success and is_instance_valid(offline_menu) and is_instance_valid(offline_menu.online):
				_show_deck_editor(payload)
			elif is_instance_valid(offline_menu) and is_instance_valid(offline_menu.online):
				offline_menu.online.receive(payload, false)
		elif is_instance_valid(deck_editor):
			deck_editor.receive("/deck-editor/" + operation, payload, success)
		return
	if route == "/online/account-page":
		var decoded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		var payload: Dictionary = decoded if decoded is Dictionary else {}
		if payload.has("onlineState"):
			online_state = payload.onlineState
		elif payload.has("origin") and not payload.has("account"):
			online_state = payload
			online_preferred_deck = ""
		if is_instance_valid(offline_menu) and offline_menu._is_online_account_page():
			offline_menu.receive(payload, code == 200 and decoded is Dictionary)
		return
	if route in ["/plaza", "/online/plaza"]:
		var plaza_response: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.plaza):
			if plaza_response is Dictionary and plaza_response.has("profile"):
				if route == "/plaza":
					snapshot.profile = plaza_response.profile
				offline_menu.coins.text = "%d 金币　" % int(plaza_response.profile.coins)
			offline_menu.plaza.receive(plaza_response if plaza_response is Dictionary else {}, plaza_response is Dictionary and code == 200)
			offline_menu.docks.refresh(online_state)
		return
	if route.begins_with("/replay/"):
		var replay_response: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		await _receive_replay(route, code, replay_response if replay_response is Dictionary else {})
		return
	if route == "/native-client-update":
		var update: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		native_update_state = update if update is Dictionary and code in [200, 202] else {
			"phase": "error", "error": update.get("error", "无法读取原生客户端更新。") if update is Dictionary else "无法读取原生客户端更新。"}
		if native_update_state.get("phase") == "available" and not str(native_update_state.get("origin", "")).is_empty():
			online_server = native_update_state.origin
			_remember("online", "server", online_server)
		if native_update_state.get("restart", false):
			get_tree().quit()
		elif is_instance_valid(offline_menu) and is_instance_valid(offline_menu.online):
			offline_menu.online.refresh_native_update()
		return
	if route in ["/development/online-release", "/development/online-release/install"]:
		var release_response: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu) and offline_menu.page_name == "publish" and is_instance_valid(offline_menu.release_panel):
			offline_menu.release_panel.receive(release_response if release_response is Dictionary else {},
				code in [200, 202] and release_response is Dictionary)
		elif is_instance_valid(offline_menu) and offline_menu.page_name in ["plaza-editor", "registration"] and is_instance_valid(offline_menu.dev_tool):
			offline_menu.dev_tool.receive(release_response if release_response is Dictionary else {},
				code in [200, 202] and release_response is Dictionary)
		return
	if route == "/development/local-plaza-queue":
		var queue_data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu) and offline_menu.page_name == "plaza-editor" and is_instance_valid(offline_menu.dev_tool):
			offline_menu.dev_tool.receive_local_queue(queue_data if queue_data is Dictionary else {}, code == 200 and queue_data is Dictionary)
		return
	if route == "/development/card-statistics":
		var statistics: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu) and offline_menu.page_name == "card-statistics":
			if code == 200 and statistics is Dictionary:
				offline_menu.feedback.text = ""
				offline_menu.dev_statistics.receive(statistics)
			else:
				offline_menu.feedback.text = statistics.get("error", "无法读取卡牌统计。") if statistics is Dictionary else "无法读取卡牌统计。"
		return
	if route == "/development/reset-archive":
		var result_data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu):
			if code == 200 and result_data is Dictionary and result_data.has("profile"):
				snapshot.profile = result_data.profile
				settings.clear()
				if settings.save("user://battle-settings.cfg") == OK:
					offline_menu.feedback.text = "本机档案已重置，请重新启动测试端以重新加载设备设置。"
				else:
					offline_menu.feedback.text = "本机档案已重置，但设备设置无法清除。"
			else:
				offline_menu.feedback.text = result_data.get("error", "无法重置本机档案。") if result_data is Dictionary else "无法重置本机档案。"
		return
	if route in ["/development/account-console", "/development/match-statistics", "/development/keyword-preview",
			"/development/evolution", "/development/example-decks", "/development/mission-tester", "/development/rating-tester", "/development/bug-reports", "/development/art-crops", "/development/skin-unlocks", "/development/batch-training"]:
		var tool_data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu) and offline_menu.page_name == route.trim_prefix("/development/") and is_instance_valid(offline_menu.dev_tool):
			offline_menu.dev_tool.receive(tool_data if tool_data is Dictionary else {}, code == 200 and tool_data is Dictionary)
		return
	if route in ["/development/event-tester", "/development/challenge-drafts", "/development/challenge-delayed",
			"/development/challenge-scene-command", "/development/effects"]:
		var event_data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		var destination: String = {
			"/development/event-tester": "event-tester", "/development/challenge-drafts": "challenge-editor",
			"/development/challenge-delayed": "challenge-editor", "/development/effects": "effect-editor",
			"/development/challenge-scene-command": "challenge-editor",
		}[route]
		if is_instance_valid(offline_menu) and offline_menu.page_name == destination:
			if code == 200 and event_data is Dictionary:
				offline_menu.feedback.text = ""
				match destination:
					"event-tester": offline_menu.dev_events.receive(event_data)
					"challenge-editor":
						if route == "/development/challenge-delayed":
							offline_menu.dev_challenges.receive_delayed(event_data)
						elif route == "/development/challenge-scene-command":
							offline_menu.dev_challenges.receive_scene_command(event_data)
						else:
							offline_menu.dev_challenges.receive(event_data)
					"effect-editor": offline_menu.dev_effects.receive(event_data)
			else:
				offline_menu.feedback.text = event_data.get("error", "无法读取开发测试数据。") if event_data is Dictionary else "无法读取开发测试数据。"
		return
	if route in ["/profile", "/profile/arcade", "/campaign/tutorial", "/campaign/challenge", "/tutorial/rules"]:
		var loaded: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		if is_instance_valid(offline_menu):
			offline_menu.receive(loaded if loaded is Dictionary else {}, loaded is Dictionary and code == 200)
		return
	if route.begins_with("/deck-editor"):
		var editor_data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS else null
		var success: bool = code == 200 and editor_data is Dictionary
		var payload: Dictionary = editor_data if editor_data is Dictionary else {}
		if route == "/deck-editor":
			var import_code := deck_editor_import
			deck_editor_import = ""
			if success:
				_show_deck_editor(payload)
				if not import_code.is_empty():
					deck_editor._import_code(import_code)
			else:
				_resume_ai()
				if is_instance_valid(offline_menu) and offline_menu.page_name == "builder":
					offline_menu.feedback.text = payload.get("error", "无法读取套牌库。")
				elif is_instance_valid(deck_menu):
					deck_error.text = payload.get("error", "无法读取套牌库。")
				else:
					status.text = payload.get("error", "无法读取套牌库。")
		elif is_instance_valid(deck_editor):
			if success and route in ["/deck-editor/save", "/deck-editor/delete"]:
				deck_list.clear()
			deck_editor.receive(route, payload, success)
		return
	if result != HTTPRequest.RESULT_SUCCESS:
		if route == "/replay":
			match_panels.set_replay_notice("录像暂不可用，请重试。")
			return
		if is_instance_valid(deck_menu):
			deck_error.text = "连接失败，请重试。"
			awaiting_deck_start = false
			return
		_connection_error("训练引擎连接失败（%d）。" % result)
		return
	var data: Variant = JSON.parse_string(body.get_string_from_utf8())
	if route == "/log-filters" and data is Dictionary and code == 200 and (not live_snapshot.is_empty() or plaza_battle_active):
		var saved: Dictionary = live_snapshot if not live_snapshot.is_empty() else plaza_restore
		saved.hidden = data.hidden
		snapshot.hidden = data.hidden
		if not live_snapshot.is_empty():
			_request_replay_frame(int(replay_transport.current.index), replay_transport._seat(), false)
		return
	if route == "/replay":
		if code == 200 and data is Dictionary and data.has("replay"):
			replay_data = data.replay
			replay_id = str(data.id).validate_filename()
			_finish_replay_request()
		else:
			match_panels.set_replay_notice(data.get("error", "录像暂不可用。") if data is Dictionary else "录像暂不可用。")
		return
	if route in ["/decks", "/inspect-decks"]:
		if not data is Dictionary or code != 200:
			if route == "/decks":
				_resume_ai()
				status.text = "无法加载训练套牌。"
			elif is_instance_valid(deck_menu):
				deck_error.text = data.get("error", "无法读取套牌码。") if data is Dictionary else "无法读取套牌码。"
			return
		if route == "/decks":
			deck_list = data.decks
			_show_deck_picker()
		elif is_instance_valid(deck_menu):
			deck_error.text = ""
			_draw_deck_preview("p1", data.preview.p1)
			_draw_deck_preview("p2", data.preview.p2)
		return
	if route in ["/new-match", "/campaign/start"]:
		awaiting_deck_start = false
		if code != 200 and is_instance_valid(deck_menu):
			deck_error.text = data.get("error", "无法开始训练。") if data is Dictionary else "无法开始训练。"
			return
		if code != 200 and is_instance_valid(offline_menu):
			offline_menu.receive(data if data is Dictionary else {}, false)
			return
		_close_deck_picker(false)
		_close_offline_menu(false)
		selected_id = ""
		selected_text = ""
		selected_art = ""
		pinned_log_id = -1
		_reset_choice_clock()
	if not data is Dictionary or not data.has("players"):
		_connection_error("训练引擎暂不可用（HTTP %d）。" % code)
		return
	if code == 200 and route in ["/new-match", "/campaign/start", "/restart"]:
		match_started = true
		limit_sequence = -1
		match_panels.clear_match()
		dice_hover = ""
		dice_pinned = ""
		replay_data = ""
		replay_id = ""
	snapshot = data
	if data.has("nativeUpdateEnabled"):
		native_update_enabled = true
	if code == 200 and not reduce_motion and not snapshot.presentation.is_empty():
		await _play_events(snapshot.presentation)
	_render()
	if route == "/language" and code == 200 and is_instance_valid(offline_menu):
		offline_menu.open(offline_menu.page_name)
	if show_home_on_start and not packaged_verification and code == 200:
		show_home_on_start = false
		_open_offline_menu("online" if online_client else "home")
	if packaged_verification:
		var hand_loaded: bool = not snapshot.hand.is_empty() and snapshot.hand.all(func(card): return _portrait(card.art) != null)
		var music_loaded := music.entries.any(func(track): return not track.local and ResourceLoader.exists(track.file))
		var art := ["battlefield", "unit-frame", "plaza-games", "plaza-square", "plaza-edge-exit", "cover-1v1", "cover-2v2"]
		for mode: Array in OfflineMenuPanel.PLAY_MODES:
			art.append("cover-" + str(mode[0]))
		var art_loaded := art.all(func(id: String) -> bool: return _portrait(id) != null)
		var frames_loaded := ui_theme.themes.size() == 16 and ui_theme.themes.all(func(entry: Dictionary) -> bool:
			return entry.id == "paper" or _portrait(entry.get("rim", "")) != null)
		if code == 200 and snapshot.phase == "setup" and hand_loaded and art_loaded and snapshot.has("profile") and frames_loaded and music_loaded:
			_send("/campaign/challenge")
		else:
			_connection_error("发行包未能加载起手界面、卡绘或大厅资源。")
		return
	if code != 200:
		var error := str(data.get("error", "这项操作未能完成。"))
		status.text = error
		panels.show_choice_error(error)
		return
	_resume_ai()


func _restart() -> void:
	battle_piles.close()
	if plaza_battle_active:
		if remote_battle and snapshot.get("remoteCampaign", "") == "challenge":
			match_panels.clear_match()
			_send_plaza_battle({"operation": "reset"})
		return
	if waiting or playback:
		return
	ai_timer.stop()
	selected_id = ""
	selected_text = ""
	selected_art = ""
	selected_keywords.clear()
	pinned_log_id = -1
	_reset_choice_clock()
	_send("/restart", HTTPClient.METHOD_POST)


func _resume_ai() -> void:
	if (not snapshot.is_empty() and not waiting and not playback and not is_instance_valid(deck_menu)
			and not is_instance_valid(deck_editor)
			and not is_instance_valid(offline_menu)
			and not plaza_battle_active
			and live_snapshot.is_empty()
			and not snapshot.has("handoff")
			and not is_instance_valid(match_panels.confirmation) and snapshot.phase != "ended" and not snapshot.ourDecision):
		ai_timer.start()


func _open_offline_menu(screen: String = "home", level: String = "") -> void:
	battle_piles.close()
	if plaza_battle_active and screen not in ["settings", "music"]:
		_close_plaza_battle()
		return
	if waiting or playback or snapshot.is_empty():
		return
	if not live_snapshot.is_empty() and screen != "settings" and screen != "music":
		_end_replay()
		return
	var test_level: Dictionary = snapshot.get("campaign", {})
	if screen == "home" and not is_instance_valid(offline_menu) and test_level.get("trial", false):
		screen = "challenge-editor"
		level = test_level.id
	ai_timer.stop()
	if is_instance_valid(hint_panel):
		hint_panel.hide()
	get_viewport().gui_release_focus()
	if not is_instance_valid(offline_menu):
		offline_menu = OfflineMenuPanel.new()
		add_child(offline_menu)
		offline_menu.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		offline_menu.setup(self)
	_sync_battle_layer_visibility()
	offline_menu.open(screen, level)


func _close_offline_menu(resume: bool = true) -> void:
	if is_instance_valid(offline_menu):
		remove_child(offline_menu)
		offline_menu.queue_free()
		offline_menu = null
	_sync_battle_layer_visibility()
	if resume:
		_resume_ai()
		if not snapshot.is_empty():
			_render_hints()


func _start_offline_level(kind: String, id: String, deck: String = "", draft: Dictionary = {}) -> void:
	if not waiting and not playback:
		campaign_deck_id = deck
		challenge_trial_draft = draft
		_send("/campaign/start", HTTPClient.METHOD_POST,
			{"kind": kind, "id": id, "player": deck, "revision": snapshot.revision, "draft": draft if not draft.is_empty() else null})


func _open_plaza_battle(spectate: bool, room: String, team: bool) -> void:
	if is_instance_valid(offline_menu) and offline_menu.page_name == "online-plaza":
		_open_remote_battle(spectate, room, team)
		return
	_begin_room(spectate, room, team, false)


func _open_remote_battle(spectate: bool, room: String, team: bool, return_to_plaza := false, friend := "") -> void:
	remote_return = "online-plaza" if return_to_plaza or (is_instance_valid(offline_menu) and offline_menu.page_name == "online-plaza") else "online"
	if is_instance_valid(offline_menu) and offline_menu._is_plaza_format():
		remote_return = offline_menu.format_return
	if is_instance_valid(offline_menu) and offline_menu.page_name in ["challenge", "tutorial"]:
		remote_return = offline_menu.page_name
	online_auto_enter = false
	_begin_room(spectate, room, team, true, friend)


func _begin_room(spectate: bool, room: String, team: bool, remote: bool, friend := "") -> void:
	if waiting or playback:
		return
	plaza_restore = snapshot
	plaza_restore_table = -1
	if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.plaza):
		plaza_restore_table = offline_menu.plaza.table_id
	plaza_battle_active = true
	plaza_spectating = spectate
	plaza_close_requested = false
	plaza_close_sent = false
	remote_battle = remote
	ai_timer.stop()
	plaza_timer.wait_time = 0.30
	_send_plaza_battle({"operation": "watch" if spectate else "open", "room": room, "team": team, "friend": friend})


func _send_plaza_battle(payload: Dictionary) -> void:
	if (remote_battle and payload.get("operation") == "poll" and not plaza_spectating
			and bool(settings.get_value("hints", "steven", false)) and not snapshot.has("remoteCampaign")):
		payload.coach = true
	_send("/online/battle" if remote_battle else "/plaza/battle", HTTPClient.METHOD_POST, payload)


func _close_plaza_battle() -> void:
	battle_piles.close()
	if not plaza_battle_active or plaza_close_requested:
		return
	plaza_close_requested = true
	plaza_timer.stop()
	_flush_plaza_close()


func _flush_plaza_close() -> void:
	if not plaza_close_requested or plaza_close_sent or waiting or playback:
		return
	plaza_close_sent = true
	_send_plaza_battle({"operation": "close"})
	if not waiting:
		_receive_plaza_battle(0, {})


func _plaza_draft(move: Dictionary) -> void:
	if plaza_battle_active and not waiting:
		_send_plaza_battle({"operation": "draft", "move": move})


func _native_release_mismatch(data: Dictionary) -> bool:
	var server := str(data.get("remoteVersion", ""))
	var client := str(data.get("clientVersion", ""))
	return not server.is_empty() and not client.is_empty() and server != client


func _receive_plaza_battle(code: int, data: Dictionary) -> void:
	if plaza_close_requested and not plaza_close_sent:
		_flush_plaza_close()
		return
	if data.get("closed", false) or (plaza_close_sent and plaza_spectating):
		var destination := remote_return if remote_battle else "plaza"
		plaza_battle_active = false
		plaza_spectating = false
		plaza_close_requested = false
		plaza_close_sent = false
		remote_battle = false
		resume_surrender = false
		plaza_timer.stop()
		snapshot = plaza_restore
		plaza_restore = {}
		_reset_choice_clock()
		pinned_log_id = -1
		match_panels.clear_match()
		_render()
		_open_offline_menu(destination)
		if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.plaza):
			offline_menu.plaza.restore_table_id = plaza_restore_table
			if data.has("plaza"):
				offline_menu.plaza.receive(data.plaza, true)
		plaza_restore_table = -1
		return
	if plaza_close_sent:
		plaza_close_requested = false
		plaza_close_sent = false
		plaza_timer.start()
	if code != 200:
		resume_surrender = false
		var message: String = data.get("error", "广场对局连接失败。")
		if remote_battle and data.has("origin") and (not data.has("account") or _native_release_mismatch(data)):
			online_state = data
			plaza_timer.stop()
			plaza_battle_active = false
			plaza_spectating = false
			remote_battle = false
			if not plaza_restore.is_empty():
				snapshot = plaza_restore
				plaza_restore = {}
			_render()
			_open_offline_menu("online")
			if is_instance_valid(offline_menu):
				offline_menu.feedback.text = message
			return
		if not plaza_timer.is_stopped():
			status.text = message
		elif is_instance_valid(offline_menu):
			offline_menu.feedback.text = message
			if is_instance_valid(offline_menu.plaza):
				offline_menu.plaza.message.text = message
			plaza_battle_active = false
			remote_battle = false
		return
	if data.has("replay"):
		replay_data = data.replay
		replay_id = str(data.id).validate_filename()
		_finish_replay_request()
		return
	if not data.has("snapshot"):
		if remote_battle and is_instance_valid(offline_menu) and not is_instance_valid(offline_menu.plaza):
			offline_menu.show_remote_battle_waiting()
		if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.plaza):
			plaza_catalog = data.get("cards", plaza_catalog)
			offline_menu.plaza.show_battle_loading(data)
		elif data.get("following", false):
			status.text = _message_text("请在广场下注后观战" if data.get("followWaiting") == "wager" else "等待好友开始下一场对局")
		if data.get("following", false):
			plaza_timer.wait_time = 2.25 if data.has("followWaiting") else 0.30
		if plaza_timer.is_stopped():
			plaza_timer.start()
		return
	if is_instance_valid(offline_menu):
		_close_offline_menu(false)
		match_panels.clear_match()
		replay_data = ""
		replay_id = ""
		_reset_choice_clock()
		selected_id = ""
		selected_text = ""
		selected_art = ""
	var frame: Dictionary = data.snapshot
	if frame.get("following", false):
		plaza_timer.wait_time = 2.25 if frame.phase == "ended" else 0.30
	if frame.get("following", false) and (snapshot.get("remoteRoom") != frame.get("remoteRoom")
			or snapshot.get("remoteGame") != frame.get("remoteGame")
			or (snapshot.get("phase") == "ended" and frame.phase != "ended")):
		match_panels.clear_match()
		pinned_log_id = -1
	if remote_battle and not plaza_spectating and frame.has("remoteCampaign"):
		remote_return = str(frame.remoteCampaign)
	if (snapshot.get("plaza", false) and snapshot.get("remoteRoom") == frame.get("remoteRoom")
			and snapshot.get("remoteGame") == frame.get("remoteGame") and snapshot.revision == frame.revision
			and frame.presentation.is_empty() and snapshot.get("playbackReady", false) == frame.get("playbackReady", false)
			and snapshot.get("hints", []) == frame.get("hints", [])):
		return
	frame.profile = data.profile
	frame.hidden = plaza_restore.hidden
	frame.logFilters = plaza_restore.logFilters
	frame.plaza = true
	snapshot = frame
	var play_motion: bool = online_state.get("animationSpeed", "normal") != "off" if remote_battle else not reduce_motion
	if play_motion and not frame.presentation.is_empty():
		await _play_events(frame.presentation)
	if plaza_close_requested:
		_flush_plaza_close()
		return
	_render()
	if resume_surrender:
		resume_surrender = false
		_open_surrender()
	if snapshot.phase == "ended" and not frame.get("following", false):
		plaza_timer.stop()
	elif plaza_timer.is_stopped():
		plaza_timer.start()


func _remember(section: String, key: String, value: Variant) -> void:
	settings.set_value(section, key, value)
	if test_session or packaged_verification:
		return
	var result := settings.save("user://battle-settings.cfg")
	if result != OK and is_instance_valid(offline_menu):
		offline_menu.feedback.text = "已应用到本次会话。设备未能保存设置。"


func _settings_section(parent: Container, title: String) -> VBoxContainer:
	var panel := _panel(parent, Color("#162a40"), EDGE, 12)
	_dress_window(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	panel.add_child(column)
	column.add_child(_label(title, 19, GOLD))
	return column


func _open_quick_settings() -> void:
	if is_instance_valid(quick_settings):
		return
	if is_instance_valid(hint_panel):
		hint_panel.hide()
	battle_piles.close()
	get_viewport().gui_release_focus()
	var shade := ColorRect.new()
	shade.name = "QuickSettings"
	shade.color = Color("#070d19ab")
	add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			_close_quick_settings())
	quick_settings = shade
	var frame := PanelContainer.new()
	frame.add_theme_stylebox_override("panel", _style(Color("#142337"), EDGE, 12, 1, 14))
	shade.add_child(frame)
	_dress_window(frame)
	frame.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	var fit := func() -> void:
		var half := Vector2(minf(320, shade.size.x / 2.0 - 20), minf(340, shade.size.y / 2.0 - 20))
		frame.offset_left = -half.x
		frame.offset_right = half.x
		frame.offset_top = -half.y
		frame.offset_bottom = half.y
	shade.resized.connect(fit)
	fit.call()
	var body := VBoxContainer.new()
	frame.add_child(body)
	var header := HBoxContainer.new()
	body.add_child(header)
	var title := _label("游戏设置", 23, GOLD)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(title)
	var done := _button("关闭")
	done.pressed.connect(_close_quick_settings)
	header.add_child(done)
	if deck_picker_button.visible or restart.visible:
		var training_actions := HBoxContainer.new()
		body.add_child(training_actions)
		for control: Button in [deck_picker_button, restart]:
			if not control.visible:
				continue
			var action := _button(control.text)
			action.name = "QuickDeckPicker" if control == deck_picker_button else "QuickRestartTraining"
			action.disabled = control.disabled
			action.pressed.connect(func() -> void:
				_close_quick_settings()
				control.pressed.emit())
			training_actions.add_child(action)
	_build_offline_settings(body, true)
	done.grab_focus()


func _close_quick_settings() -> void:
	if is_instance_valid(quick_settings):
		quick_settings.queue_free()
		quick_settings = null
		_render_hints()


func _build_offline_settings(parent: Container, quick := false) -> void:
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	_scroll(parent, page)
	if not quick:
		_build_display_settings(_settings_section(page, "对局显示"))
	var language_group := _settings_section(page, "语言")
	var language := OptionButton.new()
	language.add_item("简体中文")
	language.add_item("English")
	language.select(1 if locale == "en" else 0)
	language.item_selected.connect(func(index: int) -> void:
		locale = "en" if index == 1 else "zh-CN"
		_remember("appearance", "language", locale)
		_translate_controls()
		if not waiting:
			_send("/language", HTTPClient.METHOD_POST, {"locale": locale}))
	language_group.add_child(language)
	if not quick:
		var appearance := _settings_section(page, "界面风格")
		var theme_preview := _picture(_portrait(ui_theme.asset("hall", "battlefield")), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
		theme_preview.name = "SettingsThemePreview"
		theme_preview.custom_minimum_size = Vector2(220, 116)
		theme_preview.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		theme_preview.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		appearance.add_child(theme_preview)
		var options := HFlowContainer.new()
		appearance.add_child(options)
		var themes := ButtonGroup.new()
		for entry: Dictionary in [{"id": "random", "label": "随机风格"}] + ui_theme.themes:
			var id: String = entry.id
			var choice := _button(entry.label)
			choice.toggle_mode = true
			choice.button_group = themes
			choice.button_pressed = id == settings.get_value("appearance", "theme", "sci-fi")
			choice.pressed.connect(func() -> void:
				_remember("appearance", "theme", id)
				_apply_ui_theme(ui_theme.themes.pick_random().id if id == "random" else id)
				if is_instance_valid(theme_preview):
					theme_preview.texture = _portrait(ui_theme.asset("hall", "battlefield")))
			options.add_child(choice)
	var quality_group := _settings_section(page, "画面质量")
	quality_group.add_child(_label("当前设备", 14, TEXT))
	var quality := OptionButton.new()
	for item in ["流畅", "标准", "高画质"]:
		quality.add_item(item)
	quality.select(graphics_quality)
	quality.name = "GraphicsQuality"
	quality_group.add_child(quality)
	var descriptions := ["减轻转场和特效，保留卡绘和文字的清晰度。", "保留转场和主要特效。", "开启完整特效。"]
	var explanation := _label(descriptions[graphics_quality], 14, MUTED)
	explanation.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	quality_group.add_child(explanation)
	quality.item_selected.connect(func(index: int) -> void:
		graphics_quality = index
		fx.quality = index
		for surface in find_children("BattleCardSurface", "Control", true, false):
			surface.smooth = index == 0
			var layers := surface.get_node_or_null("KeywordLayers") as KeywordLayers
			if layers:
				_configure_keyword_speed(layers)
			surface.queue_redraw()
		explanation.text = _message_text(descriptions[index])
		_remember("graphics", "quality", index))
	_build_audio_settings(_settings_section(page, "音频"))
	_build_hint_settings(_settings_section(page, "提示功能"), quick)
	if not quick:
		_build_notice_settings(_settings_section(page, "通告"))
	if not quick and not snapshot.get("logFilters", []).is_empty():
		var event_filters := _settings_section(page, "日志显示事件")
		event_filters.name = "SettingsEventFilters"
		_build_log_filters(event_filters)


func _build_hint_settings(page: Container, quick: bool) -> void:
	var online := _using_online_settings()
	var options := [["steven", "在联机 AI 对局中显示史蒂文的详细提示" if online else "在本地对局中显示史蒂文的详细提示"]]
	if not online and not quick:
		options.push_front(["actions", "在本地对局中显示最优与次选行动，可展开查看理由"])
	for entry: Array in options:
		var key: String = entry[0]
		var toggle := CheckBox.new()
		toggle.text = _message_text(entry[1])
		toggle.button_pressed = bool(settings.get_value("hints", key, false))
		toggle.toggled.connect(func(value: bool) -> void:
			_remember("hints", key, value)
			_render_hints())
		page.add_child(toggle)


func _build_notice_settings(page: VBoxContainer) -> void:
	notice_settings_box = page
	page.name = "NoticeSettings"
	var online := _using_online_settings()
	page.set_meta("online", online)
	for entry: Array in [["all", "显示所有通告"], ["jackpot", "小游戏头奖"], ["plaza", "广场下注结算"], ["friends", "好友申请"]]:
		var key: String = entry[0]
		if key == "friends" and not online:
			continue
		var toggle := CheckBox.new()
		toggle.name = key
		toggle.text = _message_text(entry[1])
		toggle.toggled.connect(func(value: bool) -> void:
			if waiting:
				_sync_notice_settings()
				return
			for child in page.get_children():
				if child is CheckBox:
					child.disabled = true
			_send("/notice-settings", HTTPClient.METHOD_POST, {"online": online, "key": key, "value": value}))
		page.add_child(toggle)
	_sync_notice_settings()


func _sync_notice_settings() -> void:
	if not is_instance_valid(notice_settings_box):
		return
	var source := online_state if notice_settings_box.get_meta("online") else (snapshot.get("profile", {}) as Dictionary)
	var values: Dictionary = source.get("noticePreferences", {})
	for control in notice_settings_box.get_children():
		if control is CheckBox:
			control.set_pressed_no_signal(values.get(str(control.name), true))
			control.disabled = control.name != "all" and not values.get("all", true)


func _build_display_settings(page: Container) -> void:
	var toggle := CheckBox.new()
	toggle.text = _message_text("默认展开对局日志")
	toggle.button_pressed = log_expanded
	toggle.toggled.connect(_set_log_expanded)
	page.add_child(toggle)
	page.add_child(_label("战斗动画", 16, TEXT))
	var animation := OptionButton.new()
	for item in ["正常", "快速", "极快", "不播放动画"]:
		animation.add_item(item)
	animation.select(_battle_animation_index())
	animation.item_selected.connect(_set_battle_animation)
	page.add_child(animation)


func _battle_animation_index() -> int:
	if _using_online_settings():
		return maxi(0, ["normal", "quick", "fast", "off"].find(online_state.get("animationSpeed", "normal")))
	return 3 if reduce_motion else (2 if playback_rate > 2.0 else (1 if playback_rate > 1.2 else 0))


func _paint_speed_button(button: Button, index: int) -> void:
	var center := button.size * 0.5
	var ink := Color("#63e7fc") if button.button_pressed else ui_theme.readable_ink(TEXT, ui_theme.surface(Color("#142337")))
	if index == 3:
		button.draw_arc(center, 5.0, 0.0, TAU, 24, ink, 1.2, true)
		button.draw_line(center + Vector2(-3, 4), center + Vector2(3, -4), ink, 1.2, true)
		return
	var start := center.x - (index + 1) * 2.7 + 0.5
	for arrow in range(index + 1):
		var x := start + arrow * 5.3
		button.draw_colored_polygon(PackedVector2Array([Vector2(x, center.y - 4.0),
			Vector2(x + 4.0, center.y), Vector2(x, center.y + 4.0)]), ink)


func _set_battle_animation(index: int) -> void:
	if _using_online_settings():
		if not waiting:
			_send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "animation-speed", "value": ["normal", "quick", "fast", "off"][index]})
		return
	reduce_motion = index == 3
	playback_rate = 1.0 / [1.0, 0.69, 0.38, 1.0][index]
	_remember("graphics", "no_animation", reduce_motion)
	_remember("graphics", "speed", playback_rate)
	_sync_battle_header()


func _sync_battle_header() -> void:
	var animation_index := _battle_animation_index()
	if last_keyword_speed != animation_index:
		last_keyword_speed = animation_index
		for layer in find_children("KeywordLayers", "Control", true, false):
			_configure_keyword_speed(layer)
	var team: bool = snapshot.get("team", false)
	var spectating: bool = snapshot.get("spectator", false) or not live_snapshot.is_empty()
	var local: bool = not remote_battle and not plaza_battle_active and not spectating
	turn_clock_toggle.visible = not team and local and not snapshot.has("campaign") and snapshot.get("phase", "") != "ended"
	deck_picker_button.visible = local and not snapshot.has("campaign")
	restart.visible = not spectating and (local or snapshot.has("campaign"))
	surrender_button.visible = not spectating
	if team:
		header_actions.move_child(surrender_button, 0)
		header_actions.move_child(battle_exit, 3)
		if headline.get_parent() != header_home:
			headline.reparent(header_home, false)
		if header_tools.get_parent() != header_actions:
			header_tools.reparent(header_actions, false)
	else:
		header_actions.move_child(battle_exit, 0)
		header_actions.move_child(keywords_button, 1)
		header_actions.move_child(header_speed_plate, 2)
		header_actions.move_child(turn_clock_toggle, 3)
		var bar := header_home.get_parent()
		if headline.get_parent() != bar:
			headline.reparent(bar, false)
			bar.move_child(headline, 1)
		if header_tools.get_parent() != bar:
			header_tools.reparent(bar, false)
	var current := _battle_animation_index()
	for index in range(speed_controls.get_child_count()):
		speed_controls.get_child(index).set_pressed_no_signal(index == current)
		speed_controls.get_child(index).queue_redraw()
	var forecast: Dictionary = snapshot.get("forecast", {})
	forecast_meter.visible = not team and not spectating and not forecast.is_empty()
	if forecast_meter.visible:
		var chance := int(forecast.chance)
		forecast_text.text = "%s · %s" % [_message_text("己方"), _message_text("占优" if chance >= 57 else ("落后" if chance <= 43 else "均衡"))]
		forecast_value.text = "%s %d%%" % [_message_text("胜率估计"), chance]
		forecast_meter.tooltip_text = "\n".join(PackedStringArray(forecast.get("reasons", [])))
		forecast_bar.value = chance
		forecast_bar.add_theme_stylebox_override("background", _style(Color("#362f3e"), Color.TRANSPARENT, 2, 0))
		forecast_bar.add_theme_stylebox_override("fill", _style(Color("#60bebb"), Color.TRANSPARENT, 2, 0))
	_layout_battle_header(team)


func _layout_battle_header(team: bool) -> void:
	var rem := 16.0 if team else _solo_battle_rem()
	var narrow := size.x < 1200.0
	var team_compact := team and size.x <= 1100.0
	var team_turn_panel := team and size.x >= 1150.0 and size.y >= 700.0
	var team_gap := clampf(size.x * 0.0065, 6.0, 10.0)
	var wanted_gap := clampf(size.x * 0.0055, 4.0, 8.0 if team else 9.0)
	var gap := floori(wanted_gap) if team_compact else roundi(wanted_gap)
	var bar_gap := roundi(team_gap if team else clampf(size.x * 0.007, 5.0, 10.0))
	var chrome := StyleBoxEmpty.new()
	chrome.content_margin_bottom = 3.0 if team else 0.0
	battle_header.add_theme_stylebox_override("panel", chrome)
	var bar := battle_header.get_node("HeaderBar") as HBoxContainer
	bar.add_theme_constant_override("separation", bar_gap)
	header_home.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	header_home.add_theme_constant_override("separation", 5 if team else 10)
	header_actions.add_theme_constant_override("separation", gap)
	header_tools.add_theme_constant_override("separation", gap)
	header_actions.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	header_tools.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	header_title.text = _message_text("次元召唤")
	header_glyph.text = "◇" if team else "◈"
	var title_size := roundi(clampf(size.x * 0.015, 20.8, 32.0)) if team_turn_panel else roundi(rem * (1.05 if narrow else 1.45))
	if narrow and not team:
		title_size -= 2
	if not team and not narrow:
		title_size -= roundi(clampf((1420.0 - size.x) * 0.022, 0.0, 4.0))
	var brand_height := maxi(35, roundi(title_size * 1.34)) if team else roundi(rem * 2.0)
	var title_font := _battle_line_font(desktop_bold, title_size, brand_height)
	title_font.spacing_glyph = roundi(title_size * (0.05 if team else 0.08))
	header_title.add_theme_font_override("font", title_font)
	header_title.add_theme_font_size_override("font_size", title_size)
	_battle_line(header_glyph, roundi(rem * 1.6), brand_height)
	_battle_line(headline, roundi(rem * (0.83 if team else 0.875)), roundi(rem * 1.24))
	headline.visible = true
	headline.custom_minimum_size.x = 22.0 if team else roundf(rem * 3.7)
	var turn_pixels := roundi(rem * (1.0 if team_turn_panel else 0.875))
	_battle_line(header_round, turn_pixels, roundi(turn_pixels * 1.2))
	_battle_line(status, turn_pixels, roundi(turn_pixels * 1.2), true)
	var turn_width := clampf(status.get_minimum_size().x + 18.0, 82.0, 136.0) if team_turn_panel else (56.0 if team else clampf(size.x * 0.11, 58.0, rem * 9.0))
	header_turn.custom_minimum_size = Vector2(turn_width, 50.0 if team_turn_panel else 0.0)
	var turn_style: StyleBox = _style(Color("#142337"), EDGE, 6, 1, 0) if team_turn_panel else StyleBoxEmpty.new()
	turn_style.content_margin_left = 8.0 if team_turn_panel else 0.0
	turn_style.content_margin_right = 8.0 if team_turn_panel else 0.0
	header_turn.add_theme_stylebox_override("panel", turn_style)
	var turn_lines := header_round.get_parent() as VBoxContainer
	turn_lines.alignment = BoxContainer.ALIGNMENT_CENTER
	var forecast_width := clampf(size.x * 0.194 - 58.0, 118.0, 244.0)
	forecast_meter.custom_minimum_size.x = clampf(size.x * 0.1 + 19.0, 101.0, 118.0) if narrow else forecast_width
	var forecast_pixels := roundi(rem * 0.73)
	_battle_line(forecast_text, forecast_pixels, roundi(rem))
	_battle_line(forecast_value, forecast_pixels, roundi(rem), true)
	battle_exit.text = "←" if team_compact else battle_exit.tooltip_text
	keywords_button.text = "?" if team_compact else _message_text("关键词")
	surrender_button.text = "⚑" if team_compact else _message_text("投降")
	keywords_button.tooltip_text = _message_text("关键词")
	surrender_button.tooltip_text = _message_text("投降")
	for button: Button in [battle_exit, keywords_button, turn_clock_toggle, surrender_button]:
		var is_exit := button == battle_exit
		var pixels := rem * (0.75 if narrow else (0.8 if is_exit and not team else 0.95))
		var padding := 5 if narrow else (8 if is_exit and not team else 12)
		var height := maxf(36.0, roundf(pixels * 1.55 + 11.0) + (0.0 if team else 1.0))
		if is_exit and narrow and not team:
			height = maxf(30.0, roundf(pixels * 1.35 + 16.0))
		_size_header_button(button, roundi(pixels), height, padding, button == surrender_button)
	_size_header_button(header_music, 16, 36, 0)
	_size_header_button(header_settings, 16, 36, 0)
	header_music.custom_minimum_size.x = 36.0
	header_settings.custom_minimum_size.x = 38.0
	header_speed_plate.add_theme_stylebox_override("panel", _style(Color("#142337"), EDGE, 7, 1, 3))
	for index in range(speed_controls.get_child_count()):
		var button := speed_controls.get_child(index) as Button
		button.custom_minimum_size = Vector2(25 if narrow else 30, 32)
		var selected := _style(Color("#15424f"), CYAN, 4, 1, 0)
		button.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
		button.add_theme_stylebox_override("hover", _style(Color("#254456"), EDGE, 4, 0, 0))
		button.add_theme_stylebox_override("pressed", selected)
		button.add_theme_stylebox_override("hover_pressed", selected)
	var title_width := _header_natural_width(header_title)
	var mode_width := _header_natural_width(headline)
	header_title.custom_minimum_size.x = title_width
	headline.custom_minimum_size.x = mode_width
	var available := _battle_header_rect().size.x
	var required := float(bar.get_theme_constant("separation") * (bar.get_child_count() - 1))
	for control: Control in bar.get_children():
		if control.visible:
			required += control.get_combined_minimum_size().x
	var overflow := maxf(0.0, required - available)
	if overflow > 0.0:
		var mode_budget := maxf(minf(58.0, mode_width), mode_width - overflow)
		_fit_header_label(headline, mode_budget, mode_width)
		_fit_header_label(header_title, maxf(0.0, title_width - maxf(0.0, overflow - (mode_width - mode_budget))), title_width)
	_place_battle_header()


func _header_natural_width(label: Label) -> float:
	var overrun := label.text_overrun_behavior
	label.text_overrun_behavior = TextServer.OVERRUN_NO_TRIMMING
	var width := ceilf(label.get_minimum_size().x) + 2.0
	label.text_overrun_behavior = overrun
	return width


func _fit_header_label(label: Label, width: float, preferred: float) -> void:
	var pixels := label.get_theme_font_size("font_size")
	if width < preferred:
		label.add_theme_font_size_override("font_size", maxi(12, floori(pixels * width / preferred)))
	label.custom_minimum_size.x = width


func _place_battle_header() -> void:
	var bounds := _battle_header_rect()
	var slot := battle_header.get_parent() as Control
	slot.custom_minimum_size.y = 48.0 + _battle_table_clearance()
	battle_header.global_position = bounds.position
	battle_header.size = bounds.size


func _battle_header_rect() -> Rect2:
	var team: bool = snapshot.get("team", false)
	var width := minf(2400.0, size.x) if not team else size.x
	var side := clampf(size.x * 0.0065, 6.0, 13.0) if team else clampf(size.x * 0.015, 9.0, 26.0)
	var height := clampf(size.y * 0.06, 53.0 if size.x >= 1150.0 and size.y >= 700.0 else 44.0, 64.0) if team else clampf(size.y * 0.072, 44.0, 86.0)
	return Rect2((size.x - width) * 0.5 + side, 4.0 if team else 0.0, width - side * 2.0, height)


func _battle_table_clearance() -> float:
	var header_bottom := _battle_header_rect().end.y
	if snapshot.get("team", false):
		return roundf(header_bottom + clampf(size.x * 0.0065, 6.0, 13.0) - 68.0) if size.x >= 1150.0 and size.y >= 700.0 else 0.0
	return maxf(0.0, roundf(header_bottom + clampf(size.y * 0.02, 9.0, 24.0) - 68.0)) if size.y >= 740.0 else 0.0


func _size_header_button(button: Button, pixels: int, height: float, padding: int, danger := false) -> void:
	button.add_theme_font_size_override("font_size", pixels)
	button.add_theme_font_override("font", desktop_font)
	button.custom_minimum_size = Vector2(0, height)
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for state in ["normal", "hover", "pressed", "disabled"]:
		var border := RED if danger else EDGE
		var fill := Color("#3d263e") if danger else Color("#142337")
		if state == "hover" or state == "pressed":
			border = CYAN
			fill = fill.lightened(0.13)
		var chrome := _style(fill, border, 7, 1, 0)
		chrome.content_margin_left = padding + 1
		chrome.content_margin_right = padding + 1
		button.add_theme_stylebox_override(state, chrome)
	_sync_button_ink(button)
	for icon: TextureRect in button.find_children("*", "TextureRect", false, false):
		var chrome := button.get_theme_stylebox("normal") as StyleBoxFlat
		icon.modulate = ui_theme.readable_ink(TEXT, chrome.bg_color)


func _using_online_settings() -> bool:
	return online_state.has("account") and (remote_battle or online_client or (
		is_instance_valid(offline_menu) and offline_menu.page_name == "settings" and offline_menu.settings_for_online))


func _build_audio_settings(page: Container) -> void:
	for key in ["autoplay", "shuffle"]:
		var option := CheckBox.new()
		option.text = _message_text("自动播放音乐" if key == "autoplay" else "随机播放")
		option.button_pressed = music[key]
		option.toggled.connect(func(checked: bool) -> void:
			music[key] = checked
			music._reset_order()
			_remember("music", key, checked))
		page.add_child(option)
	for channel in [["总音量", "master", master_volume], ["音乐音量", "volume", music.volume],
			["音效", "effects", effects_volume], ["语音", "voice", voice_volume], ["曲间停顿（秒）", "gap", music.gap, 15.0],
			["淡入（秒）", "fade_in", music.fade_in, 12.0], ["淡出（秒）", "fade_out", music.fade_out, 12.0]]:
		var row := HBoxContainer.new()
		page.add_child(row)
		row.add_child(_label(channel[0], 15, TEXT))
		var slider := HSlider.new()
		var seconds: bool = channel.size() == 4
		slider.max_value = channel[3] if seconds else 1.0
		slider.step = 0.1 if seconds else 0.01
		slider.value = channel[2]
		slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(slider)
		var value_label := _label(("%.1f 秒" % slider.value) if seconds else ("%d%%" % roundi(slider.value * 100)), 15, MUTED)
		row.add_child(value_label)
		var channel_id: String = channel[1]
		var section := "audio" if channel_id in ["master", "effects", "voice"] else "music"
		slider.value_changed.connect(func(value: float) -> void:
			match channel_id:
				"master": master_volume = value
				"effects": effects_volume = value
				"voice": voice_volume = value
				_: music[channel_id] = value
			value_label.text = ("%.1f 秒" % value) if seconds else ("%d%%" % roundi(value * 100))
			if channel_id in ["master", "volume"]:
				music._apply_gain(music.phase_gain))
		slider.drag_ended.connect(func(changed: bool) -> void:
			if changed:
				_remember(section, channel_id, slider.value))
		slider.focus_exited.connect(func() -> void: _remember(section, channel_id, slider.value))
	var preview_sound := _button("试听音效")
	preview_sound.set_meta("ui_feedback", "")
	preview_sound.pressed.connect(func() -> void: _play_sound("draw"))
	page.add_child(preview_sound)


func _translate_controls() -> void:
	get_window().title = _message_text("次元召唤")
	for node: Control in find_children("*", "Control", true, false):
		if (node is Button or node is Label) and node.has_meta("native_title"):
			var source: String = node.get_meta("native_title")
			if node.text == source or node.text == english.get(source, source):
				node.text = _message_text(source)


func _apply_ui_theme(id: String) -> void:
	ui_theme.select(id)
	_apply_control_theme()
	_update_opening_backdrop()
	for node: Control in find_children("*", "Control", true, false):
		if node.has_meta("themed_window"):
			node.queue_redraw()
		var styles: Array[String] = []
		if node is PanelContainer or node is Panel:
			styles = ["panel"]
		elif node is Button:
			styles = ["normal", "hover", "pressed", "disabled", "focus"]
			if node.has_theme_color_override("font_color"):
				node.add_theme_color_override("font_color", ui_theme.foreground(TEXT))
				node.add_theme_color_override("font_hover_color", ui_theme.foreground(TEXT))
				node.add_theme_color_override("font_pressed_color", ui_theme.foreground(TEXT))
				node.add_theme_color_override("font_disabled_color", ui_theme.foreground(MUTED))
		elif node is Label:
			styles = ["normal"]
			if node.has_meta("native_ink") and not node.has_meta("fixed_ink"):
				node.add_theme_color_override("font_color", ui_theme.foreground(node.get_meta("native_ink")))
		for key: String in styles:
			if node.has_theme_stylebox_override(key):
				var box: StyleBox = node.get_theme_stylebox(key)
				if box is StyleBoxFlat:
					ui_theme.apply_style(box)
		if node is Button:
			_sync_button_ink(node)
	_refresh_motion_card_look()
	for label: Label in find_children("*", "Label", true, false):
		_sync_label_ink(label)
	_render()


func _update_opening_backdrop() -> void:
	var panel := ui_theme.color("panel", Color("#102338"))
	var edge := panel.darkened(0.35) if panel.get_luminance() < 0.30 else panel.lightened(0.28)
	var gradient := Gradient.new()
	gradient.colors = PackedColorArray([panel, edge])
	opening_backdrop = GradientTexture2D.new()
	opening_backdrop.gradient = gradient
	opening_backdrop.fill = GradientTexture2D.FILL_RADIAL
	opening_backdrop.fill_from = Vector2(0.5, 0.42)
	opening_backdrop.fill_to = Vector2(1.0, 0.94)


func _open_deck_editor(import_code := "") -> void:
	if waiting or playback or is_instance_valid(deck_editor):
		return
	deck_editor_import = import_code
	ai_timer.stop()
	get_viewport().gui_release_focus()
	_send("/deck-editor")


func _open_online_deck_editor() -> void:
	if waiting or playback or is_instance_valid(deck_editor) or not online_state.has("account"):
		return
	_send_online_deck_editor("open")


func _send_online_deck_editor(operation: String, payload: Dictionary = {}) -> void:
	if waiting:
		return
	online_deck_operation = operation
	_send("/online/deck-editor", HTTPClient.METHOD_POST, payload.merged({"operation": operation}, true))


func _show_deck_editor(payload: Dictionary) -> void:
	deck_editor = DeckBuilderPanel.new()
	add_child(deck_editor)
	deck_editor.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	deck_editor.setup(self, payload)


func _refresh_online_decks() -> void:
	if not online_preferred_deck.is_empty() and not online_state.get("decks", []).any(
			func(deck: Dictionary) -> bool: return deck.id == online_preferred_deck):
		online_preferred_deck = ""
	if is_instance_valid(offline_menu) and is_instance_valid(offline_menu.online):
		offline_menu.online.refresh_account_decks(online_state)


func _close_deck_editor(use_id: String = "") -> void:
	if waiting or not is_instance_valid(deck_editor):
		return
	var online := deck_editor.online_account
	remove_child(deck_editor)
	deck_editor.queue_free()
	deck_editor = null
	if online:
		if not use_id.is_empty():
			online_preferred_deck = use_id
		_refresh_online_decks()
		return
	if not use_id.is_empty() or (is_instance_valid(deck_menu) and deck_list.is_empty()):
		preferred_deck_id = use_id
		_close_deck_picker(false)
		deck_list.clear()
		_open_deck_picker()
	else:
		if is_instance_valid(offline_menu) and offline_menu.page_name == "builder":
			offline_menu.open("home")
		_resume_ai()


func _open_deck_picker() -> void:
	if waiting or playback or is_instance_valid(deck_menu):
		return
	ai_timer.stop()
	if deck_list.is_empty():
		_send("/decks")
	else:
		_show_deck_picker()


func _show_deck_picker() -> void:
	deck_menu = PanelContainer.new()
	deck_menu.add_theme_stylebox_override("panel", _style(Color("#0c192cfb"), EDGE, 10, 2, 20))
	_dress_window(deck_menu)
	add_child(deck_menu)
	_sync_battle_layer_visibility()
	deck_menu.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 24)
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	deck_menu.add_child(page)
	var header := HBoxContainer.new()
	page.add_child(header)
	var title := _label("训练 · 选择套牌", 23, CYAN)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(title)
	var format := OptionButton.new()
	format.add_item("1v1")
	format.add_item("2v2")
	format.select(1 if team_training else 0)
	format.item_selected.connect(_change_training_format)
	header.add_child(format)
	var from_format: bool = is_instance_valid(offline_menu) and offline_menu.page_name == "format"
	format.visible = not from_format
	deck_editor_button = _button("套牌构筑")
	deck_editor_button.pressed.connect(_open_deck_editor)
	header.add_child(deck_editor_button)
	var back := _button("返回对战人数" if from_format else ("返回结算" if snapshot.phase == "ended" else "返回对局"))
	back.pressed.connect(_close_deck_picker)
	header.add_child(back)

	var columns := GridContainer.new()
	columns.columns = 2
	columns.size_flags_vertical = Control.SIZE_EXPAND_FILL
	columns.add_theme_constant_override("h_separation", 10)
	columns.add_theme_constant_override("v_separation", 10)
	page.add_child(columns)
	deck_picks.clear()
	deck_previews.clear()
	deck_controls.clear()
	for seat in (["p1", "p2", "p3", "p4"] if team_training else ["p1", "p2"]):
		var panel := _panel(columns, Color("#12273e"), EDGE, 12)
		panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
		var column := VBoxContainer.new()
		column.add_theme_constant_override("separation", 8)
		panel.add_child(column)
		var seat_headers := HBoxContainer.new()
		column.add_child(seat_headers)
		var seat_color := CYAN if seat in ["p1", "p3"] else RED
		var seats := {"p1": "A1", "p2": "B1", "p3": "A2", "p4": "B2"}
		var seat_title := _label(seats[seat] if team_training else ("己方套牌" if seat == "p1" else "对手套牌"), 17, seat_color)
		seat_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		seat_headers.add_child(seat_title)
		var control := OptionButton.new()
		control.add_item("真人")
		control.add_item("AI")
		control.select(0 if snapshot.get("controllers", {}).get(seat, "ai") == "human" else 1)
		deck_controls[seat] = control
		seat_headers.add_child(control)
		var picker := OptionButton.new()
		picker.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		for index in range(deck_list.size()):
			var entry: Dictionary = deck_list[index]
			picker.add_item(("我的套牌 · " if entry.get("personal", false) else "") + entry.name)
			var wanted: String = preferred_deck_id if seat == "p1" and not preferred_deck_id.is_empty() else snapshot.decks.get(seat, {}).get("id", "")
			if entry.id == wanted:
				picker.select(index)
		column.add_child(picker)
		deck_picks[seat] = picker
		picker.item_selected.connect(_preview_preset.bind(seat))
		if seat == "p1":
			var import_row := HBoxContainer.new()
			column.add_child(import_row)
			deck_code = LineEdit.new()
			deck_code.placeholder_text = "粘贴网页版套牌码"
			deck_code.max_length = 1024
			deck_code.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			import_row.add_child(deck_code)
			var inspect := _button("预览套牌码")
			inspect.pressed.connect(_send_deck_selection.bind("/inspect-decks"))
			import_row.add_child(inspect)
			deck_code.text_submitted.connect(func(_value: String) -> void: _send_deck_selection("/inspect-decks"))
		var content := VBoxContainer.new()
		_scroll(column, content)
		deck_previews[seat] = content
	deck_error = _label("", 14, RED)
	deck_error.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	page.add_child(deck_error)
	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 8)
	page.add_child(footer)
	var order_label := _label("行动顺序", 14, TEXT)
	order_label.visible = not team_training
	footer.add_child(order_label)
	deck_order = OptionButton.new()
	deck_order.add_item("左侧先手")
	deck_order.add_item("右侧先手")
	deck_order.select(0 if snapshot.firstSeat == "p1" else 1)
	deck_order.visible = not team_training
	footer.add_child(deck_order)
	var enter := _button("开始新对局")
	enter.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	enter.pressed.connect(_send_deck_selection.bind("/new-match"))
	footer.add_child(enter)
	for seat: String in deck_picks:
		var picker: OptionButton = deck_picks[seat]
		_draw_deck_preview(seat, deck_list[picker.selected])
	preferred_deck_id = ""
	if snapshot.phase == "ended":
		deck_menu.modulate.a = 0.0
		var arrival := deck_menu.create_tween()
		arrival.tween_property(deck_menu, "modulate:a", 1.0, 0.23 / playback_rate).set_trans(Tween.TRANS_CUBIC)


func _change_training_format(index: int) -> void:
	team_training = index == 1
	_play_sound("format-high" if team_training else "format-low", 0.1)
	_close_deck_picker(false)
	_show_deck_picker()


func _preview_preset(index: int, seat: String) -> void:
	if seat == "p1":
		deck_code.clear()
	_draw_deck_preview(seat, deck_list[index])
	deck_error.text = ""


func _draw_deck_preview(seat: String, deck: Dictionary) -> void:
	var content: VBoxContainer = deck_previews[seat]
	_clear(content)
	content.add_child(_label(deck.name, 16, GOLD))
	var lineup := HBoxContainer.new()
	lineup.add_theme_constant_override("separation", 7)
	content.add_child(lineup)
	for unit: Dictionary in deck.units:
		var portrait := _log_face(unit.art, EDGE, 62)
		portrait.tooltip_text = unit.name
		portrait.mouse_filter = Control.MOUSE_FILTER_STOP
		lineup.add_child(portrait)
	var names := PackedStringArray()
	for unit: Dictionary in deck.units:
		names.append(unit.name)
	var units := _label("、".join(names), 13, TEXT)
	units.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content.add_child(units)
	for card: Dictionary in deck.cards:
		var line := HBoxContainer.new()
		content.add_child(line)
		line.add_child(_log_face(card.art, EDGE, 28))
		var name := _label(card.name, 14, TEXT)
		name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		line.add_child(name)
		line.add_child(_label("%s  ×%d" % [card.kind, int(card.count)], 13, MUTED))


func _send_deck_selection(route: String) -> void:
	if waiting or not is_instance_valid(deck_menu):
		return
	var player := deck_code.text.strip_edges()
	if player.is_empty():
		player = deck_list[deck_picks.p1.selected].id
	var rival: String = deck_list[deck_picks.p2.selected].id
	var lineup := {}
	var controllers := {}
	for seat: String in deck_picks:
		lineup[seat] = deck_list[deck_picks[seat].selected].id
		controllers[seat] = "human" if deck_controls[seat].selected == 0 else "ai"
	lineup.p1 = player
	deck_error.text = ""
	awaiting_deck_start = route == "/new-match"
	_send(route, HTTPClient.METHOD_POST, {"revision": snapshot.revision, "player": player, "rival": rival,
		"first": "p1" if deck_order.selected == 0 else "p2",
		"setup": {"mode": "team" if team_training else "solo", "decks": lineup, "controllers": controllers}})


func _close_deck_picker(resume: bool = true) -> void:
	if resume and awaiting_deck_start:
		return
	if is_instance_valid(deck_menu):
		remove_child(deck_menu)
		deck_menu.queue_free()
		deck_menu = null
		_sync_battle_layer_visibility()
	if resume:
		_resume_ai()


func _act(index: int, mute_cipher_wave: bool = false) -> void:
	if waiting or playback:
		return
	selected_id = ""
	selected_text = ""
	selected_art = ""
	selected_keywords.clear()
	if plaza_battle_active:
		_send_plaza_battle({"operation": "action", "revision": snapshot.revision, "index": index})
	else:
		var payload := {"revision": snapshot.revision, "index": index, "muteCipherWave": mute_cipher_wave}
		if turn_clock_data.get("local", false):
			payload.turnRemainingMs = turn_clock_ms
		_send("/action", HTTPClient.METHOD_POST, payload)


func _select(id: String, description: String, art: String = "", keywords: Array = []) -> void:
	selected_id = "" if selected_id == id else id
	selected_text = "" if selected_id.is_empty() else description
	selected_art = "" if selected_id.is_empty() else art
	selected_keywords = [] if selected_id.is_empty() else keywords.duplicate()
	_render_options()


func _activate_face(id: String, description: String, art: String, kind: String, keywords: Array) -> void:
	if waiting or playback:
		return
	var target := _selected_target(id)
	if not target.is_empty():
		_act(int(target.index))
		return
	if selected_id == id and kind in ["hand", "image"]:
		for move: Dictionary in _moves_for(id):
			if move.type in ["PLAY_CARD", "ACTIVE_IMAGE"] and not move.has("target"):
				_act(int(move.index))
				return
		if kind == "hand" and snapshot.playVerdicts.has(id):
			var verdict: Dictionary = snapshot.playVerdicts[id]
			if not verdict.needsTarget and not str(verdict.reason).is_empty():
				status.text = verdict.reason
			return
	_select(id, description, art, keywords)


func _selected_target(id: String) -> Dictionary:
	if selected_id.is_empty() or not snapshot.ourDecision:
		return {}
	for move: Dictionary in _moves_for(selected_id):
		if move.type in ["PLAY_CARD", "ATTACK", "SWAP"] and move.get("target", "") == id:
			return move
	return {}


func _render() -> void:
	battle_exit.text = _message_text("返回广场" if plaza_battle_active and (not remote_battle or remote_return == "online-plaza") else "返回大厅")
	if snapshot.get("campaign", {}).get("trial", false):
		battle_exit.text = _message_text("返回挑战编辑器")
	if snapshot.get("following", false):
		battle_exit.text = _message_text("停止追踪观战")
	battle_exit.tooltip_text = battle_exit.text
	var team: bool = snapshot.get("team", false)
	var controllers: Dictionary = snapshot.get("controllers", {})
	var humans := controllers.values().count("human")
	var round_index := int(snapshot.get("round", ceili(float(snapshot.turn) / (4.0 if team else 2.0))))
	header_round.text = _message_text("起手阶段") if snapshot.phase == "setup" else _message_text("第 {round} 轮").replace("{round}", str(round_index))
	headline.text = "2v2" if team else _message_text("本地双人" if humans > 1 else "本地 AI 对战")
	restart.disabled = false
	deck_picker_button.disabled = false
	surrender_button.disabled = snapshot.phase != "action"
	var campaign: Dictionary = snapshot.get("campaign", {})
	restart.text = "重置关卡" if not campaign.is_empty() else "重开训练"
	if not campaign.is_empty():
		headline.text = campaign.title + " · 第 %d 回合" % int(snapshot.turn)
	if snapshot.phase == "ended":
		status.text = "训练结束"
	elif snapshot.get("waitingForCipher", false):
		status.text = "等待对手处理密文"
	elif snapshot.has("choice"):
		status.text = "等待选择"
	elif snapshot.phase == "setup":
		status.text = "选择起手牌" if snapshot.ourDecision else "等待对手确认起手"
	else:
		var player: Dictionary = snapshot.get("players", {}).get(snapshot.get("active", ""), {})
		status.text = _message_text("你的回合") if snapshot.ourDecision else _message_text("{player}的回合").replace("{player}", player.get("name", _message_text("对手")))
	_render_log()
	_render_board_view(snapshot, true)
	_render_opening()
	_update_choice()
	if snapshot.phase != "action" or snapshot.has("choice"):
		battle_piles.close()
	else:
		battle_piles.refresh(snapshot)
	_render_options()
	_sync_turn_clock()
	_sync_battle_header()
	_refresh_dice_details()
	if plaza_battle_active and snapshot.get("plaza", false):
		headline.text = "%s · 广场对局 · 第 %d 回合" % ["2v2" if snapshot.team else "1v1", int(snapshot.turn)]
		restart.disabled = true
		deck_picker_button.disabled = true
		surrender_button.disabled = snapshot.spectator or snapshot.phase != "action"
		if snapshot.spectator:
			status.text = _message_text("观战中")
	if not live_snapshot.is_empty():
		headline.text = "录像回放 · %s" % snapshot.title
		status.text = "第 %d 回合" % int(snapshot.turn)
		restart.disabled = true
		deck_picker_button.disabled = true
		surrender_button.disabled = true
	_render_handoff()
	_render_operation_notice()
	_render_hints()
	tutorial_guide.show_step(snapshot.get("lesson", {}) if _live_battle_controls_visible() else {})
	if campaign.has("goal") and snapshot.phase != "ended":
		status.text = {"clear": "清空随从", "lethal": "击败敌方牌手", "survive": "挺过 %s 点伤害" % int(campaign.get("damage", 0))}.get(campaign.goal, status.text)
	if snapshot.has("settlement"):
		match_panels.show_outro(snapshot.settlement)


func _render_hints() -> void:
	if is_instance_valid(hint_panel):
		hint_panel.hide()
	var steven := bool(settings.get_value("hints", "steven", false))
	var advice := not remote_battle and bool(settings.get_value("hints", "actions", false))
	if (not (steven or advice) or not snapshot.get("ourDecision", false) or snapshot.get("phase") != "action"
			or snapshot.get("team", false) or snapshot.has("lesson") or snapshot.has("handoff") or snapshot.has("choice")
			or not live_snapshot.is_empty() or is_instance_valid(offline_menu) or is_instance_valid(quick_settings)
			or playback or (plaza_battle_active and not remote_battle)):
		return
	var lines: Array = snapshot.get("hints", []) if remote_battle else hint_data
	if not remote_battle and hint_revision != int(snapshot.revision):
		_request_hints(int(snapshot.revision))
		return
	if lines.is_empty():
		return
	if not is_instance_valid(hint_panel):
		hint_panel = PanelContainer.new()
		hint_panel.name = "BattleHints"
		hint_panel.add_theme_stylebox_override("panel", _style(Color("#17283f"), EDGE, 10, 1, 10))
		add_child(hint_panel)
		_dress_window(hint_panel)
		hint_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
		hint_panel.offset_left = -282
		hint_panel.offset_right = -14
		hint_panel.offset_top = 76
		hint_panel.offset_bottom = 76
		hint_panel.grow_vertical = Control.GROW_DIRECTION_END
	_clear(hint_panel)
	hint_panel.offset_bottom = hint_panel.offset_top
	var column := VBoxContainer.new()
	hint_panel.add_child(column)
	var toggle := _button("▾ " + ("史蒂文的提示" if steven else "行动建议") if hint_detail else (
		"▸ " + ("史蒂文的提示" if steven else "行动建议")))
	toggle.pressed.connect(func() -> void:
		hint_detail = not hint_detail
		_render_hints())
	column.add_child(toggle)
	for index in range(lines.size()):
		if index > 0 and not advice:
			break
		var line: Dictionary = lines[index]
		var caption := _label(("%s · " % ("最优" if index == 0 else "次选") if advice else "") + str(line.label), 14, GOLD)
		caption.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		column.add_child(caption)
		if hint_detail:
			var reason := _label(str(line.reason) + ("\n" + str(line.detail) if line.get("detail", "") else ""), 13, TEXT)
			reason.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			column.add_child(reason)
	hint_panel.show()


func _request_hints(revision: int) -> void:
	hint_revision = revision
	hint_data = []
	if is_instance_valid(hint_request):
		hint_request.cancel_request()
	else:
		hint_request = HTTPRequest.new()
		hint_request.timeout = 9.0
		add_child(hint_request)
		hint_request.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
			var data: Variant = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS and code == 200 else null
			if data is Dictionary and int(data.get("revision", -1)) == hint_revision and int(snapshot.get("revision", -2)) == hint_revision:
				hint_data = data.get("hints", [])
				_render_hints())
	hint_request.request(endpoint + "/hints/" + str(revision), PackedStringArray(["Authorization: Bearer " + token]))


func _render_operation_notice() -> void:
	var notice: Dictionary = snapshot.get("operationNotice", {})
	if notice.is_empty():
		limit_sequence = -1
		return
	if int(notice.sequence) == limit_sequence:
		return
	limit_sequence = int(notice.sequence)
	limit_notice.text = _message_text("已达操作上限，自动结束回合") if notice.count >= notice.limit else \
		"%s · 连续操作 %d/%d" % [notice.name, int(notice.count), int(notice.limit)]
	limit_notice.size = limit_notice.get_combined_minimum_size()
	limit_notice.position = (size - limit_notice.size) * 0.5
	limit_notice.modulate.a = 1.0
	limit_notice.show()
	if limit_animation and limit_animation.is_valid():
		limit_animation.kill()
	limit_animation = create_tween()
	limit_animation.tween_interval(0.9)
	limit_animation.tween_property(limit_notice, "modulate:a", 0.0, 0.25)
	limit_animation.tween_callback(limit_notice.hide)


func _render_handoff() -> void:
	if is_instance_valid(handoff_panel):
		remove_child(handoff_panel)
		handoff_panel.queue_free()
		handoff_panel = null
	if not snapshot.has("handoff"):
		return
	var surface := PanelContainer.new()
	_dress_window(surface)
	surface.add_theme_stylebox_override("panel", _style(Color("#0c192c"), EDGE))
	add_child(surface)
	surface.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	handoff_panel = surface
	var center := CenterContainer.new()
	surface.add_child(center)
	var box := VBoxContainer.new()
	center.add_child(box)
	box.add_child(_label("请交给 " + snapshot.handoff.name, 24, GOLD))
	var ready := _button("继续对局")
	ready.pressed.connect(func() -> void: _send("/handoff", HTTPClient.METHOD_POST, {"revision": snapshot.revision}))
	box.add_child(ready)
	ready.grab_focus()


func _update_choice() -> void:
	var choice: Dictionary = snapshot.get("choice", {})
	var key := str(choice.get("key", ""))
	if key != choice_key:
		choice_key = key
		choice_stashed = false
	panels.show_choice({} if choice_stashed else choice)
	var turn := int(snapshot.turn)
	if choice_clock_turn != turn:
		_reset_choice_clock()
		choice_clock_turn = turn
	var clock: Dictionary = choice.get("clock", {})
	var clock_key := str(clock.get("key", ""))
	if clock_key != choice_clock_key:
		choice_clock_key = clock_key
		last_choice_second = -1
	if not clock_key.is_empty() and not choice_clocks.has(clock_key):
		choice_clocks[clock_key] = float(clock.seconds)
	set_process(not clock_key.is_empty())
	_update_choice_clock_label()


func _reset_choice_clock() -> void:
	choice_clocks.clear()
	choice_clock_key = ""
	last_choice_second = -1
	set_process(false)


func _process(delta: float) -> void:
	if (not choice_clocks.has(choice_clock_key) or waiting or playback
			or plaza_battle_active
			or is_instance_valid(deck_editor) or is_instance_valid(deck_menu)
			or is_instance_valid(match_panels.confirmation) or not get_window().has_focus()):
		return
	var remaining := maxf(0.0, float(choice_clocks[choice_clock_key]) - delta)
	choice_clocks[choice_clock_key] = remaining
	_update_choice_clock_label()
	if remaining <= 0.0 and int(snapshot.revision) != expired_choice_revision:
		expired_choice_revision = int(snapshot.revision)
		_send("/choice-timeout", HTTPClient.METHOD_POST, {"revision": snapshot.revision})


func _update_choice_clock_label() -> void:
	if not choice_clocks.has(choice_clock_key):
		return
	var seconds := ceili(float(choice_clocks[choice_clock_key]))
	if last_choice_second > seconds and seconds >= 1 and seconds <= 10:
		_play_sound("turn-tick")
	last_choice_second = seconds
	panels.set_choice_seconds(seconds)
	if choice_stashed:
		status.text = "等待选择 · %d 秒" % seconds


func _stash_choice() -> void:
	if not snapshot.has("choice") or waiting or playback:
		return
	choice_stashed = true
	_update_choice()
	_render_options()


func _restore_choice() -> void:
	choice_stashed = false
	_update_choice()
	_render_options()


func _choose_option(id: String, mute_wave: bool = false) -> void:
	for move: Dictionary in snapshot.actions:
		if move.get("optionId", "") == id:
			_act(int(move.index), mute_wave)
			return


func _open_glossary(keyword: Dictionary = {}) -> void:
	if not snapshot.is_empty():
		panels.open_glossary(snapshot.glossary, keyword)


func _inspect_battle_payload(title: String, content: String, art: String, keywords: Array) -> void:
	selected_id = ""
	selected_text = title + ("\n\n" + content if not content.is_empty() else "")
	selected_art = art
	selected_keywords = keywords.duplicate()
	_render_options()


func _card_mark_text(marks: Array) -> String:
	var labels := PackedStringArray()
	for mark: String in marks:
		labels.append("幻影" if mark == "phantom" else "衍生")
	return " · " + " · ".join(labels) if not labels.is_empty() else ""


func _render_opening() -> void:
	if is_instance_valid(opening_preview_source):
		opening_preview_source = null
		selected_text = ""
		selected_art = ""
	_clear(opening_view)
	var opening: Dictionary = snapshot.get("opening", {})
	var watching: Dictionary = snapshot.get("spectatorOpening", {})
	field.visible = snapshot.get("phase", "") != "setup" and opening.is_empty() and watching.is_empty()
	hand_tray.visible = field.visible
	_sync_battle_layer_visibility()
	if not field.visible:
		log_detail_scroll.hide()
		_refresh_battle_details()
	_update_battle_field_margin()
	arena.add_theme_stylebox_override("panel", _style(Color.TRANSPARENT, Color.TRANSPARENT, 10, 1, 8))
	table_stage.queue_redraw()
	var show_battle_art: bool = field.visible or snapshot.get("team", false)
	backdrop.texture = _portrait(ui_theme.asset("field", "battlefield")) if show_battle_art else opening_backdrop
	backdrop.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED if show_battle_art else TextureRect.STRETCH_SCALE
	battlefield_shade.visible = field.visible
	if field.visible:
		return
	if not watching.is_empty():
		_render_spectator_opening(watching)
		return
	if opening.is_empty():
		_opening_heading(opening_view, "正在准备起手牌", 21)
		return
	var allied: Dictionary = snapshot.get("teamOpening", {})
	if not allied.is_empty():
		_render_opening_seat(opening_view, "队友的起手牌", allied, false, false, true)
	var player: Dictionary = snapshot.get("players", {}).get(snapshot.get("handSeat", ""), {})
	var name: String = player.get("name", "")
	var title := "你的起手牌" if name.is_empty() or name == _message_text("你") else _message_text("{player}的起手牌").replace("{player}", name)
	_render_opening_seat(opening_view, title, opening, true, false, snapshot.get("team", false))


func _fit_opening() -> void:
	if not opening_center.visible:
		return
	var top := maxf(64.0, battle_header.size.y + 22.0)
	var available := maxf(48.0, size.y - 2.0 * top)
	var spectator_seats := opening_view.find_child("SpectatorOpeningSeats", true, false) as GridContainer
	if is_instance_valid(spectator_seats):
		spectator_seats.columns = 2 if snapshot.get("team", false) else 1
	opening_scroll.custom_minimum_size = Vector2(floorf(size.x * 0.8),
		clampf(opening_panel.get_combined_minimum_size().y, 48.0, available))
	opening_center.position = Vector2(0.0, top)
	opening_center.size = Vector2(size.x, available)


func _opening_heading(parent: Container, title: String, pixels: int) -> void:
	var label := _battle_label(title, pixels, TEXT, true)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	parent.add_child(label)


func _render_opening_seat(parent: Container, title: String, offer: Dictionary, interactive: bool, spectator: bool, team: bool, player: Dictionary = {}) -> void:
	var seat := VBoxContainer.new()
	seat.name = "OpeningSeat"
	seat.add_theme_constant_override("separation", 6)
	seat.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if spectator:
		var ally: bool = player.get("friendly", false)
		var rim := ui_theme.color("home" if ally else "away", CYAN if ally else RED)
		var panel := _panel(parent, Color("#152b41"), rim, 10)
		panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		panel.add_child(seat)
		var header := HBoxContainer.new()
		header.add_theme_constant_override("separation", 8)
		seat.add_child(header)
		var avatar := _picture(_portrait(player.get("avatar", "")), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
		avatar.custom_minimum_size = Vector2(26, 26)
		header.add_child(avatar)
		var name := _battle_label(title, 15, TEXT, true)
		name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		header.add_child(name)
		var confirmed: bool = offer.get("confirmed", false)
		header.add_child(_battle_label("起手牌已确认" if confirmed else "起手阶段", 12, GOLD if confirmed else MUTED))
	else:
		parent.add_child(seat)
		_opening_heading(seat, title, 15 if team else 21)
	var groups := HBoxContainer.new()
	groups.name = "OpeningSeatGroups"
	groups.add_theme_constant_override("separation", clampi(roundi(size.x * 0.011), 5, 14) if not spectator else 5)
	var highlighted := int(offer.get("selected", -1))
	if highlighted >= 0 and not spectator:
		var center := CenterContainer.new()
		seat.add_child(center)
		center.add_child(groups)
		groups.custom_minimum_size.x = minf(245.0, size.x * 0.34)
	else:
		seat.add_child(groups)
	var height := clampf(size.y * (0.135 if spectator and team else 0.15), 48.0, 170.0)
	for index in range(offer.groups.size()):
		if highlighted >= 0 and index != highlighted and not spectator:
			continue
		var group: Dictionary = offer.groups[index]
		var selected: bool = index == highlighted or group.get("selected", false)
		var tile := _panel(groups, Color("#12273e"), GOLD if selected else EDGE, 5 if spectator else 9)
		tile.name = "OpeningGroup%d" % index
		tile.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var stack := VBoxContainer.new()
		stack.add_theme_constant_override("separation", 4 if team or spectator else 8)
		tile.add_child(stack)
		if offer.groups.size() > 1:
			_opening_heading(stack, "第 {number} 组".replace("{number}", str(index + 1)), 12 if spectator else 14)
		var hand_row := HandRow.new()
		hand_row.name = "OpeningCards"
		hand_row.custom_minimum_size.y = height
		hand_row.card_gap = 4.0
		stack.add_child(hand_row)
		var cards: Array = group.get("cards", [])
		for card_index in range(int(group.get("size", cards.size()))):
			var aspect := AspectRatioContainer.new()
			aspect.ratio = 0.75
			hand_row.add_child(aspect)
			if card_index >= cards.size():
				var back := _card_surface(_card_back(), EDGE)
				back.name = "OpeningCardBack"
				aspect.add_child(back)
				continue
			var card: Dictionary = cards[card_index]
			var face := _card_surface(_portrait(card.art), _card_kind_rim(card.kind, EDGE))
			face.name = "OpeningCardFace"
			aspect.add_child(face)
			face.mouse_filter = Control.MOUSE_FILTER_STOP
			face.mouse_entered.connect(_preview_opening_card.bind(card, face))
			face.mouse_exited.connect(_hide_opening_card_preview.bind(face))
		if interactive and highlighted < 0:
			_opening_group_actions(stack, index, group.get("replaced", false))
		elif interactive and selected:
			_opening_heading(stack, "起手牌已确认", 13)
		elif team and not spectator and highlighted < 0:
			var footer_space := Control.new()
			footer_space.custom_minimum_size.y = 28
			footer_space.mouse_filter = Control.MOUSE_FILTER_IGNORE
			stack.add_child(footer_space)
	if not spectator and not interactive and (offer.get("confirmed", false) or highlighted >= 0):
		_opening_heading(seat, "起手牌已确认", 12)


func _opening_group_actions(parent: Container, index: int, replaced: bool) -> void:
	var tools := HBoxContainer.new()
	tools.alignment = BoxContainer.ALIGNMENT_CENTER
	tools.add_theme_constant_override("separation", 4)
	parent.add_child(tools)
	var redraw := _button("已替换" if replaced else "替换")
	var keep := _button("选取")
	redraw.name = "RedrawOpening%d" % index
	keep.name = "KeepOpening%d" % index
	for control: Button in [redraw, keep]:
		control.disabled = true
		control.custom_minimum_size.y = 28
		tools.add_child(control)
	keep.add_theme_stylebox_override("normal", _style(Color("#1a3b52"), EDGE, 6, 1, 6))
	for move: Dictionary in snapshot.actions:
		if int(move.get("group", -1)) != index:
			continue
		var control := redraw if move.type == "REDRAW_OPENING" else (keep if move.type == "KEEP_OPENING" else null)
		if control:
			control.disabled = false
			control.pressed.connect(_act.bind(int(move.index)))


func _render_spectator_opening(watching: Dictionary) -> void:
	var team: bool = snapshot.get("team", false)
	var full: bool = snapshot.get("spectatorOpeningVisibility", "") == "full"
	_opening_heading(opening_view, _message_text("起手阶段") + " · " + _message_text("上帝视角" if full else "观战"), 21)
	var seats := GridContainer.new()
	seats.name = "SpectatorOpeningSeats"
	seats.columns = 2 if team else 1
	seats.add_theme_constant_override("h_separation", 14)
	seats.add_theme_constant_override("v_separation", 12)
	opening_view.add_child(seats)
	for friendly: bool in [false, true]:
		for seat: String in ["p1", "p2", "p3", "p4"]:
			if not watching.has(seat) or not snapshot.players.has(seat) or snapshot.players[seat].friendly != friendly:
				continue
			var player: Dictionary = snapshot.players[seat]
			var title := _message_text("{player}的起手牌").replace("{player}", player.name)
			_render_opening_seat(seats, title, watching[seat], false, true, team, player)


func _preview_opening_card(card: Dictionary, source: Control) -> void:
	if playback:
		return
	opening_preview_source = source
	selected_id = ""
	selected_text = card.name + "\n\n" + card.description
	selected_art = card.get("art", "")
	selected_keywords = []
	_render_options()


func _hide_opening_card_preview(source: Control) -> void:
	if opening_preview_source == source:
		opening_preview_source = null
		_select("", "")


func _render_board_view(view: Dictionary, interactive: bool) -> void:
	board_view = view
	_update_battle_field_margin()
	removed_count.text = str(view.get("removedCards", []).size())
	anchors.clear()
	anchors["showcase"] = arena
	selection_buttons.clear()
	unit_slots.clear()
	team_commanders.clear()
	team_supports.clear()
	solo_resource_spacers.clear()
	playable.clear()
	if interactive:
		for move: Dictionary in snapshot.actions:
			playable[move.get("source", "")] = true
			for source: String in move.get("sources", []):
				playable[source] = true
	var team: bool = view.get("team", false)
	var hand_seat: String = view.get("handSeat", "p1")
	var blue := ["p1", "p3"]
	var red := ["p2", "p4"]
	var near: Array = (blue if hand_seat in blue else red) if team else [hand_seat]
	var far: Array = (red if hand_seat in blue else blue) if team else ["p1" if hand_seat == "p2" else "p2"]
	enemy_partner.visible = team
	friendly_partner.visible = team
	_clear(enemy_hand)
	if not team:
		_add_hand_backs(enemy_hand, int(view.players[far[0]].handCount))
		anchors[far[0] + ":hand"] = enemy_hand
		_position_enemy_hand()
	_render_board(enemy, view.players[far[0]], true, team)
	_render_board(friendly, view.players[near[0]], false, team)
	if team:
		_render_board(enemy_partner, view.players[far[1]], true, true)
		_render_board(friendly_partner, view.players[near[1]], false, true)
		_resize_team_commanders()
		_position_team_supports()
	_queue_unit_size_update()
	hand_tray.move_child(hand, near.find(hand_seat))
	partner_hand.visible = team
	hand.center_bias = 0.0 if team else orders_footer.custom_minimum_size.x * 0.5
	var available := clampf(size.y * 0.125, 68.0, 142.0)
	hand_tray.custom_minimum_size.y = available
	hand.height_limit = clampf(size.y * 0.10, 54.0, 134.0) if team else 0.0
	partner_hand.height_limit = hand.height_limit
	hand.align_bottom = team
	partner_hand.align_bottom = team
	_render_hand(hand, hand_seat, view.hand, int(view.players[hand_seat].handCount), interactive and not view.get("spectator", false))
	if team:
		var partner: String = near[0] if hand_seat == near[1] else near[1]
		_render_hand(partner_hand, partner, view.get("hands", {}).get(partner, []), int(view.players[partner].handCount), false)
		_position_team_hands.call_deferred()


func _position_team_hands() -> void:
	if not board_view.get("team", false):
		return
	var left := minf(22.0, roundf(size.x * 0.012) + 2.0)
	var gap := clampf(size.x * 0.019, 27.0, 31.0)
	var right := orders_column.get_global_rect().position.x - left
	var width := maxf(0.0, right - left - gap)
	var first := width * (1.25 / 2.25)
	var centers := [left + first * 0.5, left + first + gap + (width - first) * 0.5]
	for index in range(2):
		var tray := hand_tray.get_child(index) as HandRow
		if tray:
			tray.center_bias = centers[index] - tray.get_global_rect().get_center().x
			tray.queue_sort()


func _queue_unit_size_update() -> void:
	if not unit_size_update_pending:
		unit_size_update_pending = true
		_sync_unit_sizes.call_deferred()


func _sync_unit_sizes() -> void:
	unit_size_update_pending = false
	if unit_slots.is_empty() or unit_slots.any(func(slot: UnitSlot) -> bool: return slot.size.x <= 0.0 or slot.size.y <= 0.0):
		return
	var horizontal := unit_slots.all(func(slot: UnitSlot) -> bool: return slot.horizontal_at(slot.size))
	var width := INF
	for slot in unit_slots:
		width = minf(width, slot.card_capacity(slot.size, horizontal))
	var pixels := maxf(3.0, floorf(width / 3.0) * 3.0)
	var card := Vector2(pixels, pixels * 4.0 / 3.0)
	for slot in unit_slots:
		if slot.uniform_card != card or slot.uniform_sidebar != horizontal:
			slot.uniform_card = card
			slot.uniform_sidebar = horizontal
			slot.queue_sort()


func _update_battle_field_margin() -> void:
	var team: bool = board_view.get("team", false)
	var full_solo := not team and size.y >= 740.0 and field.visible
	var frame_inset := 0 if team else roundi(maxf(0.0, size.x - 2400.0) * 0.5)
	for side in ["left", "right"]:
		battle_layout.add_theme_constant_override("margin_" + side, 12 + frame_inset)
	var extra_wide := maxf(0.0, size.x - 1620.0)
	var edge := roundi(clampf(size.x * 0.075, 24.0, 115.0 + extra_wide * 0.032)) if team and size.x >= 1100.0 else 0
	arena_field_margin.add_theme_constant_override("margin_left", edge if team else roundi(frame_inset * 0.3))
	arena_field_margin.add_theme_constant_override("margin_right", edge if team else int(size.x * 0.012))
	var team_desktop := team and size.x >= 1150.0 and size.y >= 640.0
	var top := 3 + roundi(extra_wide * 0.019) if team_desktop else (32 + roundi(clampf((size.y - 800.0) * 0.097, 0.0, 55.0)) if not team and size.y >= 740.0 else 9)
	arena_field_margin.add_theme_constant_override("margin_top", top - roundi(_battle_table_clearance()))
	arena_field_margin.add_theme_constant_override("margin_bottom", roundi(size.y * 0.019 + extra_wide * 0.016) if team_desktop else 0)
	table_stage.add_theme_constant_override("separation", -28 if full_solo else 6)
	orders_bottom_gap.custom_minimum_size.y = clampf(size.y * 0.07 - (50.0 if team else 38.0), 0.0, 26.0 if team else 40.0)
	orders_bottom_gap.visible = (full_solo or team) and size.y >= 740.0
	var orders_width := roundf(clampf(size.x * 0.099, 112.0, 176.0))
	orders_footer.custom_minimum_size.x = orders_width
	orders_column.custom_minimum_size.x = orders_width
	battle_actions_scroll.custom_minimum_size.x = orders_width
	var wanted_gap := maxf(0.0, (size.x - frame_inset * 2.0) * (0.008 if team else 0.02) - (8.0 if team else 12.0))
	orders_right_gap.visible = wanted_gap >= 11.0
	orders_right_gap.custom_minimum_size.x = maxf(0.0, wanted_gap - 14.0)
	for spacer in solo_resource_spacers:
		spacer.custom_minimum_size.x = _solo_resource_gap() if full_solo else 0.0
	_position_team_supports()


func _solo_resource_gap() -> float:
	return maxf(0.0, size.x * 0.097 - 15.0 - maxf(0.0, size.x - 2400.0) * 0.5)


func _position_team_supports() -> void:
	for support in team_supports:
		if not is_instance_valid(support):
			continue
		var line := support.get_parent() as HBoxContainer
		var floating := size.x >= 1150.0 and size.y >= 640.0
		if support.top_level != floating:
			support.top_level = floating
			line.queue_sort()
		var image_slot := support.get_node("ImageSlot") as Control
		var right: bool = support.get_meta("right_side")
		var width := minf(clampf(size.x * 0.062, 28.0, 103.0), maxf(28.0, (line.size.y - 61.0) * 0.46)) if floating else 49.0
		if floating and right:
			width -= 7.0
		image_slot.custom_minimum_size = Vector2(width, roundf(width / 0.75))
		support.custom_minimum_size.x = width
		var cipher_grid := support.get_node_or_null("OwnCipherSlots") as GridContainer
		if cipher_grid:
			cipher_grid.columns = 4 if floating else 2
			var cipher_width := minf(floorf((width - 9.0) / 4.0), 22.0) if floating else 23.0
			for child: Control in cipher_grid.get_children():
				child.custom_minimum_size = Vector2(cipher_width, roundf(cipher_width / 0.75))
		if floating:
			var board := arena.get_global_rect()
			var lane_bounds := line.get_global_rect()
			var extent := support.get_combined_minimum_size()
			support.size = extent
			var x := board.end.x - maxf(16.0, size.x * 0.014) - extent.x if right else board.position.x + maxf(10.0, size.x * 0.009)
			var direction := -1.0 if support.get_meta("opposing") else 1.0
			var offset := direction * size.y * 0.05 - (size.y * 0.023 if direction > 0 else size.y * 0.012)
			if direction < 0:
				offset += maxf(0.0, size.x - 1620.0) * 0.025
			else:
				offset += clampf(8.0 - (size.y - 800.0) * 0.032, -7.0, 8.0)
			support.global_position = Vector2(x, lane_bounds.get_center().y + offset - image_slot.custom_minimum_size.y * 0.5)


func _position_orders_footer() -> void:
	var extent := orders_footer.get_combined_minimum_size()
	orders_footer.position = Vector2(0, orders_column.size.y - extent.y)
	orders_footer.size = Vector2(orders_column.size.x, extent.y)


func _resize_team_commanders() -> void:
	for commander in team_commanders:
		var narrow := size.x < 1040.0
		var hand_space := roundf(clampf(size.x * 0.08, 79.0, 130.0) + maxf(0.0, size.x - 1620.0) * 0.22)
		var reserved := commander.get_node_or_null("ConcealedHandSpace") as Control
		if reserved:
			reserved.custom_minimum_size.x = hand_space
			reserved.visible = not narrow
		var backs := commander.find_child("OpponentHand_*", true, false) as HandRow
		if not backs:
			continue
		var readout := commander.get_node("CommanderReadout")
		var target := readout if narrow else commander
		backs.custom_minimum_size.x = 62.0 if narrow else hand_space
		backs.center_bias = minf(0.0, (112.0 - hand_space) * 0.5) if not narrow else 0.0
		if backs.get_parent() != target:
			backs.reparent(target, false)


func _position_enemy_hand() -> void:
	if not is_instance_valid(enemy_hand):
		return
	var board := arena.get_global_rect()
	var width := minf(board.size.x * 0.42, 500.0)
	var height := clampf(size.y * 0.075, 36.0, 69.0) if size.y >= 740.0 else 42.0
	var upper := battle_exit.get_global_rect().end.y + 3.0
	var top := maxf(upper, board.position.y - 17.0)
	for anchor: String in anchors:
		if anchor.ends_with(":hand") and anchors[anchor] == enemy_hand:
			var life: Rect2 = _bounds(anchor.replace(":hand", ":life"))
			if life.has_area():
				height = minf(height, maxf(24.0, life.position.y - top - 4.0))
			break
	enemy_hand.global_position = Vector2(board.get_center().x - width * 0.5, maxf(0.0, top))
	enemy_hand.size = Vector2(width, height)


func _position_solo_hand_count(id: int, opposing: bool) -> void:
	var plate := instance_from_id(id) as PanelContainer
	if not is_instance_valid(plate) or not plate.is_inside_tree():
		return
	plate.visible = _live_battle_controls_visible()
	var resources := plate.get_parent() as VBoxContainer
	var floating := size.x >= 1100.0 and size.y >= 740.0
	if plate.top_level != floating:
		plate.top_level = floating
		resources.queue_sort()
	if floating:
		var bounds := resources.get_global_rect()
		var extent := plate.get_combined_minimum_size()
		var top := arena.get_global_rect().position.y - 2.0 if opposing else hand_tray.get_global_rect().end.y - size.y * 0.073
		plate.size = extent
		plate.global_position = Vector2(bounds.end.x - extent.x - 4.0, top)


func _render_hand(tray: HandRow, seat: String, cards: Array, count: int, interactive: bool) -> void:
	_clear(tray)
	anchors[seat + ":hand"] = tray
	if cards.is_empty():
		_add_hand_backs(tray, count)
	for index in range(cards.size()):
		var card: Dictionary = cards[index]
		var tile := _card(tray, card.id, card.name, card.kind + _card_mark_text(card.marks), card.art, card.description,
			_card_kind_rim(card.kind, Color("#547c95")), false, card.keywords)
		anchors[seat + ":hand:%d" % index] = tile
		if interactive:
			tile.set_meta("drag_type", "hand")
			tile.mouse_entered.connect(func() -> void:
				if not playback and drag.is_empty():
					_play_sound("hand-brush"))


func _add_hand_backs(tray: HandRow, count: int) -> void:
	for index in range(count):
		var pocket := AspectRatioContainer.new()
		pocket.ratio = 0.75
		pocket.name = "ConcealedHandCard%d" % index
		tray.add_child(pocket)
		var holder := HandBack.new()
		pocket.add_child(holder)
		var back := _card_surface(_card_back(), EDGE, false, tray.custom_minimum_size.y <= 25.0 and str(tray.name).begins_with("OpponentHand"))
		holder.add_child(back)
		back.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


func _card_back() -> Texture2D:
	var themed := _portrait(ui_theme.asset("back", ""))
	return themed if themed else _portrait("battle-card-back")


func _render_board(row: VBoxContainer, player: Dictionary, opposing: bool, team: bool = false) -> void:
	_clear(row)
	var tint := RED if opposing else CYAN
	var seat: String = player.id
	if team or not opposing:
		anchors[seat + ":hand"] = row
	var lines := row
	var player_panel: VBoxContainer
	var identity_column: Control
	if not team:
		var formation := HBoxContainer.new()
		formation.size_flags_vertical = Control.SIZE_EXPAND_FILL
		formation.add_theme_constant_override("separation", 12)
		row.add_child(formation)
		identity_column = Control.new()
		identity_column.mouse_filter = Control.MOUSE_FILTER_IGNORE
		identity_column.custom_minimum_size.x = clampf(size.x * 0.111, 77.0, 170.0)
		formation.add_child(identity_column)
		player_panel = VBoxContainer.new()
		player_panel.add_theme_constant_override("separation", 7)
		identity_column.add_child(player_panel)
		lines = VBoxContainer.new()
		lines.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		lines.add_theme_constant_override("separation", 10)
		formation.add_child(lines)
	var commander := HBoxContainer.new()
	commander.name = "Commander_" + seat
	commander.add_theme_constant_override("separation", 5)
	var commander_block := VBoxContainer.new()
	commander_block.add_theme_constant_override("separation", 4)
	if not team:
		commander_block.custom_minimum_size.y = 47.0
	lines.add_child(commander_block)
	commander_block.add_child(commander)
	var identity := HBoxContainer.new()
	identity.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	identity.size_flags_stretch_ratio = 3.0 if team else 1.0
	identity.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	(commander if team else player_panel).add_child(identity)
	var avatar := _card_surface(_portrait(player.avatar), tint, false, true)
	avatar.art_surface = "avatar"
	avatar.set_meta("art", player.avatar)
	var avatar_edge := clampf(size.y * 0.044, 25.0, 58.0) if team else clampf((size.y - 800.0) * 0.13 + 59.0, 36.0, 72.0)
	avatar.custom_minimum_size = Vector2(avatar_edge, avatar_edge)
	identity.add_child(avatar)
	anchors[seat] = avatar
	anchors[seat + ":portrait"] = avatar
	var name_label := _battle_label(player.name, 13 if team else roundi(_solo_battle_rem() * 0.94), TEXT, true)
	name_label.tooltip_text = player.name
	name_label.mouse_filter = Control.MOUSE_FILTER_STOP
	name_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	name_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	identity.add_child(name_label)
	var values := VBoxContainer.new()
	values.name = "CommanderReadout"
	values.add_theme_constant_override("separation", 2)
	values.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if team:
		values.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	values.size_flags_stretch_ratio = 2.8 if team else 4.0
	commander.add_child(values)
	if team:
		team_commanders.append(commander)
	var stats := HBoxContainer.new()
	stats.name = "Health_" + seat
	if team:
		var life_row := HBoxContainer.new()
		commander_block.add_child(life_row)
		stats.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		life_row.add_child(stats)
		var space := Control.new()
		space.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		space.mouse_filter = Control.MOUSE_FILTER_IGNORE
		life_row.add_child(space)
	else:
		values.add_child(stats)
	var health_pixels := roundi(clampf(size.x * 0.01, 14.4, 19.52) if team else _solo_battle_rem() * 0.82)
	var health_value := _battle_value("heart", "%d/%d" % [int(player.health), int(player.maxHealth)], Color("#e2667b"), health_pixels)
	_battle_line(health_value.get_node("Value"), health_pixels, health_pixels, false, true)
	stats.add_child(health_value)
	var health := ProgressBar.new()
	health.max_value = player.maxHealth
	health.value = player.health
	health.show_percentage = false
	health.custom_minimum_size = Vector2(12, 9 if team else 12)
	health.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	health.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	health.add_theme_stylebox_override("background", _style(Color("#432f3c"), Color.TRANSPARENT, 9, 0))
	health.add_theme_stylebox_override("fill", _style(Color("#e77491"), Color.TRANSPARENT, 9, 0))
	stats.add_child(health)
	anchors[seat + ":life"] = stats
	if opposing and not team:
		stats.item_rect_changed.connect(_position_enemy_hand)
	var energy := Control.new()
	energy.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var energy_cells := HBoxContainer.new()
	energy_cells.mouse_filter = Control.MOUSE_FILTER_IGNORE
	energy_cells.alignment = BoxContainer.ALIGNMENT_CENTER
	energy_cells.add_theme_constant_override("separation", 3)
	var cap := int(player.energyCap)
	var cell_width := (clampf(size.x * 0.009, 5.0, 13.0) if team else 38.0) if cap <= 7 else (5.0 if team else 12.0)
	if size.x < 1040.0:
		cell_width = minf(cell_width, 8.0 if team else 20.0)
	var energy_height := clampf(21.0 + (size.x - 1400.0) * 0.006, 21.0, 28.0) if team else 21.0
	energy.custom_minimum_size = Vector2(maxf(52.0 if team else 58.0, cap * (cell_width + 3.0) - 3.0), energy_height)
	for slot in range(cap):
		var cell := Panel.new()
		cell.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var fill := Color("#497ea5") if slot < int(player.energy) else Color("#28394e")
		cell.add_theme_stylebox_override("panel", _style(fill, EDGE, 2))
		cell.custom_minimum_size = Vector2(cell_width, 13 if team else 17)
		cell.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		energy_cells.add_child(cell)
	energy.add_child(energy_cells)
	energy_cells.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var caption := "%d/%d" % [int(player.energy), cap]
	if not team:
		caption += " (%d)" % int(player.energyLimit)
	var energy_pixels := roundi(clampf(size.x * 0.0107, 16.0, 21.6) if team else _solo_battle_rem() * 0.72)
	var energy_ink := _battle_label(caption, energy_pixels, Color.WHITE)
	energy_ink.name = "EnergyValue"
	energy_ink.set_meta("fixed_ink", true)
	energy_ink.add_theme_color_override("font_color", Color.WHITE)
	energy_ink.add_theme_color_override("font_outline_color", Color("#101b30"))
	energy_ink.add_theme_constant_override("outline_size", 3)
	energy_ink.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	energy_ink.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	energy_ink.mouse_filter = Control.MOUSE_FILTER_IGNORE
	energy.add_child(energy_ink)
	energy_ink.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if team and size.x >= 1150.0:
		var cells_width := maxf(0.0, cap * (cell_width + 2.0) - 2.0)
		var label_width := energy_ink.get_minimum_size().x
		energy.custom_minimum_size.x = cells_width + label_width + 4.0
		energy_cells.add_theme_constant_override("separation", 2)
		energy_cells.offset_right = -label_width - 4.0
		energy_ink.offset_left = cells_width + 4.0
	var resource_line := HBoxContainer.new()
	resource_line.name = "Energy_" + seat
	resource_line.alignment = BoxContainer.ALIGNMENT_CENTER
	var resources := VBoxContainer.new()
	resources.add_theme_constant_override("separation", 3)
	if not team and not opposing and size.x >= 1100.0 and size.y >= 740.0:
		var resource_inset := MarginContainer.new()
		var lift := roundi(maxf(0.0, size.y * 0.042 - 20.0))
		resource_inset.add_theme_constant_override("margin_top", -lift)
		resource_inset.add_theme_constant_override("margin_bottom", lift)
		commander.add_child(resource_inset)
		resource_inset.add_child(resources)
	else:
		commander.add_child(resources)
	if not team:
		resources.custom_minimum_size.x = clampf(size.x * 0.133, 119.0, 200.0)
		commander.add_theme_constant_override("separation", 18)
		var spacer := Control.new()
		spacer.custom_minimum_size.x = _solo_resource_gap() if size.y >= 740.0 else 0.0
		spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
		commander.add_child(spacer)
		solo_resource_spacers.append(spacer)
	resources.add_child(resource_line)
	resource_line.add_child(energy)
	anchors[seat + ":energy"] = energy
	if player.has("dice"):
		var dice_button := _battle_icon_button("dice", "⚂", tint, 15)
		dice_button.name = "DiceOdds" + seat
		dice_button.custom_minimum_size = Vector2(30, 28)
		dice_button.tooltip_text = player.name + " · 查看投骰概率"
		dice_button.mouse_entered.connect(_peek_dice.bind(seat))
		dice_button.mouse_exited.connect(_leave_dice.bind(seat))
		dice_button.focus_entered.connect(_peek_dice.bind(seat))
		dice_button.focus_exited.connect(_leave_dice.bind(seat))
		dice_button.pressed.connect(_pin_dice.bind(seat))
		(identity if not team and size.x >= 1040.0 else resource_line).add_child(dice_button)

	var readout := HBoxContainer.new()
	readout.add_theme_constant_override("separation", roundi(clampf(size.x * 0.0055, 4.0, 9.0)) if team else 5)
	(values if team else player_panel).add_child(readout)
	var deck := BattlePileButton.new()
	deck.name = "DeckPile_" + seat
	deck.setup(self, "deck", player, tint, not team)
	deck.pressed.connect(_open_battle_pile.bind("deck", seat))
	readout.add_child(deck)
	anchors[seat + ":deck"] = deck
	var discard := BattlePileButton.new()
	discard.name = "DiscardPile_" + seat
	discard.setup(self, "discard", player, tint, not team)
	discard.pressed.connect(_open_battle_pile.bind("discard", seat))
	readout.add_child(discard)
	anchors[seat + ":discard"] = discard
	var hand_count := _battle_value("hand", str(int(player.handCount)) if team else "%d/7" % int(player.handCount), CYAN, 13)
	if team:
		readout.add_child(hand_count)
	else:
		var count_plate := _panel(resources, Color("#172539"), EDGE, 3)
		count_plate.name = "BattleHandCount_" + seat
		count_plate.visible = _live_battle_controls_visible()
		count_plate.add_theme_stylebox_override("panel", _style(Color("#172539"), EDGE, 3, 1, 2))
		anchors[seat + ":hand-count"] = count_plate
		count_plate.size_flags_horizontal = Control.SIZE_SHRINK_END
		count_plate.mouse_filter = Control.MOUSE_FILTER_IGNORE
		count_plate.add_child(hand_count)
		var place_count := _position_solo_hand_count.bind(count_plate.get_instance_id(), opposing)
		resources.item_rect_changed.connect(place_count, CONNECT_DEFERRED)
		place_count.call_deferred()
	var conditions: Dictionary = player.conditions
	if not conditions.keywords.is_empty() or not conditions.influences.is_empty() or not conditions.get("requiredActions", []).is_empty():
		var details := _compact_button("状态", tint)
		details.add_theme_font_size_override("font_size", 12)
		details.pressed.connect(_inspect_battle_payload.bind(player.name, _condition_text(conditions), "", conditions.keywords))
		readout.add_child(details)
	if opposing and team:
		var backs := HandRow.new()
		backs.name = "OpponentHand_" + seat
		backs.fan_direction = -1.0
		backs.touch_angle_scale = 0.74
		backs.card_gap = 2.0
		backs.fan_padding = 3.0
		backs.custom_minimum_size.y = 28
		backs.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		backs.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		backs.custom_minimum_size.x = 62.0
		commander.add_child(backs)
		_add_hand_backs(backs, int(player.handCount))
		anchors[seat + ":hand"] = backs
	elif team:
		var reserved := Control.new()
		reserved.name = "ConcealedHandSpace"
		reserved.mouse_filter = Control.MOUSE_FILTER_IGNORE
		commander.add_child(reserved)
	var burden: Dictionary = player.burdens
	var burden_line := HBoxContainer.new()
	burden_line.name = "Burdens_" + seat
	burden_line.alignment = BoxContainer.ALIGNMENT_CENTER
	burden_line.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	resources.add_child(burden_line)
	for item: Array in [["playCard", "出牌", burden.PLAY_CARD], ["attack", "攻击", burden.ATTACK],
			["swap", "换位", burden.SWAP], ["deploy", "入场", burden.ENTER]]:
		var chip := _panel(burden_line, Color("#172539"), EDGE, 2)
		chip.tooltip_text = item[1] + "负担"
		chip.add_child(_battle_value(item[0], str(int(item[2])), TEXT, 11 if team else 13))

	var line := HBoxContainer.new()
	line.name = "CardLanes"
	line.add_theme_constant_override("separation", 5 if team else 10)
	line.size_flags_vertical = Control.SIZE_EXPAND_FILL
	lines.add_child(line)
	if not opposing:
		lines.move_child(line, 0)
	if identity_column:
		var place_identity := func() -> void:
			var bounds := identity_column.get_global_rect()
			var extent := player_panel.get_combined_minimum_size()
			var desktop := size.x >= 1100.0 and size.y >= 740.0
			var top := (bounds.size.y - extent.y) * 0.5
			if desktop:
				top = line.get_global_rect().get_center().y - bounds.position.y - size.y * (0.117 if opposing else 0.098)
				top += maxf(0.0, size.y - 900.0) * (0.08 if opposing else 0.04)
			var left := -roundf(size.x * 0.0045 + maxf(0.0, size.x - 2400.0) * 0.11) if desktop else 0.0
			player_panel.position = Vector2(left, clampf(top, 0.0, maxf(0.0, bounds.size.y - extent.y)))
			player_panel.size = Vector2(bounds.size.x, extent.y)
		line.item_rect_changed.connect(place_identity, CONNECT_DEFERRED)
		identity_column.resized.connect(place_identity, CONNECT_DEFERRED)
		player_panel.minimum_size_changed.connect(place_identity, CONNECT_DEFERRED)
	for unit: Dictionary in player.units:
		var lane := UnitSlot.new()
		lane.team = team
		lane.opposing = opposing
		lane.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		lane.size_flags_vertical = Control.SIZE_EXPAND_FILL
		line.add_child(lane)
		unit_slots.append(lane)
		lane.resized.connect(_queue_unit_size_update)
		var detail := ""
		var flag := ""
		if unit.has("attack"):
			detail = ("⚔%s ♥%s/%s" if team else "⚔ %s     ♥ %s/%s") % [unit.attack, unit.health, unit.maxHealth]
		match unit.get("status", ""):
			"NOT_DEPLOYED": flag = "未入场"
		var unit_info: Dictionary = unit.get("details", {})
		var text := _unit_info_text(unit, unit_info)
		var meanings: Array = unit_info.get("keywords", []) + unit_info.get("definitions", [])
		var tile := _card(lane, unit.get("id", ""), unit.name, detail, unit.get("art", ""), text, tint, true, meanings)
		if unit.has("attack"):
			_unit_stats(tile, str(unit.attack), "%s/%s" % [unit.health, unit.maxHealth])
		var face := tile.get_node_or_null("BattleCardSurface") as CardSurface
		if face != null:
			face.badges = _keyword_badges(unit_info.get("keywords", []))
			face.dormant = unit.get("status", "") == "DORMANT"
			face.undeployed = unit.get("status", "") == "NOT_DEPLOYED"
			face.sleep_count = int(unit.get("sleep", 0))
			_set_keyword_layers(face, unit_info.get("keywords", []), unit_info.get("frenzyReady", false), false)
		if unit.get("owner", "") == board_view.handSeat:
			tile.set_meta("drag_type", "unit")
			tile.set_meta("lane", unit.get("laneKey", ""))
		anchors[seat + ":lane:" + str(unit.get("laneKey", ""))] = tile
		if not flag.is_empty():
			var state := _label(flag, 12, TEXT)
			state.add_theme_stylebox_override("normal", _style(Color("#142337ed"), tint, 4, 1, 3))
			state.mouse_filter = Control.MOUSE_FILTER_IGNORE
			tile.add_child(state)
			state.position = Vector2(5, 5)
		_unit_sidebar(lane, unit, unit_info, tint, team)

	_build_board_support(line, player, team, row == enemy_partner or row == friendly_partner, opposing)


func _build_board_support(line: HBoxContainer, player: Dictionary, team: bool, right: bool, opposing: bool) -> void:
	var seat: String = player.id
	var support := VBoxContainer.new()
	support.name = "BattleSupport_" + seat
	support.alignment = BoxContainer.ALIGNMENT_CENTER
	support.add_theme_constant_override("separation", 4)
	support.mouse_filter = Control.MOUSE_FILTER_IGNORE
	support.custom_minimum_size.x = 49 if team else clampf(size.x * 0.093, 82.0, 146.0)
	if team:
		line.add_child(support)
	else:
		var slot := Control.new()
		slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
		slot.custom_minimum_size.x = support.custom_minimum_size.x
		line.add_child(slot)
		slot.add_child(support)
		var place_support := func() -> void:
			var extent := support.get_combined_minimum_size()
			var raised := size.x >= 1100.0 and size.y >= 740.0 and opposing
			support.size = Vector2(slot.size.x, extent.y)
			support.position = Vector2(0, (slot.size.y - extent.y) * 0.5 - size.y * 0.027 if raised else maxf(0.0, (slot.size.y - extent.y) * 0.5))
		slot.resized.connect(place_support, CONNECT_DEFERRED)
		support.minimum_size_changed.connect(place_support, CONNECT_DEFERRED)
	var image_slot := VBoxContainer.new()
	image_slot.name = "ImageSlot"
	image_slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	image_slot.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var width := 49.0 if team else minf(clampf(size.x * 0.085, 68.0, 146.0), size.y * 0.138)
	image_slot.custom_minimum_size = Vector2(width, roundf(width / 0.75))
	support.add_child(image_slot)
	anchors[seat + ":image"] = image_slot
	if player.image is Dictionary:
		var image: Dictionary = player.image
		var tile := _card(image_slot, image.id, image.name, "耐久 %s" % _durability(image.durability), image.art, image.description,
			GOLD, false, image.keywords)
		tile.set_meta("action_kind", "image")
	if player.controlled:
		_cipher_slots(support, player.ciphers, seat, team)
	else:
		var ciphers := _battle_label("密文 %d" % int(player.cipherCount), 11, TEXT)
		ciphers.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_battle_line(ciphers, 11, 22)
		support.add_child(ciphers)
		anchors[seat + ":cipher"] = ciphers
	if team:
		support.set_meta("right_side", right)
		support.set_meta("opposing", opposing)
		team_supports.append(support)
		line.item_rect_changed.connect(_position_team_supports, CONNECT_DEFERRED)


func _condition_text(conditions: Dictionary) -> String:
	var lines := PackedStringArray(conditions.get("requiredActions", []))
	var keywords := PackedStringArray()
	for keyword: Dictionary in conditions.get("keywords", []):
		keywords.append(keyword.name)
	if not keywords.is_empty():
		lines.append("当前关键词　" + "、".join(keywords))
	var influences := PackedStringArray(conditions.get("influences", []))
	if not influences.is_empty():
		lines.append("受影响　" + "、".join(influences))
	return "\n".join(lines)


func _peek_dice(seat: String) -> void:
	if not playback:
		dice_hover = seat
		_refresh_dice_details()


func _leave_dice(seat: String) -> void:
	if dice_hover == seat:
		dice_hover = ""
		_refresh_dice_details()


func _pin_dice(seat: String) -> void:
	dice_pinned = "" if dice_pinned == seat else seat
	dice_hover = dice_pinned
	_refresh_dice_details()


func _refresh_dice_details() -> void:
	var seat := dice_hover if not dice_hover.is_empty() else dice_pinned
	var players: Dictionary = snapshot.get("players", {})
	var player: Dictionary = players.get(seat, {})
	var odds: Dictionary = player.get("dice", {})
	dice_detail_scroll.visible = not odds.is_empty() and not playback
	_refresh_battle_details()
	_clear(dice_details)
	if not dice_detail_scroll.visible:
		return
	dice_details.add_child(_label(player.name, 14, MUTED))
	dice_details.add_child(_label("%d 面骰 · 当前概率" % int(odds.size), 16, CYAN))
	var columns := GridContainer.new()
	columns.columns = 2
	columns.add_theme_constant_override("h_separation", 9)
	columns.add_theme_constant_override("v_separation", 3)
	dice_details.add_child(columns)
	for face: Dictionary in odds.faces:
		var row := HBoxContainer.new()
		row.name = "DiceOddsFace%d" % int(face.face)
		row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		columns.add_child(row)
		var value := _label("%d 点" % int(face.face), 13, TEXT)
		value.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(value)
		row.add_child(_label(face.percent, 13, GOLD))


func _refresh_battle_details() -> void:
	card_detail_scroll.visible = not dice_detail_scroll.visible and not log_detail_scroll.visible and not selected_text.is_empty()
	battle_details_panel.visible = not is_instance_valid(offline_menu) and not is_instance_valid(deck_menu) and snapshot.get("phase") != "ended" and (
		dice_detail_scroll.visible or log_detail_scroll.visible or card_detail_scroll.visible)
	if battle_details_panel.visible:
		_position_battle_details()


func _sync_battle_layer_visibility() -> void:
	var in_battle := not is_instance_valid(offline_menu)
	var show_controls := _live_battle_controls_visible()
	log_rail.visible = show_controls
	log_stack.visible = show_controls
	removed_pile.visible = show_controls
	for anchor: String in anchors:
		if anchor.ends_with(":hand-count") and is_instance_valid(anchors[anchor]):
			anchors[anchor].visible = show_controls
	if not show_controls:
		tutorial_guide.show_step({})
	elif not tutorial_guide.visible and snapshot.has("lesson"):
		tutorial_guide.show_step(snapshot.lesson)
	opening_center.visible = in_battle and not field.visible
	if opening_center.visible:
		_fit_opening.call_deferred()
	enemy_hand.visible = show_controls and not snapshot.get("team", false)
	_refresh_battle_details()


func _live_battle_controls_visible() -> bool:
	return (not is_instance_valid(offline_menu) and not is_instance_valid(deck_menu) and field.visible
		and snapshot.get("phase", "") not in ["setup", "ended"] and not snapshot.has("settlement"))


func _position_battle_details() -> void:
	if not is_instance_valid(battle_details_panel) or not battle_details_panel.visible:
		return
	var frame := arena.get_global_rect()
	var width := minf(306.0, frame.size.x * 0.38)
	var height := minf(frame.size.y * 0.64, 420.0)
	if dice_detail_scroll.visible:
		width = minf(230.0, width)
		height = minf(172.0, height)
	var x := frame.end.x - width - 12.0
	var y := frame.position.y + (frame.size.y - height) * 0.5
	if log_detail_scroll.visible:
		var row := log_row_buttons.get(int(inspected_log.get("id", -1))) as Control
		var rect := row.get_global_rect() if is_instance_valid(row) else log_stack.get_global_rect()
		var targets: Array = inspected_log.get("targets", [])
		width = clampf((_log_face_size() + 11.0) * (targets.size() + 1), 230.0, minf(550.0, frame.size.x - 20.0))
		height = clampf(70.0 + _log_face_size() * ceilf(maxf(1.0, targets.size() + 1.0) / maxf(1.0, floorf(width / (_log_face_size() + 22.0)))), 98.0, 245.0)
		x = minf(rect.end.x + 5.0, frame.end.x - width)
		y = clampf(rect.position.y, frame.position.y, frame.end.y - height)
	elif card_detail_scroll.visible and (is_instance_valid(opening_preview_source) or anchors.has(selected_id)):
		var source := opening_preview_source.get_global_rect() if is_instance_valid(opening_preview_source) else _bounds(selected_id)
		if source.has_area():
			x = source.end.x + 10.0 if source.end.x + width + 10.0 <= frame.end.x else source.position.x - width - 10.0
			x = clampf(x, frame.position.x + 8.0, frame.end.x - width)
			y = clampf(source.get_center().y - height * 0.5, frame.position.y + 8.0, frame.end.y - height)
	battle_details_panel.global_position = Vector2(x, y)
	battle_details_panel.size = Vector2(width, height)


func _unit_info_text(unit: Dictionary, details: Dictionary) -> String:
	var parts := PackedStringArray()
	for key in ["attributes", "skills"]:
		var value := str(details.get(key, ""))
		if not value.is_empty():
			parts.append(value)
	parts.append_array(PackedStringArray(details.get("skillLimits", [])))
	if details.has("marks"):
		parts.append("印记　%s/%s" % [str(int(details.marks.count)), _durability(details.marks.limit)])
	var conditions := _condition_text(details)
	if not conditions.is_empty():
		parts.append(conditions)
	if not str(unit.get("description", "")).is_empty():
		parts.append(str(unit.description))
	return "\n".join(parts)


func _durability(value: Variant) -> String:
	return "∞" if value == null else str(int(value))


func _unit_sidebar(lane: Container, unit: Dictionary, details: Dictionary, _tint: Color, team: bool) -> void:
	var region := Control.new()
	region.name = "UnitSidebar"
	region.clip_contents = true
	region.size_flags_vertical = Control.SIZE_EXPAND_FILL
	region.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lane.add_child(region)
	var sidebar := VBoxContainer.new()
	sidebar.add_theme_constant_override("separation", 2)
	sidebar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sidebar.alignment = BoxContainer.ALIGNMENT_CENTER
	region.add_child(sidebar)
	sidebar.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var status := HBoxContainer.new()
	status.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lane_name := _battle_label(unit.lane, 11, TEXT)
	lane_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lane_name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	status.add_child(lane_name)
	var state_name := str({"ALIVE": "存活", "DORMANT": "休眠", "NOT_DEPLOYED": "未入场",
		"REMOVED": "退场"}.get(unit.get("status", ""), ""))
	var state_label := _battle_label(state_name, 11, GOLD)
	status.add_child(state_label)
	sidebar.add_child(status)
	var title := _battle_label(unit.name, 13 if team else 15, TEXT, true)
	title.name = "UnitName"
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	sidebar.add_child(title)
	var skills := _battle_label(str(details.get("skills", "")), 11 if team else 13, MUTED)
	skills.name = "UnitSkills"
	skills.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	sidebar.add_child(skills)
	var restrictions := PackedStringArray(details.get("skillLimits", []))
	if details.has("marks"):
		restrictions.append("印记 %s/%s" % [str(int(details.marks.count)), _durability(details.marks.limit)])
	var conditions := _condition_text(details)
	if not conditions.is_empty():
		restrictions.append(conditions)
	var effects := _battle_label("\n".join(restrictions), 11 if team else 13, MUTED)
	effects.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var effect_scroll := _scroll(sidebar, effects)
	effect_scroll.custom_minimum_size.y = clampf(restrictions.size() * (15.0 if team else 17.0), 16.0, 60.0)
	effect_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
	effect_scroll.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_unit_accessories(sidebar, unit, details, team)
	var accessory := sidebar.get_node_or_null("UnitAccessories") as Control
	region.resized.connect(func() -> void:
		var compact: bool = region.get_meta("compact_slot", true)
		var card := lane.get_child(0) as Control
		var rem := _solo_battle_rem()
		var title_pixels := (13 if compact else maxi(10, roundi(card.size.x * 0.085))) if team else roundi(clampf(size.y * 0.015, rem * 0.75, rem * 1.02))
		var caption_pixels := maxi(9, roundi(title_pixels * 0.83)) if team else roundi(clampf(size.y * 0.0125, rem * 0.67, rem * 0.84))
		_battle_line(lane_name, caption_pixels, roundi(caption_pixels * 1.2))
		_battle_line(state_label, caption_pixels, roundi(caption_pixels * 1.2))
		_battle_line(title, title_pixels, 21 if team and compact else roundi(title_pixels * 1.22), false, not (team and compact))
		_battle_line(skills, caption_pixels, roundi(caption_pixels * 1.2))
		_battle_line(effects, caption_pixels, roundi(caption_pixels * 1.2))
		title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER if compact else HORIZONTAL_ALIGNMENT_LEFT
		status.visible = not compact and region.size.y >= 57.0
		skills.visible = status.visible and not skills.text.is_empty()
		effect_scroll.visible = not compact and region.size.y >= 80.0 and not effects.text.is_empty()
		if accessory:
			accessory.visible = not compact and region.size.y >= 68.0
	)


func _unit_accessories(lane: Container, unit: Dictionary, details: Dictionary, compact: bool = false) -> void:
	var statuses: Array = details.get("keywords", []).filter(func(item): return item.id != "sleep")
	if statuses.is_empty() and not details.has("plugin") and not details.has("marks"):
		return
	var row := HBoxContainer.new()
	row.name = "UnitAccessories"
	row.custom_minimum_size.y = 25
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 3)
	lane.add_child(row)
	if details.has("plugin"):
		var plugin: Dictionary = details.plugin
		var durability := _durability(plugin.durability)
		var text := "插件 · 耐久 " + durability + ("/" + _durability(plugin.maxDurability) if plugin.durability != null else "")
		text += _card_mark_text(plugin.marks)
		var badge := _small_card_button(plugin.art, durability, Color("#ebc78a"), Vector2(34 if compact else 49, 25))
		badge.name = "PluginSlot"
		badge.tooltip_text = plugin.name + "\n" + text + "\n" + plugin.description
		badge.pressed.connect(_inspect_battle_payload.bind(plugin.name, text + "\n" + plugin.description, plugin.art, plugin.keywords))
		badge.focus_entered.connect(_inspect_battle_payload.bind(plugin.name, text + "\n" + plugin.description, plugin.art, plugin.keywords))
		row.add_child(badge)
		anchors[plugin.id] = badge
	if statuses.size() == 1:
		var keyword: Dictionary = statuses[0]
		var button := _compact_button("状态" if compact else keyword.name, Color("#cdb1ff"))
		button.tooltip_text = keyword.meaning
		button.pressed.connect(_open_glossary.bind(keyword))
		row.add_child(button)
	elif not statuses.is_empty() or details.has("marks"):
		var button := _compact_button("状态", Color("#cdb1ff"))
		button.pressed.connect(_inspect_battle_payload.bind(unit.name, _unit_info_text(unit, details), unit.get("art", ""), details.keywords))
		row.add_child(button)


func _compact_button(title: String, edge: Color) -> Button:
	var button := _button(title)
	button.add_theme_font_size_override("font_size", 11)
	button.add_theme_stylebox_override("normal", _style(Color("#142337ed"), edge, 4, 1, 3))
	button.add_theme_stylebox_override("hover", _style(Color("#263452"), edge, 4, 1, 3))
	button.add_theme_stylebox_override("pressed", _style(Color("#324360"), edge, 4, 1, 3))
	return button


func _small_card_button(art: String, label: String, tint: Color, dimensions: Vector2) -> Button:
	var button := _compact_button(label, tint)
	button.custom_minimum_size = dimensions
	var texture := _portrait(art)
	if texture:
		for state in ["normal", "hover", "pressed", "disabled"]:
			button.add_theme_stylebox_override(state, StyleBoxEmpty.new())
		var plate := _card_surface(texture, tint, false, true)
		plate.show_behind_parent = true
		button.add_child(plate)
		plate.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
		plate.offset_left = -dimensions.y * 0.375
		plate.offset_right = dimensions.y * 0.375
		plate.offset_top = -dimensions.y * 0.5
		plate.offset_bottom = dimensions.y * 0.5
		button.add_theme_color_override("font_color", Color.WHITE)
		button.add_theme_color_override("font_outline_color", Color("#151321"))
		button.add_theme_constant_override("outline_size", 4)
	button.set_meta("art", art)
	return button


func _cipher_slots(parent: Container, ciphers: Array, seat: String = "p1", compact: bool = false) -> void:
	var cipher_grid := GridContainer.new()
	cipher_grid.name = "OwnCipherSlots"
	var compact_team := compact and (size.x < 1150.0 or size.y < 640.0)
	cipher_grid.columns = 2 if compact_team else 4
	cipher_grid.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	cipher_grid.add_theme_constant_override("h_separation", 3)
	cipher_grid.add_theme_constant_override("v_separation", 3)
	parent.add_child(cipher_grid)
	anchors[seat + ":cipher"] = cipher_grid
	var tint := Color("#b995fb")
	for index in range(4):
		var card: Dictionary = ciphers[index] if index < ciphers.size() else {}
		var muted: bool = card.get("muted", false)
		var border := Color("#6a627d") if muted else tint
		var width := (24.0 if compact_team else clampf(size.x * 0.0125, 14.0, 22.0)) if compact else clampf(size.x * 0.019, 17.0, 29.0)
		var button := _small_card_button(card.get("art", ""), "◇" if card.is_empty() else ("×" if muted else ""), border, Vector2(width, roundf(width / 0.75)))
		button.name = "CipherSlot%d" % index
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cipher_grid.add_child(button)
		if card.is_empty():
			button.disabled = true
			button.tooltip_text = "空密文槽"
			continue
		button.set_meta("muted", muted)
		button.modulate = Color("#a7a5b3") if muted else Color.WHITE
		button.tooltip_text = card.name + (" · 询问已关闭" if muted else " · 询问已开启") + "\n" + card.description
		button.pressed.connect(_toggle_cipher.bind(card.id, muted))
		button.focus_entered.connect(_inspect_battle_payload.bind(card.name, card.description, card.art, card.keywords))
		button.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_RIGHT:
				_inspect_battle_payload(card.name, card.description, card.art, card.keywords)
				button.accept_event()
		)
		anchors[card.id] = button


func _toggle_cipher(id: String, ask: bool) -> void:
	if not waiting and not playback and snapshot.ourDecision:
		if plaza_battle_active:
			_send_plaza_battle({"operation": "cipher", "revision": snapshot.revision, "card": id, "ask": ask})
		else:
			_send("/cipher-prompt", HTTPClient.METHOD_POST, {"revision": snapshot.revision, "card": id, "ask": ask})


func _open_battle_pile(pile: String, seat: String = "") -> void:
	if snapshot.get("phase") != "action" or snapshot.has("choice") or snapshot.has("handoff"):
		return
	battle_piles.open(pile, seat, board_view)


func _card(parent: Container, id: String, title: String, detail: String, art: String, description: String, tint: Color, armor: bool, keywords: Array = []) -> Button:
	var aspect := AspectRatioContainer.new()
	aspect.ratio = 0.75
	aspect.stretch_mode = AspectRatioContainer.STRETCH_FIT
	aspect.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	aspect.size_flags_vertical = Control.SIZE_EXPAND_FILL
	parent.add_child(aspect)

	var tile: Button = HandFace.new() if parent is HandRow else Button.new()
	tile.name = "CardFace"
	tile.disabled = id.is_empty()
	tile.tooltip_text = title + ("\n" + detail if not detail.is_empty() else "")
	tile.set_meta("card_id", id)
	tile.set_meta("ui_feedback", "unit" if armor else "button")
	tile.set_meta("edge", tint)
	tile.set_meta("art", art)
	for state in ["normal", "hover", "pressed", "disabled"]:
		tile.add_theme_stylebox_override(state, StyleBoxEmpty.new())
	tile.add_theme_stylebox_override("focus", _style(Color.TRANSPARENT, CYAN, 5, 2))
	aspect.add_child(tile)
	if not id.is_empty():
		anchors[id] = tile

	var illustration := _portrait(art)
	if not id.is_empty() or illustration != null:
		var surface := _card_surface(illustration, tint, armor)
		surface.concealed = armor and illustration == null
		tile.add_child(surface)
		surface.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		tile.mouse_entered.connect(surface.queue_redraw)
		tile.mouse_exited.connect(surface.queue_redraw)
	if illustration == null and not id.is_empty():
		var hidden := _label("?" if armor else "◇", 26, Color("#dfbbdf") if armor else tint)
		hidden.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		hidden.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		hidden.mouse_filter = Control.MOUSE_FILTER_IGNORE
		tile.add_child(hidden)
		hidden.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		if armor:
			hidden.resized.connect(func() -> void: hidden.add_theme_font_size_override("font_size", clampi(roundi(tile.size.x * 0.31), 19, 58)))

	if not detail.is_empty() and not armor and not parent is HandRow:
		var stat := _label(detail, 12, TEXT)
		stat.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		stat.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		stat.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var plaque := _style(Color("#182534ed"), Color.TRANSPARENT, 2, 0, 2)
		stat.add_theme_stylebox_override("normal", plaque)
		stat.add_theme_color_override("font_color", ui_theme.readable_ink(TEXT, plaque.bg_color))
		tile.add_child(stat)
		stat.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE, Control.PRESET_MODE_KEEP_SIZE)
		stat.offset_left = 3
		stat.offset_right = -3
		stat.offset_top = -23
		stat.offset_bottom = -3
	if not id.is_empty():
		var notes := title + "\n" + detail + ("\n\n" + description if not description.is_empty() else "")
		tile.pressed.connect(func() -> void:
			_activate_face(id, notes, art, tile.get_meta("action_kind", tile.get_meta("drag_type", "")), keywords)
		)
	selection_buttons.append(tile)
	return tile


func _unit_stats(tile: Button, attack: String, life: String) -> void:
	var stats := HBoxContainer.new()
	stats.name = "UnitStats"
	stats.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stats.add_theme_constant_override("separation", 2)
	tile.add_child(stats)
	stats.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE, Control.PRESET_MODE_KEEP_SIZE)
	stats.offset_left = 4
	stats.offset_right = -4
	stats.offset_top = -4 - clampf(size.y * 0.0315, 22.0, 32.0)
	stats.offset_bottom = -4
	for item: Array in [["attack", attack, Color("#14283b"), CYAN, 0.85], ["health", life, Color("#272539"), RED, 1.15]]:
		var plate := _panel(stats, item[2], item[3].darkened(0.55), 0)
		var chrome := _style(item[2], Color("#6085a1"), 2, 0)
		chrome.border_width_top = 1
		plate.add_theme_stylebox_override("panel", chrome)
		plate.mouse_filter = Control.MOUSE_FILTER_IGNORE
		plate.clip_contents = true
		plate.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		plate.size_flags_stretch_ratio = item[4]
		plate.add_child(_battle_value(item[0], item[1], item[3], 12 if board_view.get("team", false) else 14))


func _card_kind_rim(kind: String, fallback: Color) -> Color:
	return {"音轨": Color("#82bfd4"), "影像": Color("#dbad68"), "密文": Color("#a588d1"),
		"插件": Color("#d0a898"), "Track": Color("#82bfd4"), "Image": Color("#dbad68"),
		"Cipher": Color("#a588d1"), "Plugin": Color("#d0a898")}.get(kind, fallback)


func _keyword_badges(keywords: Array) -> Array[Texture2D]:
	var icons: Array[Texture2D] = []
	for item: Dictionary in keywords:
		var id: String = item.get("id", "")
		if id not in ["", "sleep"]:
			var badge := _portrait("keyword-" + id)
			if badge:
				icons.append(badge)
	return icons


func _set_keyword_layers(face: CardSurface, keywords: Array, frenzy: bool, aiming: bool) -> void:
	var layer := face.get_node_or_null("KeywordLayers") as KeywordLayers
	var ids := PackedStringArray(keywords.map(func(keyword: Dictionary) -> String: return keyword.id))
	if ids.is_empty():
		if layer:
			layer.queue_free()
		return
	if layer == null:
		layer = KeywordLayers.new()
		layer.name = "KeywordLayers"
		face.add_child(layer)
		layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	layer.configure(ids, _portrait, frenzy, aiming, false)
	_configure_keyword_speed(layer)


func _configure_keyword_speed(layer: KeywordLayers) -> void:
	var index := _battle_animation_index()
	layer.motion_rate = 1.0 / [1.0, 0.69, 0.38, 1.0][index]
	layer.frame_interval = 1.0 / (30.0 if graphics_quality == 1 else 60.0)
	layer.set_animation_enabled(graphics_quality > 0 and index != 3)


func _card_surface(illustration: Texture2D, tint: Color, armor := false, compact := false) -> CardSurface:
	var glass := CardSurface.new()
	glass.name = "BattleCardSurface"
	glass.artwork = illustration
	glass.edge = ui_theme.line(tint)
	glass.fill = ui_theme.surface(Color("#17283f"))
	glass.depth = ui_theme.color("panel", Color("#102338"))
	glass.smooth = graphics_quality == 0
	glass.compact = compact
	if armor:
		glass.ornament = _portrait(ui_theme.asset("frame", "unit-frame"))
		glass.beveled_frame = ui_theme.asset("frame", "unit-frame") in ["unit-frame", "theme-sci-fi-frame"]
	return glass


func _refresh_motion_card_look() -> void:
	for panel in battle_surfaces:
		var style := panel.get_theme_stylebox("panel") as StyleBoxFlat
		ui_theme.apply_style(style)
		if ui_theme.selected.get("id", "sci-fi") != "sci-fi":
			style.bg_color = ui_theme.color("panel", Color("#102338"))
	fx.card_panel = ui_theme.surface(Color("#17283f"))
	fx.card_depth = ui_theme.color("panel", Color("#102338"))
	fx.unit_frame = _portrait(ui_theme.asset("frame", "unit-frame"))
	fx.unit_frame_beveled = ui_theme.asset("frame", "unit-frame") in ["unit-frame", "theme-sci-fi-frame"]


func _portrait(id: String) -> Texture2D:
	if id.is_empty():
		return null
	if not textures.has(id):
		var path := "res://generated/art/" + id + ".webp"
		var texture: Texture2D = null
		if ResourceLoader.exists(path):
			texture = load(path) as Texture2D
		elif FileAccess.file_exists(path):
			var image := Image.load_from_file(path)
			if image != null and not image.is_empty():
				texture = ImageTexture.create_from_image(image)
		if texture and artwork_framing.has(id):
			texture.set_meta("framing", artwork_framing[id])
		textures[id] = texture
		if textures.size() > 56:
			textures.erase(textures.keys()[0])
	var result: Texture2D = textures[id]
	textures.erase(id)
	textures[id] = result
	return result


func _original_art(art_id: String) -> Texture2D:
	var path := "res://generated/art/original-" + art_id + ".webp"
	if ResourceLoader.exists(path):
		return ResourceLoader.load(path, "Texture2D", ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
	if FileAccess.file_exists(path):
		var source := Image.load_from_file(path)
		if source and not source.is_empty():
			return ImageTexture.create_from_image(source)
	return _portrait(art_id)


func _sync_turn_clock() -> void:
	var clock: Dictionary = snapshot.get("turnClock", {})
	var running: bool = not clock.is_empty() and snapshot.phase == "action" and live_snapshot.is_empty() and not snapshot.get("spectator", false)
	if clock.get("key") != turn_clock_data.get("key"):
		turn_clock_ms = float(clock.get("limitMs", 0))
		turn_clock_last_tick = -1
		turn_clock_restored_revision = -1
	var restored: Dictionary = clock.get("restore", {})
	if not restored.is_empty() and int(restored.revision) != turn_clock_restored_revision:
		turn_clock_ms = float(restored.remainingMs)
		turn_clock_restored_revision = int(restored.revision)
		turn_clock_last_tick = -1
	if clock.has("remainingMs"):
		turn_clock_ms = float(clock.remainingMs)
		turn_clock_remote_deadline = Time.get_ticks_msec() + int(clock.remainingMs)
	turn_clock_data = clock
	turn_clock_panel.visible = running
	turn_clock_panel.custom_minimum_size.y = clampf(size.y * 0.085 - 14.0, 33.0, 63.0) if not snapshot.get("team", false) and size.y >= 740.0 else clampf(size.y * 0.055 - 15.0, 26.0, 36.0)
	turn_clock_sample = Time.get_ticks_msec()
	if running:
		if turn_clock_timer.is_stopped():
			turn_clock_timer.start()
		_refresh_turn_clock()
	else:
		turn_clock_timer.stop()


func _refresh_turn_clock() -> void:
	var now := Time.get_ticks_msec()
	var local: bool = turn_clock_data.get("local", false)
	var our_turn: bool = snapshot.get("ourDecision", false) and snapshot.get("active") == snapshot.get("handSeat")
	var modal := (is_instance_valid(offline_menu) or is_instance_valid(quick_settings) or is_instance_valid(deck_menu)
		or is_instance_valid(deck_editor) or is_instance_valid(match_panels.confirmation) or not get_window().has_focus())
	var can_tick: bool = (our_turn and not modal and not waiting and not playback and not turn_clock_paused and not snapshot.has("choice")
		and not snapshot.has("handoff") and not snapshot.get("waitingForCipher", false))
	var running: bool = can_tick if local else turn_clock_data.get("running", false)
	if running:
		turn_clock_ms = maxf(0.0, turn_clock_ms - float(now - turn_clock_sample)) if local else maxf(0.0, float(turn_clock_remote_deadline - now))
	turn_clock_sample = now
	var seconds := ceili(turn_clock_ms / 1000.0)
	turn_clock_toggle.text = _message_text("恢复倒计时" if turn_clock_paused else "停止倒计时")
	turn_clock_label.text = _message_text("回合剩余" if running else ("AI 不计时" if local and not our_turn else "计时暂停"))
	turn_seconds_label.text = _message_text("%d 秒") % seconds
	if can_tick and seconds != turn_clock_last_tick and seconds in range(1, 11) and turn_clock_last_tick > seconds:
		_play_sound("turn-tick")
	turn_clock_last_tick = seconds
	if local and can_tick and seconds == 0:
		for move: Dictionary in snapshot.actions:
			if move.type == "END_TURN":
				_act(int(move.index))
				break


func _render_options() -> void:
	_clear(options)
	battle_actions_scroll.hide()
	battle_actions_scroll.custom_minimum_size.y = 0
	battle_actions_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_clear(detail_tags)
	var seen := {}
	for keyword: Dictionary in selected_keywords:
		if not seen.has(keyword.name):
			seen[keyword.name] = true
			var button := _compact_button(keyword.name, Color("#cdb1ff"))
			button.tooltip_text = keyword.meaning
			button.pressed.connect(_open_glossary.bind(keyword))
			detail_tags.add_child(button)
	note.text = selected_text
	preview.texture = _portrait(selected_art)
	preview.visible = preview.texture != null
	_refresh_battle_details()
	var aiming: bool = snapshot.ourDecision and (_moves_for(selected_id).any(
		func(move: Dictionary) -> bool: return move.type == "PLAY_CARD") or drag.get("kind") == "PLAY_CARD")
	for tile: Button in selection_buttons:
		var id: String = tile.get_meta("card_id")
		var selected := not id.is_empty() and id == selected_id
		if tile is HandFace:
			tile.set_meta("hand_selected", selected)
			tile._update_fan()
		var targeted := not id.is_empty() and not _selected_target(id).is_empty()
		var verdict: Dictionary = snapshot.get("playVerdicts", {}).get(id, {})
		var bonus: bool = verdict.get("highlight", "") == "bonus"
		var surface := tile.get_node_or_null("BattleCardSurface") as CardSurface
		if surface:
			var layers := surface.get_node_or_null("KeywordLayers") as KeywordLayers
			if layers:
				layers.aiming = aiming
				layers.queue_redraw()
			surface.highlight = Color("#ffda7d") if selected or targeted or bonus else (Color("#83d6ff") if playable.has(id) else Color.TRANSPARENT)
			surface.queue_redraw()
	if snapshot.phase == "ended":
		return
	if snapshot.has("choice"):
		if choice_stashed:
			var restore := _button("继续选择")
			restore.name = "RestoreChoice"
			restore.pressed.connect(_restore_choice)
			options.add_child(restore)
			battle_actions_scroll.show()
		return
	if drag.is_empty() and inspected_log.is_empty():
		for seat: String in snapshot.players:
			if not _selected_target(seat).is_empty():
				fx.stretches[seat] = {"rect": _bounds(seat), "label": ""}
			else:
				fx.stretches.erase(seat)
		fx.queue_redraw()
	for move: Dictionary in snapshot.actions:
		if move.type in ["KEEP_OPENING", "REDRAW_OPENING"] and snapshot.has("opening"):
			continue
		var source: String = move.get("source", "")
		if not source.is_empty() and source != selected_id and selected_id not in move.get("sources", []):
			continue
		var button := _button(str(move.label))
		if int(move.cost) > 0:
			button.text += "  (%d)" % int(move.cost)
		if move.type == "END_TURN":
			button.name = "EndTurnAction"
			button.custom_minimum_size.y = _end_turn_height()
			var team: bool = snapshot.get("team", false)
			var pixels := roundi(clampf(size.x * 0.01, 15.2, 20.0) if team else _solo_battle_rem())
			button.add_theme_font_override("font", _battle_line_font(desktop_bold, pixels, roundi(pixels * 1.18)) if team else desktop_bold)
			button.add_theme_font_size_override("font_size", pixels)
			var extra := int(snapshot.get("extraTurns", 0))
			if extra > 0:
				button.text = _message_text("新的回合")
				button.tooltip_text = "剩余 %d 个额外回合" % extra
			button.add_theme_color_override("font_color", Color("#201607"))
			button.add_theme_color_override("font_hover_color", Color("#201607"))
			var primary := ui_theme.color("gold", Color("#ffda8b"))
			button.add_theme_stylebox_override("normal", _style(primary, Color("#ffe4ac"), 6, 2, 6))
			button.add_theme_stylebox_override("hover", _style(primary.lightened(0.18), GOLD, 6, 2, 6))
		button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		button.custom_minimum_size.x = orders_footer.custom_minimum_size.x
		button.pressed.connect(_act.bind(int(move.index)))
		options.add_child(button)
		battle_actions_scroll.show()
	if options.get_child_count() == 0 and snapshot.phase == "action" and not snapshot.get("spectator", false) and live_snapshot.is_empty():
		var disabled_end := _button("结束回合")
		disabled_end.disabled = true
		disabled_end.custom_minimum_size = Vector2(orders_footer.custom_minimum_size.x, _end_turn_height())
		options.add_child(disabled_end)
		battle_actions_scroll.show()
	if options.get_child_count() > 0:
		battle_actions_scroll.custom_minimum_size.y = _end_turn_height() + 1.0 if options.get_child_count() == 1 else maxf(42.0, hand_tray.custom_minimum_size.y - 36.0)


func _end_turn_height() -> float:
	return roundf(clampf(size.y * 0.042, 35.0, 52.0)) if snapshot.get("team", false) else roundf(clampf(size.y * 0.032 + 23.0, 42.0, 58.0))


func _layout_log_rail() -> void:
	var rail_width := roundf(clampf(size.x * 0.051, 48.0, 88.0))
	log_rail.custom_minimum_size.x = rail_width
	var team: bool = snapshot.get("team", false)
	var left := 1.0 if team else maxf(0.0, size.x - 2400.0) * 0.5
	removed_pile.global_position = Vector2(left, (size.y * 0.025 + 54.0) if team else _battle_header_rect().end.y + 7.0)
	removed_pile.size = Vector2(35.0, 26.0 if team else 28.0)
	var row := _log_face_size() + 4.0
	var history_height := minf(7.0, floorf(size.y * 0.54 / row)) * row + 8.0
	var total_height := minf(24.0 + history_height, maxf(76.0, log_rail.size.y - 35.0))
	var vertical_bias := 35.0 - size.y * 0.036 if team else 22.3 + size.y * 0.038
	log_stack.global_position = Vector2(left, maxf(102.0, (size.y - history_height) * 0.5 + vertical_bias - 24.0))
	log_stack.size = Vector2(minf(250.0, size.x * 0.25) if log_expanded else rail_width, total_height)
	log_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO if log_expanded else ScrollContainer.SCROLL_MODE_SHOW_NEVER


func _set_log_expanded(value: bool) -> void:
	log_expanded = value
	log_toggle.set_pressed_no_signal(value)
	_remember("log", "expanded", value)
	_layout_log_rail()
	if snapshot.has("log"):
		_render_log()


func _log_face_size() -> int:
	return roundi(minf(clampf(size.x * 0.051, 48.0, 88.0) - 12.0, clampf(minf(size.y * 0.066, size.x * 0.06), 26.0, 76.0)))


func _log_turn_color(key: String) -> Color:
	return {"blue": Color("#529bfa"), "red": Color("#e45c70"), "blue-light": Color("#95cdff"),
		"red-light": Color("#ff9ea9"), "blue-deep": Color("#356bc6"), "red-deep": Color("#b9314a")}.get(key, EDGE)


func _log_art(art: String, seat: String) -> String:
	var player: Dictionary = snapshot.get("players", {}).get(seat, {})
	return player.get("avatar", art) if art in ["avatar", "opponent-avatar"] else art


func _render_log() -> void:
	_layout_log_rail()
	hidden_log = snapshot.hidden
	var scrollbar := log_scroll.get_v_scroll_bar()
	var follow := scrollbar.value >= scrollbar.max_value - scrollbar.page - 8
	var top := scrollbar.value
	var retained := pinned_log_id
	var retained_row := {}
	_clear(history)
	log_row_buttons.clear()
	var pixels := _log_face_size()
	for row: Dictionary in snapshot.log:
		var tint := _log_turn_color(row.turnTint)
		var button := _button("")
		button.name = "LogRow_" + str(int(row.id))
		log_row_buttons[int(row.id)] = button
		button.custom_minimum_size.y = pixels
		button.tooltip_text = row.text
		button.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
		button.add_theme_stylebox_override("hover", _style(Color("#1b3650"), Color.TRANSPARENT, 4))
		history.add_child(button)
		var strip := HBoxContainer.new()
		strip.add_theme_constant_override("separation", 3)
		strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
		button.add_child(strip)
		strip.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		strip.alignment = BoxContainer.ALIGNMENT_BEGIN if log_expanded else BoxContainer.ALIGNMENT_CENTER
		strip.add_child(_log_face(_log_art(row.art, row.get("artSeat", "")), tint, pixels))
		if log_expanded and not row.targets.is_empty():
			var target_scroll := ScrollContainer.new()
			target_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			target_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
			target_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
			target_scroll.mouse_filter = Control.MOUSE_FILTER_IGNORE
			strip.add_child(target_scroll)
			var faces := HBoxContainer.new()
			faces.add_theme_constant_override("separation", 2)
			target_scroll.add_child(faces)
			for target: Dictionary in row.targets:
				faces.add_child(_log_face(_log_art(target.art, target.id), tint, pixels))
		button.mouse_entered.connect(_inspect_log.bind(row))
		button.mouse_exited.connect(_clear_log_row.bind(int(row.id)))
		button.focus_entered.connect(_inspect_log.bind(row))
		button.focus_exited.connect(_clear_log_row.bind(int(row.id)))
		button.pressed.connect(_toggle_log_pin.bind(row))
		if int(row.id) == int(retained):
			retained_row = row
	_inspect_log(retained_row)
	_scroll_log.call_deferred(top, follow)


func _scroll_log(top: float, follow: bool) -> void:
	await get_tree().process_frame
	var scrollbar := log_scroll.get_v_scroll_bar()
	scrollbar.value = scrollbar.max_value if follow else top


func _log_face(art: String, tint: Color, pixels: int) -> Control:
	var face := Panel.new()
	face.mouse_filter = Control.MOUSE_FILTER_IGNORE
	face.custom_minimum_size = Vector2(pixels, pixels)
	face.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var border := _style(Color("#192f47"), tint, 4, 2)
	border.border_color = tint
	face.add_theme_stylebox_override("panel", border)
	var texture := _portrait(art)
	if texture:
		var skin := art.begins_with("skin-") or art.begins_with("battle-skin-") or art in ["avatar", "opponent-avatar"]
		var picture: Control
		if skin:
			var portrait := _card_surface(texture, tint, false, true)
			portrait.art_surface = "avatar"
			portrait.art_only = true
			picture = portrait
		else:
			picture = _picture(texture, TextureRect.STRETCH_KEEP_ASPECT_COVERED)
		face.add_child(picture)
		picture.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 2)
	else:
		var marker := _label("◇", 13, tint)
		marker.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		marker.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		face.add_child(marker)
		marker.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	return face


func _clear_log_row(id: int) -> void:
	if int(inspected_log.get("id", -1)) == id:
		var retained: Array = snapshot.log.filter(func(row): return int(row.id) == pinned_log_id)
		_inspect_log(retained.front() if not retained.is_empty() else {})


func _toggle_log_pin(row: Dictionary) -> void:
	pinned_log_id = -1 if pinned_log_id == int(row.id) else int(row.id)
	_inspect_log(row if pinned_log_id >= 0 else {})


func _inspect_log(row: Dictionary) -> void:
	inspected_log = row
	log_detail_scroll.visible = not row.is_empty() and not playback
	_refresh_battle_details()
	if row.is_empty() or playback:
		if fx and drag.is_empty():
			fx.stretches.clear()
			fx.queue_redraw()
		return
	var tint := _log_turn_color(row.turnTint)
	log_detail_text.text = row.text
	_clear(log_targets)
	var pixels := _log_face_size()
	log_targets.add_child(_log_face(_log_art(row.art, row.get("artSeat", "")), tint, pixels))
	for target: Dictionary in row.targets:
		var entry := HBoxContainer.new()
		log_targets.add_child(entry)
		entry.add_child(_log_face(_log_art(target.art, target.id), tint, pixels))
		var amount := str(int(target.amount)) if target.has("amount") else "·"
		entry.add_child(_label(amount, 13, TEXT))
		if not target.labels.is_empty():
			entry.tooltip_text = "、".join(PackedStringArray(target.labels))
	fx.stretches.clear()
	for impact: Dictionary in row.impacts:
		for id in [impact.source, impact.target]:
			if anchors.has(id):
				fx.stretches[id] = {"rect": _bounds(id), "label": ""}
	fx.queue_redraw()


func _open_log_filters() -> void:
	if waiting or playback or snapshot.is_empty():
		return
	if is_instance_valid(log_dialog):
		log_dialog.queue_free()
	log_dialog = AcceptDialog.new()
	log_dialog.title = "日志显示事件"
	log_dialog.ok_button_text = "保存"
	var column := VBoxContainer.new()
	log_dialog.add_child(column)
	var filters := VBoxContainer.new()
	var scroller := _scroll(column, filters)
	scroller.custom_minimum_size = Vector2(525, 420)
	_build_log_filters(filters, log_dialog)
	add_child(log_dialog)
	log_dialog.popup_centered()


func _build_log_filters(column: VBoxContainer, dialog: AcceptDialog = null) -> void:
	var buttons := HBoxContainer.new()
	column.add_child(buttons)
	var all := _button("显示全部事件")
	var none := _button("隐藏全部事件")
	buttons.add_child(all)
	buttons.add_child(none)
	var groups := VBoxContainer.new()
	groups.add_theme_constant_override("separation", 7)
	column.add_child(groups)
	var checks: Dictionary = {}
	var group_boxes: Dictionary = {}
	var online := _using_online_settings()
	var excluded: Array = online_state.get("hiddenLogTypes", hidden_log) if online else hidden_log
	for item: Dictionary in snapshot.logFilters:
		if not group_boxes.has(item.group):
			var heading := _button(item.group)
			heading.alignment = HORIZONTAL_ALIGNMENT_LEFT
			groups.add_child(heading)
			var flow := HFlowContainer.new()
			flow.visible = dialog != null
			groups.add_child(flow)
			group_boxes[item.group] = flow
			var group: String = item.group
			var refresh_group := func() -> void:
				var checked := flow.get_children().filter(func(child: CheckBox) -> bool: return child.button_pressed)
				heading.text = "%s %s · %d/%d" % ["▾" if flow.visible else "▸",
					_message_text(group), checked.size(), flow.get_child_count()]
			flow.set_meta("refresh_count", refresh_group)
			heading.pressed.connect(func() -> void:
				flow.visible = not flow.visible
				refresh_group.call())
		var check := CheckBox.new()
		check.text = item.name
		check.button_pressed = item.kind not in excluded
		var flow: HFlowContainer = group_boxes[item.group]
		flow.add_child(check)
		var refresh_group: Callable = flow.get_meta("refresh_count")
		check.toggled.connect(func(_value: bool) -> void: refresh_group.call())
		checks[item.kind] = check
	for flow: HFlowContainer in group_boxes.values():
		flow.get_meta("refresh_count").call()
	all.pressed.connect(func() -> void:
		for check: CheckBox in checks.values():
			check.button_pressed = true
	)
	none.pressed.connect(func() -> void:
		for check: CheckBox in checks.values():
			check.button_pressed = false
	)
	var save := func() -> void:
		if waiting:
			return
		var next := checks.keys().filter(func(kind: String) -> bool: return not checks[kind].button_pressed)
		if online:
			_send("/online/lobby-status", HTTPClient.METHOD_POST, {"command": "log-settings", "hidden": next})
		else:
			_remember("log", "hidden", next)
			_send("/log-filters", HTTPClient.METHOD_POST, {"hidden": next})
	if dialog:
		dialog.confirmed.connect(save)
	else:
		var commit := _button("保存日志设置")
		commit.pressed.connect(save)
		buttons.add_child(commit)


func _bounds(id: String) -> Rect2:
	if anchors.has(id):
		return anchors[id].get_global_rect()
	return Rect2()


func _input(event: InputEvent) -> void:
	if is_instance_valid(quick_settings):
		if event.is_action_pressed("ui_cancel"):
			_close_quick_settings()
			get_viewport().set_input_as_handled()
		elif event is InputEventKey and event.pressed and event.keycode == KEY_TAB:
			panels.cycle_focus(event.shift_pressed, quick_settings)
			get_viewport().set_input_as_handled()
		return
	if is_instance_valid(battle_piles) and is_instance_valid(battle_piles.layer):
		if event.is_action_pressed("ui_cancel"):
			battle_piles.close()
			get_viewport().set_input_as_handled()
		elif event is InputEventKey and event.pressed and event.keycode == KEY_TAB:
			panels.cycle_focus(event.shift_pressed, battle_piles.layer)
			get_viewport().set_input_as_handled()
		return
	if is_instance_valid(handoff_panel) and not (is_instance_valid(offline_menu) and event.is_action_pressed("ui_cancel")):
		return
	if is_instance_valid(deck_editor):
		if event.is_action_pressed("ui_cancel"):
			deck_editor.request_close()
			get_viewport().set_input_as_handled()
		elif event is InputEventKey and event.pressed and event.keycode == KEY_TAB:
			var scope: Control = deck_editor
			if is_instance_valid(panels.glossary_layer):
				scope = panels.glossary_layer
			elif is_instance_valid(deck_editor.artwork_dialog):
				scope = deck_editor.artwork_dialog
			elif is_instance_valid(deck_editor.confirmation):
				scope = deck_editor.confirmation
			if deck_editor.cycle_focus(event.shift_pressed, scope):
				get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("ui_cancel"):
		if is_instance_valid(deck_menu):
			_close_deck_picker()
			get_viewport().set_input_as_handled()
			return
		if is_instance_valid(offline_menu):
			offline_menu.navigate_back()
			get_viewport().set_input_as_handled()
			return
		if not live_snapshot.is_empty():
			_end_replay()
			get_viewport().set_input_as_handled()
			return
		if is_instance_valid(match_panels.confirmation):
			match_panels.cancel_surrender()
			get_viewport().set_input_as_handled()
			return
		if is_instance_valid(match_panels.outro):
			match_panels.finish_outro()
			get_viewport().set_input_as_handled()
			return
		if is_instance_valid(panels.glossary_layer):
			panels.close_glossary()
			get_viewport().set_input_as_handled()
			return
		if is_instance_valid(panels.choice_layer):
			_stash_choice()
			get_viewport().set_input_as_handled()
			return
		if not drag.is_empty():
			_cancel_drag()
			get_viewport().set_input_as_handled()
			return
		if not selected_id.is_empty() and not waiting and not playback:
			_select(selected_id, "")
			get_viewport().set_input_as_handled()
			return
		if not dice_hover.is_empty() or not dice_pinned.is_empty():
			dice_hover = ""
			dice_pinned = ""
			_refresh_dice_details()
			get_viewport().set_input_as_handled()
			return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and is_instance_valid(match_panels.outro):
		match_panels.finish_outro()
		get_viewport().set_input_as_handled()
		return
	if event is InputEventKey and event.pressed and event.keycode == KEY_TAB:
		var modal: Control = deck_menu
		if not is_instance_valid(modal):
			modal = match_panels.confirmation if is_instance_valid(match_panels.confirmation) else match_panels.outro
		if not is_instance_valid(modal):
			modal = match_panels.settlement
		if panels.cycle_focus(event.shift_pressed, modal):
			get_viewport().set_input_as_handled()
			return
	if (is_instance_valid(deck_menu) or is_instance_valid(offline_menu) or is_instance_valid(match_panels.confirmation) or is_instance_valid(panels.glossary_layer) or playback or waiting or snapshot.is_empty()
			or not snapshot.ourDecision or snapshot.phase != "action" or snapshot.has("choice")):
		return
	if tutorial_guide.visible and tutorial_guide.forward.visible and event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if not tutorial_guide.bubble.get_global_rect().has_point(event.position) and not tutorial_guide.focus.has_point(event.position):
			tutorial_guide.navigate(1)
			get_viewport().set_input_as_handled()
			return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_begin_drag(event.position)
		elif not drag.is_empty():
			_finish_drag(event.position)
		else:
			for seat: String in snapshot.players:
				if not _bounds(seat).has_point(event.position):
					continue
				var target := _selected_target(seat)
				if not target.is_empty():
					get_viewport().set_input_as_handled()
					_act(int(target.index))
					break
	elif event is InputEventMouseMotion and not drag.is_empty():
		_move_drag(event.position)


func _cancel_drag() -> void:
	if is_instance_valid(drag.get("tile")):
		drag.tile.modulate.a = 1.0
	if is_instance_valid(drag.get("ghost")):
		drag.ghost.queue_free()
	drag.clear()
	fx.stretches.clear()
	fx.queue_redraw()


func _begin_drag(point: Vector2) -> void:
	for tile: Button in selection_buttons:
		if tile.has_meta("drag_type") and tile.get_global_rect().has_point(point):
			drag = {"tile": tile, "start": point, "original": tile.get_global_rect(), "ghost": null,
				"id": tile.get_meta("card_id"), "kind": tile.get_meta("drag_type"), "lane": tile.get_meta("lane", "")}
			return


func _moves_for(id: String) -> Array:
	return snapshot.actions.filter(func(move: Dictionary) -> bool:
		return move.get("source", "") == id or id in move.get("sources", [])
	)


func _move_drag(point: Vector2) -> void:
	if drag.ghost == null:
		if point.distance_to(drag.start) < 7:
			return
		_inspect_log({})
		var face: CardSurface = drag.tile.get_node("BattleCardSurface")
		var ghost := _card_surface(face.artwork, face.edge)
		ghost.ornament = face.ornament
		ghost.art_surface = face.art_surface
		ghost.badges = face.badges
		ghost.dormant = face.dormant
		ghost.undeployed = face.undeployed
		ghost.sleep_count = face.sleep_count
		ghost.highlight = face.highlight
		ghost.size = drag.original.size
		ghost.modulate.a = 0.94
		add_child(ghost)
		drag.ghost = ghost
		drag.tile.modulate.a = 0.28
		_draw_drop_guides()
	drag.ghost.position = drag.original.position + point - drag.start


func _draw_drop_guides() -> void:
	fx.stretches.clear()
	var field := arena.get_global_rect()
	var friendly_box := friendly.get_global_rect()
	var hand_box := hand.get_global_rect()
	for move: Dictionary in _moves_for(drag.id):
		var rect := Rect2()
		var label := str(move.label).split(" · ")[0]
		match str(move.type):
			"PLAY_CARD":
				rect = _bounds(move.target) if move.has("target") else Rect2(field.position, Vector2(field.size.x, hand_box.position.y - field.position.y))
			"ATTACK":
				rect = _bounds(move.target) if move.has("target") else enemy.get_global_rect()
			"ENTER":
				rect = Rect2(field.position, Vector2(field.size.x, friendly_box.position.y - field.position.y))
			"ACTIVE_SKILL":
				rect = hand_box
			"SWAP":
				var lane := "middle" if drag.lane != "middle" else str(move.lane)
				rect = _bounds(move.target) if move.has("target") else _bounds(snapshot.handSeat + ":lane:" + lane)
		if rect.has_area():
			fx.stretches[str(move.type) + str(move.get("target", "")) + str(move.get("lane", ""))] = {"rect": rect, "label": label}
	fx.queue_redraw()


func _finish_drag(point: Vector2) -> void:
	if drag.ghost == null and point.distance_to(drag.start) >= 7:
		_move_drag(point)
	if drag.ghost == null:
		drag.clear()
		return
	get_viewport().set_input_as_handled()
	var gesture := drag
	var moves := _moves_for(gesture.id)
	var result := _drop_action(gesture, point, moves)
	drag = {}
	fx.stretches.clear()
	fx.queue_redraw()
	gesture.tile.modulate.a = 1.0
	if not result.is_empty():
		released = {"id": gesture.id, "kind": result.type, "rect": gesture.ghost.get_global_rect(), "pointer": point}
		gesture.ghost.queue_free()
		_act(int(result.index))
		return
	_play_sound("invalid-drop")
	if gesture.kind == "hand" and arena.get_global_rect().has_point(point) and point.y < hand.get_global_rect().position.y:
		var verdict: Dictionary = snapshot.playVerdicts.get(gesture.id, {})
		if verdict.get("needsTarget", false):
			status.text = "请选择合法目标。"
		elif not str(verdict.get("reason", "")).is_empty():
			status.text = verdict.reason
	var tween := create_tween().set_parallel(true)
	tween.tween_property(gesture.ghost, "position", gesture.original.position, 0.18)
	tween.tween_property(gesture.ghost, "modulate:a", 0.0, 0.18)
	tween.chain().tween_callback(gesture.ghost.queue_free)


func _drop_action(gesture: Dictionary, point: Vector2, moves: Array) -> Dictionary:
	var field := arena.get_global_rect()
	var friendly_box := friendly.get_global_rect()
	var hand_box := hand.get_global_rect()
	var attack_moves := moves.filter(func(move: Dictionary) -> bool: return move.type == "ATTACK")
	for move: Dictionary in moves:
		if gesture.kind == "hand" and move.type == "PLAY_CARD":
			if field.has_point(point) and point.y < hand_box.position.y and (not move.has("target") or _bounds(move.target).has_point(point)):
				return move
		elif gesture.kind == "unit":
			if move.type == "ATTACK" and _bounds(move.get("target", "")).has_point(point):
				return move
			if (move.type == "ENTER" or (move.type == "ATTACK" and attack_moves.size() == 1 and not snapshot.team)) and field.has_point(point) and point.y < friendly_box.position.y:
				return move
			if move.type == "ACTIVE_SKILL" and not move.get("source", "").is_empty() and point.y >= friendly_box.end.y and point.x >= field.position.x and point.x < field.end.x:
				return move
			if move.type == "SWAP":
				var lane := "middle" if gesture.lane != "middle" else str(move.lane)
				var rect := _bounds(move.target) if move.has("target") else _bounds(snapshot.handSeat + ":lane:" + lane)
				if rect.has_point(point):
					return move
	return {}


func _play_events(steps: Array) -> void:
	playback = true
	if is_instance_valid(hint_panel):
		hint_panel.hide()
	presentation_sequence += 1
	var sequence := presentation_sequence
	surrender_button.disabled = true
	panels.clear_choice()
	restart.disabled = true
	_clear(options)
	_inspect_log({})
	status.text = "正在结算"
	if snapshot.phase != "setup":
		opening_center.hide()
		field.show()
		hand_tray.show()
	var hold := {}
	var speed := playback_rate
	if remote_battle:
		speed = 1.0 / float({"normal": 1.0, "quick": 0.69, "fast": 0.38}.get(online_state.get("animationSpeed", "normal"), 1.0))
	for step: Dictionary in steps:
		if plaza_close_requested:
			break
		var before := _measure_anchors()
		if board_view.players != step.board.players or board_view.hand != step.board.hand:
			_render_board_view(step.board, false)
			await get_tree().process_frame
			await get_tree().process_frame
			if plaza_close_requested:
				break
		var current := _measure_anchors()
		var motions: Array[Dictionary] = []
		var advancing := {}
		for cue: Dictionary in step.cues:
			if str(cue.kind).begins_with("attack"):
				advancing[str(cue.eventId)] = true
			_prepare_motion(cue, before, current, motions, hold, step)
		for key: String in hold:
			if advancing.has(key):
				continue
			var pose: Dictionary = hold[key]
			var tile: Control = anchors.get(pose.unit)
			if is_instance_valid(tile):
				tile.modulate.a = 0.0
			motions.append({"cue": {"kind": "held-attack"}, "source": pose.rect, "target": pose.rect,
				"texture": pose.texture, "hidden": tile})
		var areas: Array = step.areas.duplicate(true)
		for area: Dictionary in areas:
			var source := str(area.get("source", ""))
			var target := str(area.get("target", ""))
			var first := _find_rect(source, before, current)
			var last := _find_rect(target, current, before)
			var owner: Dictionary = step.board.players.get(area.owner, {})
			var zone: Rect2 = enemy.get_parent().get_global_rect() if owner.get("friendly", true) else friendly.get_parent().get_global_rect()
			if str(area.style).begins_with("full-") or area.style in ["field-fire", "meteor-shower", "armageddon"]:
				zone = enemy.get_parent().get_global_rect().merge(friendly.get_parent().get_global_rect())
			area.bounds = zone
			area.origin = first.get_center() if first.has_area() else zone.get_center()
			area.speed_factor = 1.0 / speed
			area.deferToTarget = area.get("fromUnit", false)
			if last.has_area():
				area.impact = last.get_center()
		var seconds := float(step.duration) / speed / 1000.0
		fx.card_back = _card_back()
		fx.present(motions, areas, seconds)
		_sync_sweep_sound(areas)
		for sound: Dictionary in step.sounds:
			var sound_time := float(sound.position) / speed / 1000.0
			if sound_time > 0.001:
				get_tree().create_timer(sound_time).timeout.connect(func() -> void:
					if playback and sequence == presentation_sequence:
						_apply_sound(sound))
			else:
				_apply_sound(sound)
		var until := Time.get_ticks_msec() + roundi(seconds * 1000)
		while not plaza_close_requested and Time.get_ticks_msec() < until:
			await get_tree().process_frame
		for motion: Dictionary in motions:
			var hidden: Control = motion.get("hidden")
			if is_instance_valid(hidden):
				hidden.modulate.a = 1.0
	fx.clear_effects(not plaza_close_requested and snapshot.has("choice"))
	_sync_sweep_sound([])
	released.clear()
	playback = false


func _measure_anchors() -> Dictionary:
	var measured := {}
	for id in anchors:
		var node: Control = anchors[id]
		measured[id] = {"rect": node.get_global_rect(), "texture": _portrait(node.get_meta("art", ""))}
	return measured


func _find_rect(id: String, preferred: Dictionary, fallback: Dictionary) -> Rect2:
	return preferred.get(id, fallback.get(id, {})).get("rect", Rect2())


func _prepare_motion(cue: Dictionary, before: Dictionary, current: Dictionary,
		motions: Array[Dictionary], hold: Dictionary, step: Dictionary) -> void:
	var owner: String = cue.owner
	var source_id: String = cue.source
	var source := _find_rect(source_id, before, current)
	var texture: Texture2D = _portrait(cue.get("display", {}).get("art", ""))
	if texture == null and cue.kind not in ["draw", "discard", "insert", "destroy", "card"]:
		texture = before.get(source_id, current.get(source_id, {})).get("texture")
	var center := arena.get_global_rect().get_center()
	var showcase := Rect2(center - Vector2(72, 96), Vector2(144, 192))
	var targets: Array = cue.targets
	if cue.has("targetSearch"):
		var candidates: Array[Rect2] = []
		for candidate: String in cue.targetSearch.candidates:
			var bounds := _find_rect(candidate, current, before)
			if bounds.has_area():
				candidates.append(bounds)
		var target := _find_rect(cue.targetSearch.target, current, before)
		motions.append({"cue": cue, "source": source, "target": target, "texture": texture, "search": candidates})
		return
	if cue.kind == "swap" and cue.has("move"):
		for move: Dictionary in cue.move:
			var from := _find_rect(move.id, before, current)
			var to := _find_rect(move.id, current, before)
			motions.append({"cue": cue, "source": from, "target": to,
				"texture": before.get(move.id, {}).get("texture"), "hidden": anchors.get(move.id)})
			if anchors.has(move.id):
				anchors[move.id].modulate.a = 0.0
		return
	var card_motion: bool = cue.kind in ["draw", "discard", "insert", "destroy", "card"]
	if card_motion:
		var fallback := owner + (":deck" if cue.kind == "draw" else ":hand")
		if cue.has("cardOrigin"):
			fallback = str(cue.cardOrigin) if ":" in str(cue.cardOrigin) else owner + ":" + str(cue.cardOrigin)
		elif cue.has("discardFrom"):
			fallback = owner + ":" + str(cue.discardFrom)
		var zone := _find_rect(fallback, before, current)
		source = _card_rect(zone, 45) if not source.has_area() else source
		if not source.has_area():
			source = showcase
		if cue.kind == "card":
			targets = ["showcase"]
		elif cue.kind == "destroy":
			targets = ["showcase"]
		elif cue.kind == "discard":
			targets = [owner + ":discard"]
		elif cue.has("handMotion") and cue.handMotion.direction == "in":
			targets = [owner + ":hand:%d" % int(cue.handMotion.index)]
		elif targets.is_empty():
			targets = [owner + ":hand"]
	var aim: Variant = null
	if not released.is_empty() and released.id == source_id and (
		(released.kind == "PLAY_CARD" and cue.kind == "card") or (released.kind == "ATTACK" and cue.kind == "attack-windup")
	):
		source = released.rect
		aim = released.get("pointer")
		released.clear()
	var attack_key := str(cue.eventId)
	var home := source
	if cue.kind == "surrender":
		var count: int = cue.targets.size()
		var team := "A" if owner in ["p1", "p3"] else "B"
		var player: String = step.board.players.get(owner, {}).get("name", "")
		var caption := "%s 队一致同意投降" % team if count == 2 else "%s 投降" % player
		motions.append({"cue": cue, "source": Rect2(), "target": Rect2(), "texture": _portrait("fx-surrender-flag"), "caption": caption})
		return
	if str(cue.kind).begins_with("attack") and hold.has(attack_key):
		source = hold[attack_key].rect
		home = hold[attack_key].home
	if targets.is_empty():
		targets = [source_id if source.has_area() else owner]
	for id: String in targets:
		var target := _find_rect(id, current, before)
		if cue.kind == "swap":
			source = _find_rect(id, before, current)
			texture = before.get(id, current.get(id, {})).get("texture")
		if not target.has_area() and ":hand:" in id:
			target = _find_rect(owner + ":hand", current, before)
		if id == "showcase":
			target = showcase
		elif card_motion:
			target = _card_rect(target, 55)
		if cue.kind == "dice":
			target = showcase
			cue.label = str(cue.get("value", "?")) + " / " + str(int(cue.get("dieSize", 6)))
		if cue.kind == "defeat":
			if not target.has_area():
				continue
			texture = before.get(id, current.get(id, {})).get("texture")
		var attack_landing := {}
		if cue.kind == "attack-windup" and source.has_area():
			var home_rect := _find_rect(source_id, before, current)
			var offset := Vector2(0, 32.0 if board_view.players.get(owner, {}).get("friendly", true) else -32.0)
			if aim is Vector2:
				var landing := AttackMotion.landing(home_rect, target, aim) if target.has_area() and id != source_id else {}
				offset = Vector2.ZERO if landing.is_empty() else AttackMotion.backstep(source.get_center(), landing)
			target = Rect2(source.position + offset, source.size)
			hold[attack_key] = {"rect": target, "home": home_rect, "unit": source_id, "texture": texture, "aim": aim}
		elif cue.kind == "attack" and source.has_area() and target.has_area():
			var waypoint: Variant = null
			if id in ["p1", "p2", "p3", "p4"]:
				for seat: String in board_view.players:
					for unit: Dictionary in board_view.players[seat].units:
						if unit.get("id") == source_id:
							var lane := _find_rect(id + ":lane:" + str(unit.laneKey), current, before)
							if lane.has_area():
								waypoint = lane.get_center()
			var original_aim: Variant = hold.get(attack_key, {}).get("aim")
			var landing_aim: Vector2 = waypoint if waypoint is Vector2 else (original_aim if original_aim is Vector2 else home.get_center())
			attack_landing = AttackMotion.landing(home, target, landing_aim)
			attack_landing.waypoint = waypoint
			attack_landing.at = float(step.contactAt) / maxf(float(step.duration), 1.0)
			if hold.has(attack_key):
				hold[attack_key].rect = attack_landing.rect
		elif cue.kind in ["attack-return", "attack-cancel"]:
			target = _find_rect(source_id, current, before)
			hold.erase(attack_key)
		var hidden: Control = null
		if cue.kind in ["attack", "attack-windup", "attack-return", "attack-cancel"] and anchors.has(source_id):
			hidden = anchors[source_id]
		elif cue.kind == "draw" and anchors.has(id) and id.begins_with(board_view.handSeat + ":hand:"):
			hidden = anchors[id]
		elif cue.kind == "defeat":
			hidden = anchors.get(id)
		elif cue.kind == "swap":
			hidden = anchors.get(id)
		elif cue.has("replacement") and anchors.has(id) and cue.kind in ["enter", "replace"]:
			hidden = anchors[id]
		if hidden:
			hidden.modulate.a = 0.0
		var motion := {"cue": cue, "source": source, "target": target, "texture": texture, "hidden": hidden,
			"showcase": showcase, "step_ms": float(step.duration)}
		if not attack_landing.is_empty():
			motion.landing = attack_landing
		if cue.kind == "defeat" and cue.get("defeatStyle") == "scythe":
			motion.blade = _portrait("fx-defeat-scythe")
		for style: String in cue.get("visuals", []):
			if style.begins_with("throw-"):
				motion.projectile = _portrait("fx-" + style)
				break
		if cue.has("replacement"):
			motion.before_art = _portrait(cue.replacement.get("before", ""))
			motion.after_art = _portrait(cue.replacement.get("after", ""))
			motion.source = _find_rect(cue.replacement.previousUnitId, before, current)
		elif cue.kind in ["artwork", "skin-takeover"] and anchors.has(id):
			motion.before_art = before.get(source_id if cue.kind == "artwork" else id, {}).get("texture")
			motion.after_art = current.get(id, {}).get("texture")
			motion.hidden = anchors[id]
			motion.hidden.modulate.a = 0.0
		motions.append(motion)


func _card_rect(bounds: Rect2, width: float) -> Rect2:
	if not bounds.has_area():
		return Rect2()
	if bounds.size.y >= 50 and is_equal_approx(bounds.size.x / bounds.size.y, 0.75):
		return bounds
	var ratio := Vector2(width, width / 0.75)
	return Rect2(bounds.get_center() - ratio / 2.0, ratio)


func _apply_sound(sound: Dictionary) -> void:
	if plaza_close_requested:
		return
	_play_sound(sound.tone, float(sound.get("gain", 1.0)), int(sound.get("weight", 0)))


func _sound_stream(tone: String) -> AudioStream:
	if not sound_streams.has(tone):
		var path := "res://generated/audio/" + tone + ".wav"
		var stream: AudioStream = null
		if ResourceLoader.exists(path):
			stream = load(path) as AudioStream
		elif FileAccess.file_exists(path):
			stream = AudioStreamWAV.load_from_file(path)
		sound_streams[tone] = stream
	return sound_streams[tone]


func _sync_sweep_sound(areas: Array) -> void:
	if DisplayServer.get_name() == "headless":
		return
	var next := ""
	var fade := 0.045
	for area: Dictionary in areas:
		if area.phase == "finish":
			fade = 0.15
		if area.phase in ["finish", "paused"] or mute or plaza_close_requested:
			continue
		if area.get("deferToTarget", false) and (area.phase == "start" or not area.has("impact")):
			continue
		next = {"fire-sweep": "fire", "water-sweep": "water", "holy-column": "holy", "dark-column": "dark"}.get(area.style, "")
		if str(area.style).begins_with("laser"):
			next = "laser"
		if not next.is_empty():
			break
	if next == sweep_audio_style:
		return
	if sweep_attack and sweep_attack.is_valid():
		sweep_attack.kill()
	if is_instance_valid(sweep_audio):
		var outgoing := sweep_audio
		var sweep_fade := create_tween().bind_node(outgoing)
		sweep_fade.tween_property(outgoing, "volume_db", -60.0, fade)
		sweep_fade.tween_callback(outgoing.queue_free)
		sweep_audio = null
	sweep_audio_style = next
	if next.is_empty():
		return
	var stream := _sound_stream("sweep-" + next) as AudioStreamWAV
	if not stream:
		return
	stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
	stream.loop_end = roundi(stream.get_length() * stream.mix_rate)
	sweep_audio = AudioStreamPlayer.new()
	sweep_audio.stream = stream
	sweep_audio.volume_db = -60.0
	add_child(sweep_audio)
	sweep_audio.play()
	sweep_attack = create_tween().bind_node(sweep_audio)
	sweep_attack.tween_property(sweep_audio, "volume_db", linear_to_db(maxf(0.001, master_volume * effects_volume)), 0.10)


func _play_sound(tone: String, gain: float = 1.0, weight: int = 0) -> void:
	if mute or DisplayServer.get_name() == "headless":
		return
	var sound := _sound_stream(tone)
	if not sound:
		return
	var voice := AudioStreamPlayer.new()
	voice.stream = sound
	var scale := master_volume * (voice_volume if tone.begins_with("rewind-voice") else effects_volume)
	voice.volume_db = linear_to_db(maxf(0.001, gain * 0.90 * scale))
	voice.pitch_scale = 1.0 - clampf(weight * 0.015, 0.0, 0.12)
	add_child(voice)
	voice.finished.connect(voice.queue_free)
	voice.play()


func _clear(container: Container) -> void:
	for child in container.get_children():
		container.remove_child(child)
		child.queue_free()
