extends PanelContainer

const PlazaPanel = preload("res://plaza_panel.gd")
const RewardTile = preload("res://reward_tile.gd")
const ArcadeRace = preload("res://arcade_race.gd")
const OnlineMenu = preload("res://online_menu.gd")
const LobbyDocks = preload("res://lobby_docks.gd")
const DevStatisticsPanel = preload("res://dev_statistics_panel.gd")
const DevEventPanel = preload("res://dev_event_panel.gd")
const DevChallengePanel = preload("res://dev_challenge_panel.gd")
const DevEffectPanel = preload("res://dev_effect_panel.gd")
const DevAccountConsole = preload("res://dev_account_console.gd")
const DevMatchStatistics = preload("res://dev_match_statistics.gd")
const DevKeywordPreview = preload("res://dev_keyword_preview.gd")
const CardSurface = preload("res://battle_card_surface.gd")
const HERO_INK := Color("#fff9ee")
const HERO_SUBTEXT := Color("#f1e7d8")
const PLAY_MODES := [
	["training", "训练模式", "选择示例套牌作为对手", "◈"],
	["casual", "匹配", "按排队顺序对战", "◇"],
	["ranked", "排位", "按排队顺序对战，结算排位积分", "♜"],
	["arena", "传统", "禁选随从，临时构筑套牌", "⚔"],
	["event", "活动", "限时特殊规则", "✧"],
	["challenge", "挑战", "固定对战、斩杀、生存和清场谜题", "✦"],
	["tutorial", "新手教学", "五关基础教学、三场进阶对战", "✧"],
]

var game: Control
var page_name := "home"
var page_title: Label
var coins: Label
var wallpaper: TextureRect
var body_outline: Control
var page: VBoxContainer
var body: VBoxContainer
var feedback: Label
var data: Dictionary
var focus_level := ""
var campaign_page := 0
var deck_choice: OptionButton
var chosen_packs: Dictionary
var shown_prizes: Array[Dictionary]
var reveal_buttons: Array[Button]
var reveal_all: Button
var skin_queue: Array[Dictionary]
var prize_overlay: Control
var arc_stake := 100
var arcade_mode := "slots"
var arcade_closing := false
var arcade_clock_offset := 0.0
var settings_for_online := false
var plaza: PlazaPanel
var dev_statistics: DevStatisticsPanel
var dev_events: DevEventPanel
var dev_challenges: DevChallengePanel
var dev_effects: DevEffectPanel
var dev_tool: Control
var begin_tutorial := false
var selected_rule := 0
var format_mode := "training"
var online: OnlineMenu
var online_mode := ""
var online_team := false
var remote_formats := false
var docks: LobbyDocks
var utility_history: Array[String] = []
var has_opened_page := false
var format_return := "play"
var release_panel: Control


func setup(controller: Control) -> void:
	game = controller
	add_theme_stylebox_override("panel", game._style(Color("#0c192c"), game.EDGE, 0, 0))
	var surface := Control.new()
	add_child(surface)
	wallpaper = game._picture(null, TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	surface.add_child(wallpaper)
	wallpaper.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	surface.add_child(margin)
	margin.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	for side in ["top", "bottom", "left", "right"]:
		margin.add_theme_constant_override("margin_" + side, 16)
	page = VBoxContainer.new()
	page.add_theme_constant_override("separation", 10)
	margin.add_child(page)
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 9)
	var header_bar: PanelContainer = game._panel(page, Color("#142237ed"), game.EDGE, 7)
	game._dress_window(header_bar)
	header_bar.add_child(header)
	page_title = game._label("", 25, game.TEXT)
	page_title.size_flags_horizontal = SIZE_EXPAND_FILL
	header.add_child(page_title)
	coins = game._label("", 17, game.GOLD)
	header.add_child(coins)
	_button(header, "个人信息", open.bind("profile")).name = "HomeProfile"
	_button(header, "♫", open.bind("music")).name = "HomeMusic"
	_button(header, "⚙", open.bind("settings")).name = "HomeSettings"
	var home := _button(header, "大厅", _header_back)
	home.name = "ReturnHome"
	var back := _button(header, "返回对局", func() -> void: game._close_offline_menu())
	back.name = "ReturnToBattle"
	feedback = game._label("", 14, game.RED)
	feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	page.add_child(feedback)
	body = VBoxContainer.new()
	body.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 10)
	page.add_child(body)
	body_outline = Control.new()
	body_outline.mouse_filter = MOUSE_FILTER_IGNORE
	body.add_child(body_outline, false, Node.INTERNAL_MODE_BACK)
	body_outline.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, -3)
	game._dress_window(body_outline)
	docks = LobbyDocks.new()
	surface.add_child(docks)
	docks.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	docks.setup(game, self)


func _button(parent: Container, title: String, callback: Callable) -> Button:
	var button: Button = game._button(title)
	button.pressed.connect(callback)
	parent.add_child(button)
	return button


func _text(parent: Container, text: String, font_size: int = 15, color: Color = Color("#e0e9f2")) -> Label:
	var label: Label = game._label(text, font_size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _cover(parent: Container, title: String, art: String, height: float, callback: Callable, subtitle := "", glyph := "") -> void:
	var button := _button(parent, "", callback)
	button.name = "Cover_" + art
	button.custom_minimum_size = Vector2(0, height)
	button.size_flags_horizontal = SIZE_EXPAND_FILL
	button.size_flags_vertical = SIZE_EXPAND_FILL
	button.clip_contents = true
	var cover: Texture2D = game._portrait("cover-" + art)
	var picture: TextureRect = game._picture(cover, TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	button.add_child(picture)
	picture.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	var shade: TextureRect = game._gradient(Vector2(0, 1), Vector2(1, 0), [0.0, 0.52, 1.0],
		[Color("#070e1aee"), Color("#0b142997"), Color("#10182a19")])
	button.add_child(shade)
	shade.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 3)
	var caption := HBoxContainer.new()
	caption.mouse_filter = MOUSE_FILTER_IGNORE
	caption.alignment = BoxContainer.ALIGNMENT_CENTER
	caption.add_theme_constant_override("separation", 10)
	button.add_child(caption)
	caption.set_anchors_and_offsets_preset(PRESET_BOTTOM_WIDE)
	caption.offset_left = 14
	caption.offset_right = -13
	caption.offset_top = -68
	caption.offset_bottom = -13
	var cover_badge: PanelContainer
	if not glyph.is_empty():
		var badge: PanelContainer = game._panel(caption, Color("#19293ded"), game.EDGE, 8)
		cover_badge = badge
		badge.size_flags_vertical = SIZE_SHRINK_CENTER
		badge.mouse_filter = MOUSE_FILTER_IGNORE
		_ink(badge, glyph, 19, HERO_INK).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var names := VBoxContainer.new()
	names.alignment = BoxContainer.ALIGNMENT_CENTER
	names.size_flags_horizontal = SIZE_EXPAND_FILL
	names.mouse_filter = MOUSE_FILTER_IGNORE
	caption.add_child(names)
	var heading := _ink(names, title, 24, HERO_INK)
	heading.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if not subtitle.is_empty():
		_ink(names, subtitle, 13, HERO_SUBTEXT).text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_ink(caption, "›", 22, HERO_INK).vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	if page_name == "home":
		_home_button_skin(button)
		button.clip_contents = false
		button.size_flags_vertical = SIZE_SHRINK_BEGIN
		caption.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 13)
		heading.add_theme_font_size_override("font_size", clampi(roundi(size.x * 0.0245), 17, 34))
		heading.add_theme_font_override("font", game.desktop_bold)
		if is_instance_valid(cover_badge):
			var badge_edge := clampf(size.x * 0.0365, 28.0, 55.0)
			cover_badge.custom_minimum_size = Vector2.ONE * badge_edge
			var badge_fill: Color = game.ui_theme.hall_color("raised")
			var badge_plate: StyleBoxFlat = game._style(badge_fill, game.ui_theme.hall_color("rim"), 7, 1, 4)
			badge_plate.bg_color = badge_fill
			badge_plate.border_color = game.ui_theme.hall_color("rim")
			cover_badge.add_theme_stylebox_override("panel", badge_plate)
		picture.hide()
		shade.hide()
		var surface_color: Color = game.ui_theme.hall_color("surface")
		var wash := shade.texture as GradientTexture2D
		wash.fill_from = Vector2(0.0, 0.5)
		wash.fill_to = Vector2(1.0, 0.5)
		wash.gradient.offsets = PackedFloat32Array([0.0, 0.43, 1.0])
		wash.gradient.colors = PackedColorArray([surface_color, Color(surface_color, 0.86), Color("#07102129")])
		var rim: StyleBoxFlat = game._style(Color.TRANSPARENT, game.ui_theme.hall_color("light"), 9, 1)
		rim.draw_center = false
		button.draw.connect(_draw_home_cover.bind(button, picture, wash, rim))
		button.resized.connect(button.queue_redraw)
		button.mouse_entered.connect(button.queue_redraw)
		button.mouse_exited.connect(button.queue_redraw)
	button.mouse_entered.connect(func() -> void: picture.modulate = Color(1.13, 1.13, 1.13))
	button.mouse_exited.connect(func() -> void: picture.modulate = Color.WHITE)


func _draw_home_cover(button: Button, picture: TextureRect, wash: GradientTexture2D, rim: StyleBoxFlat) -> void:
	var box := Rect2(Vector2.ONE, button.size - Vector2.ONE * 2.0)
	if not box.has_area():
		return
	var radius := float(rim.corner_radius_top_left)
	var shape := CardSurface._corners(box, maxf(0.0, radius - 1.0))
	var artwork := picture.texture
	var clip_uv := PackedVector2Array()
	for vertex in shape:
		clip_uv.append((vertex - box.position) / box.size)
	if artwork:
		var source_size := artwork.get_size()
		var crop_size := box.size / maxf(box.size.x / source_size.x, box.size.y / source_size.y)
		var crop_origin := (source_size - crop_size) * Vector2(0.5, 0.42)
		var art_uv := PackedVector2Array()
		for uv in clip_uv:
			art_uv.append((crop_origin + uv * crop_size) / source_size)
		button.draw_polygon(shape, PackedColorArray([picture.modulate]), art_uv, artwork)
	button.draw_polygon(shape, PackedColorArray([Color.WHITE]), clip_uv, wash)
	button.draw_style_box(rim, Rect2(Vector2.ZERO, button.size))
	var focused := button.get_theme_stylebox("focus")
	if button.has_focus() and focused:
		button.draw_style_box(focused, Rect2(Vector2.ZERO, button.size))


func _ink(parent: Control, value: String, pixels: int, color: Color) -> Label:
	var label: Label = game._label(value, pixels, color)
	label.set_meta("fixed_ink", true)
	label.add_theme_color_override("font_color", color)
	label.add_theme_color_override("font_shadow_color", Color("#08101ac0"))
	label.add_theme_constant_override("shadow_offset_y", 2)
	label.mouse_filter = MOUSE_FILTER_IGNORE
	parent.add_child(label)
	return label


func open(screen: String, selected: String = "", returning := false) -> void:
	if game.waiting:
		return
	if screen == "home" and game.online_client:
		screen = "online"
	if screen in ["settings", "music"]:
		if screen == "settings" and not returning:
			settings_for_online = game.online_client or page_name.begins_with("online")
		if not returning and (not has_opened_page or page_name != screen):
			utility_history.append(page_name if has_opened_page else "")
	else:
		utility_history.clear()
	has_opened_page = true
	if screen == "play":
		remote_formats = game.online_client or page_name == "online" or (returning and remote_formats)
		format_return = "play"
	if screen == "online":
		format_return = "play"
		online_mode = ""
		online_team = false
	page_name = screen
	focus_level = selected
	campaign_page = 0
	feedback.text = ""
	var identity: Dictionary = game.online_state if (remote_formats or game.online_client or _is_online_account_page()) and game.online_state.has("account") else game.snapshot
	coins.text = "%d 金币　" % int(identity.get("profile", {}).get("coins", 0))
	match screen:
		"home":
			if game.snapshot.get("profile", {}).has("onboarding"):
				_reset("欢迎来到次元召唤")
				game._send("/profile")
			else:
				_home()
		"play": _play()
		"format": _format()
		"builder":
			_reset("构筑与图鉴")
			game._open_deck_editor()
		"tutorial", "challenge":
			_reset("新手教学" if screen == "tutorial" else "挑战")
			if remote_formats or game.online_client:
				game._send("/online/campaign", HTTPClient.METHOD_POST, {"command": "campaign", "kind": screen})
			else:
				game._send("/campaign/" + screen)
		"settings": _settings()
		"music": _music()
		"replay": _replay_library()
		"plaza": _plaza()
		"online-plaza": _plaza()
		"online", "online-mode": _online_window()
		"online-backpack", "online-lottery", "online-profile", "online-missions", "online-arcade":
			_reset({"online-lottery": "抽卡", "online-backpack": "背包", "online-profile": "个人信息",
				"online-missions": "当前任务", "online-arcade": "小游戏"}[screen])
			game._send("/online/account-page", HTTPClient.METHOD_POST, {"page": screen.trim_prefix("online-")})
		"rules":
			_reset("规则练习")
			game._send("/tutorial/rules")
		"dev", "publish", "card-statistics", "event-tester", "challenge-editor", "effect-editor":
			if not game.development_client:
				open("home")
			elif screen == "dev":
				_development()
			elif screen == "card-statistics":
				_card_statistics()
			elif screen == "event-tester":
				_event_tester()
			elif screen == "challenge-editor":
				_challenge_editor()
			elif screen == "effect-editor":
				_effect_editor()
			else:
				_publication_window()
		"account-console", "match-statistics", "keyword-preview", "evolution", "example-decks", "mission-tester", "rating-tester", "bug-reports", "art-crops", "plaza-editor", "registration", "skin-unlocks", "batch-training":
			if game.development_client:
				_dev_tool()
			else:
				open("home")
		_:
			_reset({"backpack": "背包", "lottery": "抽卡", "profile": "个人信息",
				"missions": "当前任务", "arcade": "小游戏"}.get(screen, "次元召唤"))
			game._send("/profile/arcade" if screen == "arcade" else "/profile")


func _reset(title: String) -> void:
	var campaign_screen := page_name in ["challenge", "tutorial"]
	feedback.visible = not campaign_screen or not feedback.text.is_empty()
	page_title.text = game._message_text("◇ 次元召唤" if page_name == "plaza" or campaign_screen else title)
	wallpaper.texture = game._portrait(game.ui_theme.asset("hall", "battlefield"))
	wallpaper.visible = campaign_screen or page_name in ["home", "play", "format", "lottery", "backpack", "online-lottery", "online-backpack", "plaza", "online-plaza"]
	wallpaper.modulate = Color("#647385") if campaign_screen else Color.WHITE
	body_outline.visible = not wallpaper.visible
	var home: Button = page_title.get_parent().get_node("ReturnHome")
	var from_utility := page_name in ["settings", "music"] and not utility_history.is_empty()
	var previous: String = utility_history.back() if from_utility else ""
	docks.refresh(game.online_state)
	for key in ["HomeProfile", "HomeMusic", "HomeSettings"]:
		var shortcut := page_title.get_parent().get_node(key) as Button
		shortcut.visible = page_name == "home" or (campaign_screen and key != "HomeSettings")
		if page_name == "home":
			_home_button_skin(shortcut)
	var layout_margin := page.get_parent() as MarginContainer
	var is_home := page_name == "home"
	for side in ["left", "right"]:
		layout_margin.add_theme_constant_override("margin_" + side, roundi(clampf(size.x * 0.03, 16.0, 52.0)) if is_home else (roundi(clampf(size.x * 0.025, 10.0, 36.0)) if campaign_screen else 16))
	var vertical_margin := roundi(clampf(size.y * 0.02, 8.0, 24.0)) if campaign_screen else 16
	layout_margin.add_theme_constant_override("margin_top", 12 if is_home else vertical_margin)
	layout_margin.add_theme_constant_override("margin_bottom", vertical_margin)
	page.add_theme_constant_override("separation", roundi(clampf(size.y * 0.015, 6.0, 15.0)) if campaign_screen else 10)
	page_title.add_theme_font_size_override("font_size", 17 if is_home else 25)
	var header_bar := page_title.get_parent().get_parent() as PanelContainer
	header_bar.set_meta("themed_window", not is_home)
	header_bar.set_meta("artwork_backdrop", is_home)
	header_bar.add_theme_stylebox_override("panel", StyleBoxEmpty.new() if is_home else game._style(Color("#142237ed"), game.EDGE, 7, 1, 8))
	home.visible = not is_home and not (page_name == "online" and game.online_client)
	var caption: String = {"play": "返回开始游戏", "online": "返回联机大厅", "dev": "返回开发测试",
		"plaza": "返回广场", "online-plaza": "返回广场"}.get(_back_destination(), "返回大厅")
	if page_name == "online":
		caption = "返回大厅"
	if from_utility:
		caption = {"": "返回对局", "home": "返回大厅", "online": "返回大厅", "settings": "返回设置",
			"plaza": "返回广场", "online-plaza": "返回广场"}.get(previous, "返回")
	home.text = game._message_text(caption)
	page_title.get_parent().get_node("ReturnToBattle").visible = not from_utility and (game.plaza_battle_active or not game.live_snapshot.is_empty())
	game.refresh_text_ink(header_bar)
	game._clear(body)
	plaza = null
	online = null


func _home() -> void:
	_reset("次元召唤")
	var spacing := Control.new()
	body.add_child(spacing)
	var columns := HBoxContainer.new()
	columns.size_flags_vertical = SIZE_SHRINK_BEGIN
	var content := MarginContainer.new()
	body.add_child(content)
	content.add_child(columns)
	var left := VBoxContainer.new()
	left.name = "HomeNavigation"
	left.add_theme_constant_override("separation", 13)
	left.size_flags_horizontal = SIZE_EXPAND_FILL
	columns.add_child(left)
	var identity := HBoxContainer.new()
	identity.add_theme_constant_override("separation", 13)
	left.add_child(identity)
	var mark := _ink(identity, "◇", 48, game.ui_theme.hall_color("light"))
	mark.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	mark.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mark.draw.connect(func() -> void:
		var center := mark.size * 0.5
		var tip := mark.size.x * 0.42
		var diamond := PackedVector2Array([center - Vector2(0, tip), center + Vector2(tip, 0),
			center + Vector2(0, tip), center - Vector2(tip, 0), center - Vector2(0, tip)])
		mark.draw_polyline(diamond, Color(game.ui_theme.hall_color("light"), 0.75), 1.0, true))
	mark.resized.connect(mark.queue_redraw)
	var title_stack := VBoxContainer.new()
	title_stack.size_flags_horizontal = SIZE_EXPAND_FILL
	identity.add_child(title_stack)
	var title_slot := Control.new()
	title_stack.add_child(title_slot)
	var branding := _ink(title_slot, "次元召唤", 47 if game.locale != "en" else 38, game.ui_theme.hall_color("ink"))
	var title_font := FontVariation.new()
	title_font.base_font = game.desktop_bold
	branding.add_theme_font_override("font", title_font)
	branding.name = "HomeTitle"
	if game.locale != "en":
		var serif := SystemFont.new()
		serif.font_names = PackedStringArray(["Georgia", "Times New Roman"])
		var spaced := FontVariation.new()
		spaced.base_font = serif
		spaced.spacing_glyph = 2
		var subtitle := _ink(title_stack, "The Spark of Dimensions", 16, game.ui_theme.hall_color("light"))
		subtitle.name = "EnglishGameTitle"
		subtitle.add_theme_font_override("font", spaced)
	var title_gap := Control.new()
	left.add_child(title_gap)
	var main := HBoxContainer.new()
	main.add_theme_constant_override("separation", 12)
	left.add_child(main)
	_cover(main, "开始游戏", "start-game", 120, open.bind("play"), "训练、匹配、排位、传统、活动和挑战", "◇")
	_cover(main, "广场", "plaza", 120, open.bind("plaza"), "走动、入座、下注和观战", "▦")
	var links := GridContainer.new()
	links.columns = 6
	links.name = "HomeLinks"
	links.add_theme_constant_override("h_separation", 8)
	links.add_theme_constant_override("v_separation", 8)
	left.add_child(links)
	for pair in [["套牌构筑", "builder", "▤"], ["抽奖", "lottery", "✦"], ["背包", "backpack", "▣"],
		["回放", "replay", "▷"], ["游戏设置", "settings", "⚙"]]:
		var title: String = pair[2] + "  " + game._message_text(pair[0])
		var destination: String = pair[1]
		var shortcut := _button(links, title, open.bind(destination))
		_home_button_skin(shortcut)
		shortcut.name = "Home_" + destination
		shortcut.size_flags_horizontal = SIZE_EXPAND_FILL
		shortcut.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var blank := Control.new()
	blank.size_flags_horizontal = SIZE_EXPAND_FILL
	links.add_child(blank)
	_home_missions(columns)
	var missions := columns.get_node("HomeMissions") as Control
	var fit := func() -> void:
		var width := size.x
		var height := size.y
		var page_pad := clampf(width * 0.03, 16.0, 52.0)
		var gutter := clampf(width * 0.035, 14.0, 55.0)
		var compact := width < 1000.0
		var tall := maxf(0.0, height - 900.0)
		var hero_top := height * 0.185 + 24.0 + tall * 0.119 if height >= 700.0 else body.get_global_rect().position.y + 10.0
		spacing.custom_minimum_size.y = maxf(0.0, hero_top - body.get_global_rect().position.y - body.get_theme_constant("separation"))
		var side := maxf(0.0, (width - 2.0 * page_pad - 1200.0 - gutter) * 0.5)
		var margin := page.get_parent() as MarginContainer
		for side_name in ["left", "right"]:
			margin.add_theme_constant_override("margin_" + side_name, roundi(page_pad))
		margin.add_theme_constant_override("margin_bottom", roundi(clampf(height * 0.05, 16.0, 60.0)))
		var inset := side + gutter if not compact else 0.0
		content.add_theme_constant_override("margin_left", roundi(inset))
		content.add_theme_constant_override("margin_right", roundi(inset))
		columns.add_theme_constant_override("separation", roundi(gutter if not compact else 14.0))
		missions.custom_minimum_size.x = clampf(width * 0.24, 230.0, 326.0)
		var mission_height := clampf(535.0 + (height - 800.0) * 0.11, 385.0, 554.0)
		missions.custom_minimum_size.y = mission_height if height >= 700.0 else maxf(215.0, height - hero_top - 81.0)
		var mark_size := clampf(width * 0.042, 25.0, 64.0)
		mark.custom_minimum_size.x = mark_size * 1.32
		mark.add_theme_font_size_override("font_size", roundi(mark_size))
		identity.add_theme_constant_override("separation", roundi(clampf(width * 0.0165, 9.0, 25.0)))
		var gap := roundi(clampf(width * 0.0095, 6.0, 13.0))
		for node: Container in [left, main, links]:
			node.add_theme_constant_override("separation", gap)
		links.add_theme_constant_override("h_separation", gap)
		links.add_theme_constant_override("v_separation", gap)
		links.columns = 3 if compact else 6
		title_gap.custom_minimum_size.y = maxf(0.0, 18.0 + (height - 800.0) * 0.058 - tall * 0.037 - gap) if height >= 700.0 else 0.0
		for tile: Button in main.get_children():
			tile.custom_minimum_size.y = clampf(height * 0.15, 68.0, 148.0)
			tile.queue_redraw()
		for shortcut: Control in links.get_children():
			shortcut.custom_minimum_size.y = clampf(height * 0.052, 30.0, 54.0)
		var title_pixels := roundi(clampf(minf(width * 0.066, height * 0.11), 35.0, 97.0))
		if game.locale == "en":
			title_pixels = roundi(clampf(minf(width * 0.045, height * 0.08), 29.0, 69.0))
		branding.add_theme_font_size_override("font_size", title_pixels)
		title_font.spacing_glyph = roundi(title_pixels * 0.075)
		title_slot.custom_minimum_size.y = title_pixels * 1.05
		branding.size = branding.get_minimum_size()
		branding.position.y = (title_slot.custom_minimum_size.y - branding.get_minimum_size().y) * 0.5
	content.resized.connect(fit)
	fit.call()
	var bottom := Control.new()
	bottom.size_flags_vertical = SIZE_EXPAND_FILL
	bottom.size_flags_stretch_ratio = 2.0
	body.add_child(bottom)
	if game.development_client:
		var footer := HBoxContainer.new()
		body.add_child(footer)
		_text(footer, "后台测试版", 13, game.MUTED).size_flags_horizontal = SIZE_EXPAND_FILL
		_button(footer, "开发测试", open.bind("dev")).name = "OpenDevelopment"


func _home_button_skin(button: Button) -> void:
	if game.ui_theme.selected.get("id") == "paper":
		return
	var surface: Color = game.ui_theme.hall_color("surface")
	for state in ["normal", "hover", "pressed"]:
		var fill := surface if state == "normal" else surface.lerp(game.ui_theme.hall_color("raised"), 0.6)
		var style: StyleBoxFlat = game._style(fill, game.ui_theme.hall_color("rim"), 8, 1, 5)
		style.bg_color = fill
		style.border_color = game.ui_theme.hall_color("rim")
		style.shadow_color = surface.darkened(0.6)
		style.shadow_size = 3
		style.shadow_offset = Vector2(0, 2)
		button.add_theme_stylebox_override(state, style)
	game._sync_button_ink(button)


func _development() -> void:
	_reset("开发测试")
	var content := VBoxContainer.new()
	content.add_theme_constant_override("separation", 13)
	game._scroll(body, content)
	var links := HFlowContainer.new()
	var publication: VBoxContainer = game._settings_section(content, "联机发布")
	publication.add_child(links)
	_button(links, "联机发布", open.bind("publish")).name = "OpenNativePublication"
	_button(links, "打开本机联机大厅", open.bind("online"))
	_button(links, "示例套牌", open.bind("example-decks")).name = "OpenExampleDecks"
	_button(links, "卡绘取景", open.bind("art-crops")).name = "OpenArtCropEditor"
	_button(links, "广场布局编辑", open.bind("plaza-editor")).name = "OpenPlazaEditor"
	_button(links, "卡牌与皮肤登记", open.bind("registration")).name = "OpenRegistration"
	var tools: VBoxContainer = game._settings_section(content, "开发测试")
	links = HFlowContainer.new()
	tools.add_child(links)
	_button(links, "挑战关卡编辑器", open.bind("challenge-editor")).name = "OpenChallengeEditor"
	_button(links, "卡牌统计", open.bind("card-statistics")).name = "OpenCardStatistics"
	_button(links, "账户控制台", open.bind("account-console")).name = "OpenAccountConsole"
	_button(links, "联机对局统计", open.bind("match-statistics")).name = "OpenMatchStatistics"
	_button(links, "随从关键词图层预览", open.bind("keyword-preview")).name = "OpenKeywordPreview"
	_button(links, "AI 构筑迭代", open.bind("evolution")).name = "OpenDeckEvolution"
	_button(links, "1v1／2v2 AI 批量训练", open.bind("batch-training")).name = "OpenBatchTraining"
	_button(links, "事件测试", open.bind("event-tester")).name = "OpenEventTester"
	_button(links, "事件链故障报告", open.bind("bug-reports")).name = "OpenBugReports"
	_button(links, "任务测试", open.bind("mission-tester")).name = "OpenMissionTester"
	_button(links, "排位积分测试", open.bind("rating-tester")).name = "OpenRatingTester"
	_button(links, "皮肤解锁", open.bind("skin-unlocks")).name = "OpenSkinUnlocks"
	_button(links, "重置所有档案", _confirm_archive_reset).name = "ResetLocalArchive"
	_button(links, "特效配置", open.bind("effect-editor")).name = "OpenEffectEditor"
	_button(links, "保留录像数量", _replay_limit)
	var manifest := "res://generated/audio/preview.json"
	if FileAccess.file_exists(manifest):
		var sounds: Variant = JSON.parse_string(FileAccess.get_file_as_string(manifest))
		if sounds is Dictionary:
			var preview: VBoxContainer = game._settings_section(content, "音效试听")
			for group: String in sounds:
				_text(preview, group, 16, game.GOLD)
				var buttons := HFlowContainer.new()
				preview.add_child(buttons)
				for id: String in sounds[group]:
					var listen := _button(buttons, "▶  " + str(sounds[group][id]), game._play_sound.bind(id))
					listen.set_meta("ui_feedback", "")


func _dev_tool() -> void:
	var review = preload("res://dev_review_tools.gd")
	var pages := {"account-console": ["账户控制台", DevAccountConsole],
		"match-statistics": ["联机对局统计", DevMatchStatistics], "keyword-preview": ["随从关键词图层预览", DevKeywordPreview],
		"evolution": ["AI 构筑迭代", preload("res://dev_evolution.gd")],
		"example-decks": ["示例套牌", preload("res://dev_examples_panel.gd")],
		"mission-tester": ["任务测试", review], "rating-tester": ["排位积分测试", review], "bug-reports": ["事件链故障报告", review],
		"art-crops": ["卡绘取景", preload("res://dev_art_crop.gd")], "plaza-editor": ["广场布局编辑", preload("res://dev_plaza_layout.gd")],
		"registration": ["卡牌与皮肤登记", preload("res://dev_registration.gd")], "skin-unlocks": ["皮肤解锁", review],
		"batch-training": ["1v1／2v2 AI 批量训练", preload("res://dev_batch_training.gd")]}
	_reset(pages[page_name][0])
	_button(body, "返回开发测试", open.bind("dev")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	dev_tool = pages[page_name][1].new()
	dev_tool.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(dev_tool)
	dev_tool.setup(game)


func _confirm_archive_reset() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = game._message_text("重置所有档案？")
	dialog.dialog_text = "这会重置本机个人套牌、解锁、金币、昵称、任务、战绩和设备设置。开发草稿和联机账号将保留。"
	dialog.ok_button_text = "确认重置"
	add_child(dialog)
	dialog.confirmed.connect(func() -> void:
		if not game.waiting:
			game._send("/development/reset-archive", HTTPClient.METHOD_POST, {"confirmed": true})
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.popup_centered()


func _card_statistics() -> void:
	_reset("卡牌统计")
	_button(body, "返回开发测试", open.bind("dev")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	dev_statistics = DevStatisticsPanel.new()
	dev_statistics.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(dev_statistics)
	dev_statistics.setup(game)


func _event_tester() -> void:
	_reset("事件测试")
	_button(body, "返回开发测试", open.bind("dev")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	dev_events = DevEventPanel.new()
	dev_events.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(dev_events)
	dev_events.setup(game)


func _challenge_editor() -> void:
	_reset("挑战编辑器")
	dev_challenges = DevChallengePanel.new()
	_button(body, "返回开发测试",
		func() -> void: dev_challenges._confirm_discard(open.bind("dev"))).size_flags_horizontal = SIZE_SHRINK_BEGIN
	var frame: PanelContainer = game._panel(body, Color("#10171d"), game.EDGE, 10)
	frame.size_flags_vertical = SIZE_EXPAND_FILL
	game._dress_window(frame)
	dev_challenges.size_flags_vertical = SIZE_EXPAND_FILL
	frame.add_child(dev_challenges)
	dev_challenges.selected_id = focus_level
	dev_challenges.setup(game)


func _effect_editor() -> void:
	_reset("特效配置")
	_button(body, "返回开发测试", open.bind("dev")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	dev_effects = DevEffectPanel.new()
	dev_effects.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(dev_effects)
	dev_effects.setup(game)


func _online_window() -> void:
	_reset("联机大厅")
	wallpaper.show()
	var content := VBoxContainer.new()
	game._scroll(body, content)
	online = OnlineMenu.new()
	content.add_child(online)
	online.setup(game, self, online_mode, online_team)


func open_online_mode(mode: String, team: bool) -> void:
	online_mode = mode
	online_team = team
	open("online-mode")


func show_remote_battle_waiting() -> void:
	_reset("正在连接对局…")
	plaza = PlazaPanel.new()
	plaza.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(plaza)
	plaza.setup(game, self, true)


func _publication_window() -> void:
	_reset("联机发布")
	var content := VBoxContainer.new()
	game._scroll(body, content)
	_button(content, "返回开发测试", open.bind("dev")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	_button(content, "示例套牌", open.bind("example-decks")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	_button(content, "卡绘取景", open.bind("art-crops")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	_button(content, "广场布局编辑", open.bind("plaza-editor")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	_button(content, "卡牌与皮肤登记", open.bind("registration")).size_flags_horizontal = SIZE_SHRINK_BEGIN
	release_panel = preload("res://dev_release_panel.gd").new()
	content.add_child(release_panel)
	release_panel.setup(game)


func _home_missions(parent: Container) -> void:
	var panel: PanelContainer = game._panel(parent, Color("#0f2033f5"), game.EDGE, 13)
	if game.ui_theme.selected.get("id") != "paper":
		var surface: Color = game.ui_theme.hall_color("surface")
		var material: StyleBoxFlat = game._style(surface, game.ui_theme.hall_color("rim"), 10, 1, 18)
		material.bg_color = surface
		material.border_color = game.ui_theme.hall_color("rim")
		material.shadow_color = surface.darkened(0.55)
		material.shadow_size = 5
		material.shadow_offset = Vector2(0, 3)
		panel.add_theme_stylebox_override("panel", material)
	panel.name = "HomeMissions"
	panel.custom_minimum_size.x = 234
	panel.size_flags_vertical = SIZE_SHRINK_BEGIN
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 9)
	var scroll: ScrollContainer = game._scroll(panel, stack)
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	_mission_contents(stack, game.snapshot.profile)


func _play() -> void:
	_reset("开始游戏")
	var entries := GridContainer.new()
	entries.name = "PlayModes"
	entries.size_flags_vertical = SIZE_EXPAND_FILL
	entries.add_theme_constant_override("h_separation", 12)
	entries.add_theme_constant_override("v_separation", 12)
	var scroller: ScrollContainer = game._scroll(body, entries)
	for entry: Array in PLAY_MODES:
		_cover(entries, entry[1], entry[0], 105, _choose_mode.bind(entry[0]), entry[2], entry[3])
	var fit := func() -> void:
		entries.columns = 3 if scroller.size.x >= 850 else 2
		var cell_width := (scroller.size.x - 25.0) / entries.columns
		var rows := ceili(float(entries.get_child_count()) / entries.columns)
		var visible_height := floorf((scroller.size.y - (rows - 1) * 12.0 - 4.0) / rows)
		for tile: Button in entries.get_children():
			tile.custom_minimum_size.y = maxf(104, minf(cell_width * 9.0 / 16.0, visible_height))
	scroller.resized.connect(fit)
	fit.call()


func _choose_mode(id: String) -> void:
	if id in ["challenge", "tutorial"]:
		open(id)
		return
	format_mode = id
	open("format")


func open_plaza_portal(mode: String) -> void:
	format_return = page_name
	remote_formats = page_name == "online-plaza"
	_choose_mode(mode)


func _is_plaza_format() -> bool:
	return page_name in ["format", "online-mode"] and format_return in ["plaza", "online-plaza"]


func _header_back() -> void:
	navigate_back()


func _back_destination() -> String:
	match page_name:
		"home":
			return page_name
		"online":
			return "online" if game.online_client else "home"
		"play", "online-plaza", "online-backpack", "online-lottery", "online-profile", "online-missions", "online-arcade":
			return "online" if page_name != "play" or remote_formats else "home"
		"format":
			return format_return
		"online-mode":
			return format_return if _is_plaza_format() else "online"
		"tutorial", "challenge":
			return "play"
		"publish", "card-statistics", "event-tester", "challenge-editor", "effect-editor", "account-console", "match-statistics", "keyword-preview", "evolution", "example-decks", "mission-tester", "rating-tester", "bug-reports", "art-crops", "plaza-editor", "registration", "skin-unlocks", "batch-training":
			return "dev"
		_:
			return "home"


func navigate_back() -> void:
	if game.waiting or back_from_utility():
		return
	var destination := _back_destination()
	if destination == page_name:
		return
	if page_name == "online-mode" and is_instance_valid(online) and (online.queue.get("queued", false) or online.party.has("party")):
		return
	if page_name == "challenge-editor" and is_instance_valid(dev_challenges):
		dev_challenges._confirm_discard(open.bind(destination))
		return
	open(destination, "", true)


func back_from_utility() -> bool:
	if page_name not in ["settings", "music"] or utility_history.is_empty():
		return false
	if game.waiting:
		return true
	var previous: String = utility_history.pop_back()
	if previous.is_empty():
		game._close_offline_menu()
	else:
		open(previous, "", true)
	return true


func _format() -> void:
	_reset("对战人数")
	for entry: Array in PLAY_MODES:
		if entry[0] == format_mode:
			page_title.text = game._message_text(entry[1]) + "  ·  " + page_title.text
			break
	var surface: PanelContainer = game._panel(body, Color("#0c192c"), game.EDGE, 4)
	game._dress_window(surface)
	surface.size_flags_vertical = SIZE_EXPAND_FILL
	var stage := Control.new()
	stage.custom_minimum_size.y = 275
	stage.clip_contents = true
	surface.add_child(stage)
	var solo: TextureRect = game._picture(game._portrait("cover-1v1"), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	var team: TextureRect = game._picture(game._portrait("cover-2v2"), TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	for art: TextureRect in [solo, team]:
		stage.add_child(art)
		art.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	team.modulate.a = 0.0
	var formats := VBoxContainer.new()
	formats.name = "MatchFormats"
	formats.add_theme_constant_override("separation", 0)
	stage.add_child(formats)
	formats.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	var preview := [false]
	var tween: Array[Tween] = []
	for option: bool in [true, false]:
		var title := "2v2" if option else "1v1"
		var button := _button(formats, "", _choose_format.bind(option))
		button.name = "Format" + title
		button.tooltip_text = title
		button.size_flags_horizontal = SIZE_EXPAND_FILL
		button.size_flags_vertical = SIZE_EXPAND_FILL
		for style in ["normal", "hover", "pressed"]:
			button.add_theme_stylebox_override(style, StyleBoxEmpty.new())
		var highlight := func() -> void:
			if preview[0] == option:
				return
			preview[0] = option
			if not tween.is_empty():
				tween.pop_back().kill()
			game._play_sound("format-high" if option else "format-low", 0.1)
			var opacity := 1.0 if option else 0.0
			if game.reduce_motion:
				team.modulate.a = opacity
			else:
				var blend := stage.create_tween()
				tween.append(blend)
				blend.tween_property(team, "modulate:a", opacity, 0.19)
		button.mouse_entered.connect(highlight)
		button.focus_entered.connect(highlight)
	if format_mode != "training" and not remote_formats:
		_text(body, "联机模式尚未接入原生客户端。", 16, game.GOLD)
	_button(body, "返回广场" if _is_plaza_format() else "返回开始游戏", navigate_back)


func _choose_format(team: bool) -> void:
	if remote_formats:
		open_online_mode(format_mode, team)
	elif format_mode == "training":
		game.team_training = team
		game._open_deck_picker()
	else:
		feedback.text = game._message_text("联机模式尚未接入原生客户端。")


func receive(payload: Dictionary, success: bool) -> void:
	var closing_arcade := arcade_closing
	arcade_closing = false
	if not success:
		feedback.text = payload.get("error", "联机请求失败，请重试。" if _is_online_account_page() else "本地操作失败，请重试。")
		feedback.show()
		return
	data = payload
	if closing_arcade and page_name == "online-arcade":
		open("online")
		return
	feedback.text = ""
	if data.has("coins"):
		if not _is_online_account_page():
			game.snapshot.profile.coins = data.coins
		coins.text = "%d 金币　" % int(data.coins)
	if data.has("missions") and not _is_online_account_page():
		game.snapshot.profile.missions = data.missions
		game.snapshot.profile.missionReplaced = data.get("missionReplaced", false)
	if data.has("noticePreferences") and not _is_online_account_page():
		game.snapshot.profile.noticePreferences = data.noticePreferences
		game.snapshot.profile.gameNotices = data.gameNotices
		docks.refresh(game.online_state)
	match page_name:
		"home":
			if data.has("onboarding"):
				game.snapshot.profile.onboarding = data.onboarding
				_onboarding()
			else:
				game.snapshot.profile.erase("onboarding")
				if begin_tutorial:
					begin_tutorial = false
					game._start_offline_level("tutorial", "1")
				else:
					_home()
		"tutorial", "challenge": _campaign()
		"backpack", "online-backpack": _backpack()
		"lottery", "online-lottery": _lottery()
		"profile", "online-profile": _profile()
		"missions", "online-missions": _missions()
		"arcade", "online-arcade":
			arcade_clock_offset = float(data.serverTime) - Time.get_unix_time_from_system() * 1000.0 if data.has("serverTime") else 0.0
			_arcade()
		"rules": _rules()


func _onboarding() -> void:
	_reset("欢迎来到次元召唤")
	if data.onboarding == "nickname":
		_text(body, "为你的牌手设置昵称。", 19)
		var nickname := LineEdit.new()
		nickname.placeholder_text = "输入昵称"
		nickname.max_length = 24
		body.add_child(nickname)
		_button(body, "继续", func() -> void: _transaction({"action": "nickname", "name": nickname.text}))
	else:
		_text(body, "从新手教学开始，熟悉战场和出牌规则。", 19)
		_button(body, "开始新手教学", func() -> void:
			begin_tutorial = true
			_transaction({"action": "onboarding"}))
		_button(body, "直接进入大厅", _transaction.bind({"action": "onboarding"}))


func _campaign() -> void:
	var tutorial := page_name == "tutorial"
	var title := "新手教学" if tutorial else "挑战"
	_reset(title)
	deck_choice = null
	if data.pages.is_empty():
		_text(body, "当前没有可用关卡。")
		return
	if not focus_level.is_empty():
		for level: Dictionary in data.levels:
			if level.id == focus_level:
				for index in range(data.pages.size()):
					if data.pages[index].id == level.pageId:
						campaign_page = index
						break
				break
	campaign_page = clampi(campaign_page, 0, data.pages.size() - 1)
	var heading := HFlowContainer.new()
	heading.add_theme_constant_override("h_separation", 16)
	body.add_child(heading)
	var page_heading := _ink(heading, title, clampi(roundi(size.y * 0.03), 20, 34), HERO_INK)
	page_heading.add_theme_font_override("font", game.desktop_bold)
	page_heading.size_flags_vertical = SIZE_SHRINK_CENTER
	if not tutorial:
		var tabs := HFlowContainer.new()
		tabs.name = "ChallengeMapTabs"
		tabs.add_theme_constant_override("h_separation", 5)
		heading.add_child(tabs)
		for index in range(data.pages.size()):
			var tab := _button(tabs, data.pages[index].title, func() -> void:
				campaign_page = index
				focus_level = ""
				_campaign())
			tab.toggle_mode = true
			tab.button_pressed = index == campaign_page
			tab.custom_minimum_size = Vector2(90, 34)
			var active := _campaign_plate(Color("#27374a"), Color("#c29d62"), 7, 1, 7)
			active.border_width_bottom = 3
			tab.add_theme_stylebox_override("pressed", active)
			tab.add_theme_stylebox_override("hover_pressed", active)
			tab.add_theme_color_override("font_pressed_color", HERO_INK)
			tab.add_theme_color_override("font_hover_pressed_color", HERO_INK)

	var columns := BoxContainer.new()
	columns.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(columns)
	var routes := _campaign_panel(columns, 10, 12)
	routes.size_flags_horizontal = SIZE_EXPAND_FILL
	routes.size_flags_vertical = SIZE_EXPAND_FILL
	var tracks := GridContainer.new()
	tracks.add_theme_constant_override("h_separation", 14)
	tracks.add_theme_constant_override("v_separation", 14)
	var route_scroll: ScrollContainer = game._scroll(routes, tracks)
	route_scroll.name = "ChallengeRoutes"
	var levels: Array = data.levels.filter(func(level: Dictionary) -> bool:
		return level.pageId == data.pages[campaign_page].id)

	var dock := _campaign_panel(columns, 12, 12)
	dock.name = "ChallengeDetails"
	dock.size_flags_vertical = SIZE_SHRINK_BEGIN
	var details := VBoxContainer.new()
	details.add_theme_constant_override("separation", 10)
	dock.add_child(details)
	var content := VBoxContainer.new()
	content.add_theme_constant_override("separation", 12)
	var detail_scroll: ScrollContainer = game._scroll(details, content)
	detail_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	var hero := PanelContainer.new()
	hero.name = "ChallengeHero"
	hero.clip_contents = true
	hero.add_theme_stylebox_override("panel", _campaign_plate(Color("#101722"), Color("#8c785a"), 8, 1, 12))
	content.add_child(hero)
	var cover: Texture2D = game._portrait("cover-tutorial" if tutorial else "cover-challenge")
	hero.draw.connect(func() -> void:
		var bounds := Rect2(Vector2.ONE, hero.size - Vector2(2, 2))
		if cover:
			CardSurface.paint_art(hero, bounds, cover, 7.0, 1.0, "", 0.63)
		for y in range(24):
			var progress := y / 23.0
			hero.draw_rect(Rect2(1, hero.size.y * y / 24.0, hero.size.x - 2, ceilf(hero.size.y / 24.0)),
				Color("#101722") * Color(1, 1, 1, 0.87 * pow(progress, 2.0))))
	hero.resized.connect(hero.queue_redraw)
	var hero_row := HBoxContainer.new()
	hero_row.add_theme_constant_override("separation", 10)
	hero.add_child(hero_row)
	var portrait: Control = game._card_surface(null, game.EDGE, false, true)
	portrait.size_flags_vertical = SIZE_SHRINK_END
	hero_row.add_child(portrait)
	var hero_text := VBoxContainer.new()
	hero_text.size_flags_horizontal = SIZE_EXPAND_FILL
	hero_text.size_flags_vertical = SIZE_SHRINK_END
	hero_row.add_child(hero_text)
	var meta := _ink(hero_text, "", 13, HERO_SUBTEXT)
	meta.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var name_label := _ink(hero_text, "", 22, HERO_INK)
	name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	name_label.add_theme_font_override("font", game.desktop_bold)
	var description := _text(content, "", 16)
	var reward_panel := _campaign_panel(content, 7, 9)
	var reward_box := VBoxContainer.new()
	reward_panel.add_child(reward_box)
	_text(reward_box, "首通奖励", 15)
	var rewards := _text(reward_box, "", 15)
	var condition := _text(content, "", 15)
	details.add_child(HSeparator.new())
	var actions := HBoxContainer.new()
	actions.alignment = BoxContainer.ALIGNMENT_END
	actions.add_theme_constant_override("separation", 7)
	details.add_child(actions)
	if data.has("decks"):
		deck_choice = OptionButton.new()
		deck_choice.size_flags_horizontal = SIZE_EXPAND_FILL
		deck_choice.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		deck_choice.fit_to_longest_item = false
		deck_choice.clip_text = true
		deck_choice.tooltip_text = game._message_text("出战套牌")
		for deck: Dictionary in data.decks:
			deck_choice.add_item(deck.name)
			if (remote_formats or game.online_client) and deck.id == game.online_preferred_deck:
				deck_choice.select(deck_choice.item_count - 1)
		actions.add_child(deck_choice)
	var start := _button(actions, "开始" if tutorial else "开始挑战", func() -> void:
		var index := levels.find_custom(func(level: Dictionary) -> bool: return level.id == focus_level)
		if index < 0:
			return
		var level: Dictionary = levels[index]
		var deck: String = data.decks[deck_choice.selected].id if level.kind == "duel" and is_instance_valid(deck_choice) and deck_choice.selected >= 0 else ""
		if remote_formats or game.online_client:
			game._send("/online", HTTPClient.METHOD_POST, {"command": "start-" + page_name, "id": level.id,
				"stage": level.id, "deckId": deck})
		else:
			game._start_offline_level(page_name, level.id, deck))
	start.name = "ChallengeStart"
	start.custom_minimum_size = Vector2(90, 38)
	start.disabled = true

	var groups := {"duel": "自选套牌对战", "survive": "生存谜题", "lethal": "斩杀谜题", "clear": "清场谜题", "fixed": "新手教学"}
	var size_dock := func() -> void:
		var compact: bool = size.x <= 760
		columns.vertical = compact
		columns.add_theme_constant_override("separation", roundi(clampf(size.x * 0.015, 8, 20)))
		dock.custom_minimum_size.x = 0 if compact else clampf(size.x * 0.29, 288, 464)
		hero.custom_minimum_size.y = clampf(size.y * (0.135 if compact else 0.20), 88, 185)
		var portrait_size := clampf(size.x * 0.06, 46, 74)
		portrait.custom_minimum_size = Vector2(portrait_size, portrait_size)
		detail_scroll.custom_minimum_size.y = minf(content.get_combined_minimum_size().y + 3,
			maxf(90, columns.size.y * 0.39) if compact else maxf(90, columns.size.y - 86))
	columns.resized.connect(size_dock)
	content.minimum_size_changed.connect(size_dock)
	size_dock.call()

	var select := func(level: Dictionary) -> void:
		focus_level = level.id
		portrait.artwork = game._portrait("skin-" + str(level.opponentSkin))
		portrait.queue_redraw()
		name_label.text = game._message_text(level.title)
		meta.text = "%d · %s" % [int(level.number), game._message_text(title if tutorial else groups[level.kind])]
		var difficulty: String = {"easy": "简单", "medium": "中等", "hard": "困难"}.get(level.get("difficulty"), "")
		if not difficulty.is_empty():
			meta.text += " · " + game._message_text(difficulty)
		if level.cleared:
			meta.text += " · " + game._message_text("已通关")
		var objective := ""
		match level.kind:
			"survive":
				objective = game._message_text("你以 {health} 点生命开局。敌方下个回合的回合开始事后处理结束后，你将受到 {damage} 点伤害。")
				objective = objective.replace("{health}", str(int(level.get("startingHealth", 1)))).replace("{damage}", str(int(level.get("damage", 0))))
			"lethal":
				objective = game._message_text("在敌方下个回合可以主动操作前，消灭敌方牌手。")
			"clear":
				objective = game._message_text("敌方下个回合可以主动操作前，双方所有随从都须处于休眠或退场状态。")
		description.text = game._message_text(level.description)
		if not objective.is_empty():
			description.text += ("\n" if not description.text.is_empty() else "") + objective
		var prizes: Array = level.prizes.map(func(prize: Dictionary) -> String: return game._message_text(prize.name))
		rewards.text = "、".join(prizes)
		reward_panel.visible = not prizes.is_empty()
		condition.text = ""
		if level.locked:
			condition.text = "通过前置关卡「%s」后解锁。" % game._message_text(level.get("prerequisiteTitle", "前一关"))
		elif level.blocked:
			condition.text = game._message_text("本关固定套牌含暂时禁止使用的牌。")
		condition.visible = not condition.text.is_empty()
		start.disabled = level.locked or level.blocked or (level.kind == "duel" and (not is_instance_valid(deck_choice) or deck_choice.item_count == 0))
		if is_instance_valid(deck_choice):
			deck_choice.visible = level.kind == "duel" and not level.locked
		detail_scroll.scroll_vertical = 0
		size_dock.call()

	var chosen := levels.find_custom(func(level: Dictionary) -> bool: return level.id == focus_level)
	if chosen < 0:
		chosen = levels.rfind_custom(func(level: Dictionary) -> bool: return not level.locked and not level.blocked)
	var selected: Dictionary = levels[maxi(0, chosen)] if not levels.is_empty() else {}
	var selection := ButtonGroup.new()
	var active_groups := groups.keys().filter(func(kind: String) -> bool:
		return levels.any(func(level: Dictionary) -> bool: return level.kind == kind))
	var tile_grids: Dictionary = {}
	var selected_tile: Button
	for kind: String in active_groups:
		var track := VBoxContainer.new()
		track.size_flags_horizontal = SIZE_EXPAND_FILL
		track.size_flags_vertical = SIZE_SHRINK_BEGIN
		tracks.add_child(track)
		var ink: Color = game.ui_theme.color("home", game.CYAN)
		if kind == "lethal":
			ink = game.ui_theme.color("gold", game.GOLD)
		elif kind == "clear":
			ink = Color("#ad86dc")
		if not tutorial:
			var track_title := _text(track, groups[kind], clampi(roundi(size.x * 0.0124), 17, 23))
			track_title.add_theme_font_override("font", game.desktop_bold)
			track.add_child(HSeparator.new())
		var tiles := GridContainer.new()
		tile_grids[kind] = tiles
		track.add_child(tiles)
		for level: Dictionary in levels:
			if level.kind != kind:
				continue
			var tile := _challenge_tile(level, selection, ink)
			tile.pressed.connect(select.bind(level))
			tiles.add_child(tile)
			if selected.get("id") == level.id:
				tile.set_pressed_no_signal(true)
				selected_tile = tile
	var fit_routes := func() -> void:
		var width: float = route_scroll.size.x
		var gap := roundi(clampf(size.x * 0.01, 7, 14))
		var padding := roundi(clampf(size.x * 0.01, 7, 13))
		tracks.columns = active_groups.size() if active_groups.size() > 1 and width > 560 else 1
		var group_width := width / tracks.columns
		var avatar_size := clampf(width * 0.06, 44, 76)
		var title_size := clampi(roundi(size.x * 0.0114), 16, 22)
		var status_size := clampi(roundi(size.x * 0.0091), 14, 17)
		var prize_size := clampi(roundi(size.x * 0.0084), 13, 16)
		for kind: String in tile_grids:
			var grid: GridContainer = tile_grids[kind]
			grid.add_theme_constant_override("h_separation", gap)
			grid.add_theme_constant_override("v_separation", gap)
			grid.columns = 1 if group_width <= 290 else 2
			if kind in ["duel", "fixed"]:
				grid.columns = 5 if group_width >= 1080 else 4 if group_width >= 710 else 3 if group_width >= 480 else grid.columns
			elif group_width >= 1080:
				grid.columns = 3
			for tile: Button in grid.get_children():
				var layout: Callable = tile.get_meta("fit_layout")
				layout.call(avatar_size, padding, title_size, status_size, prize_size, width <= 760)
	route_scroll.resized.connect(fit_routes)
	fit_routes.call()
	if not selected.is_empty():
		select.call(selected)
		route_scroll.ensure_control_visible.call_deferred(selected_tile)
	else:
		_text(tracks, "当前没有可用关卡。")


func _campaign_plate(fill: Color, edge: Color, radius: int, border: int, padding: int) -> StyleBoxFlat:
	var style: StyleBoxFlat = game._style(fill, edge, radius, border, padding)
	style.bg_color = fill
	style.border_color = edge
	style.set_meta("native_original", [fill, edge])
	return style


func _campaign_panel(parent: Container, radius: int, padding: int) -> PanelContainer:
	var panel := PanelContainer.new()
	var fill: Color = game.ui_theme.color("raised", Color("#182b3c"))
	var edge: Color = game.ui_theme.color("edge", game.EDGE)
	var material := _campaign_plate(fill, edge, radius, 1, padding)
	material.shadow_color = Color("#10182259")
	material.shadow_size = 4
	material.shadow_offset = Vector2(0, 3)
	panel.add_theme_stylebox_override("panel", material)
	parent.add_child(panel)
	return panel


func _challenge_tile(level: Dictionary, selection: ButtonGroup, accent: Color) -> Button:
	var tile: Button = game._button("")
	tile.name = "ChallengeStage_" + str(int(level.number))
	tile.button_group = selection
	tile.toggle_mode = true
	tile.size_flags_horizontal = SIZE_EXPAND_FILL
	tile.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	tile.clip_contents = true
	tile.tooltip_text = game._message_text(level.title)
	var fill: Color = game.ui_theme.color("panel", Color("#102338"))
	var edge: Color = game.ui_theme.color("edge", game.EDGE)
	var normal := _campaign_plate(fill, edge, 7, 1, 0)
	normal.shadow_color = Color("#080d1733")
	normal.shadow_size = 2
	normal.shadow_offset = Vector2(0, 2)
	var hover := normal.duplicate() as StyleBoxFlat
	hover.border_color = accent
	var pressed := hover.duplicate() as StyleBoxFlat
	pressed.set_border_width_all(2)
	for state in ["normal", "hover", "pressed", "hover_pressed"]:
		tile.add_theme_stylebox_override(state, {"normal": normal, "hover": hover, "pressed": pressed, "hover_pressed": pressed}[state])
	tile.add_theme_stylebox_override("focus", _campaign_plate(Color.TRANSPARENT, accent, 7, 2, 0))
	var labels := VBoxContainer.new()
	labels.mouse_filter = MOUSE_FILTER_IGNORE
	labels.add_theme_constant_override("separation", 3)
	tile.add_child(labels)
	var top := HBoxContainer.new()
	top.mouse_filter = MOUSE_FILTER_IGNORE
	labels.add_child(top)
	var rank := _text(top, str(int(level.number)), 18, accent)
	rank.autowrap_mode = TextServer.AUTOWRAP_OFF
	rank.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	rank.size_flags_horizontal = SIZE_EXPAND_FILL
	rank.add_theme_font_override("font", game.desktop_bold)
	var avatar: Control = game._card_surface(game._portrait("skin-" + str(level.opponentSkin)), edge, false, true)
	if level.locked:
		avatar.modulate = Color("#bcbcc2")
	top.add_child(avatar)
	var name_label := _text(labels, level.title, 17)
	name_label.name = "StageTitle"
	name_label.add_theme_font_override("font", game.desktop_bold)
	name_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var status := _text(labels, "已通关" if level.cleared else ("未解锁" if level.locked else " "), 14, game.MUTED)
	status.autowrap_mode = TextServer.AUTOWRAP_OFF
	status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var has_pack: bool = level.prizes.any(func(prize: Dictionary) -> bool: return prize.type == "pack")
	var badge := _text(labels, "▣ " + game._message_text("完整卡包") if has_pack else " ", 13, Color("#473013"))
	badge.name = "PackBadge"
	badge.autowrap_mode = TextServer.AUTOWRAP_OFF
	badge.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if has_pack:
		badge.size_flags_horizontal = SIZE_SHRINK_BEGIN
		badge.set_meta("fixed_ink", true)
		badge.add_theme_color_override("font_color", Color("#473013"))
		badge.add_theme_stylebox_override("normal", _campaign_plate(Color("#f2d89e"), Color.TRANSPARENT, 4, 0, 3))
	tile.set_meta("fit_layout", func(avatar_size: float, padding: int, title_size: int, status_size: int, prize_size: int, wrap_title: bool) -> void:
		labels.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, padding)
		avatar.custom_minimum_size = Vector2(avatar_size, avatar_size)
		rank.add_theme_font_size_override("font_size", title_size)
		name_label.add_theme_font_size_override("font_size", title_size)
		name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if wrap_title else TextServer.AUTOWRAP_OFF
		name_label.max_lines_visible = 2 if wrap_title else 1
		name_label.custom_minimum_size.y = ceilf(name_label.get_theme_font("font").get_height(title_size)) * name_label.max_lines_visible
		status.add_theme_font_size_override("font_size", status_size)
		badge.add_theme_font_size_override("font_size", prize_size)
		var badge_height := ceilf(badge.get_theme_font("font").get_height(prize_size)) + 6
		badge.custom_minimum_size.y = badge_height
		if has_pack:
			badge.custom_minimum_size.x = ceilf(badge.get_theme_font("font").get_string_size(
				badge.text, HORIZONTAL_ALIGNMENT_LEFT, -1, prize_size).x) + 10
		tile.custom_minimum_size.y = (avatar_size + name_label.custom_minimum_size.y +
			ceilf(status.get_theme_font("font").get_height(status_size)) + badge_height + 2 * padding + 13))
	return tile


func _backpack() -> void:
	_reset("背包")
	var sections := VBoxContainer.new()
	sections.add_theme_constant_override("separation", 13)
	game._scroll(body, sections)
	var ticket: PanelContainer = game._panel(sections, Color("#12273e"), game.EDGE, 14)
	game._dress_window(ticket)
	var ticket_row := HBoxContainer.new()
	ticket_row.add_theme_constant_override("separation", 14)
	ticket.add_child(ticket_row)
	var icon := _text(ticket_row, "✦", 34, game.GOLD)
	icon.custom_minimum_size.x = 48
	icon.autowrap_mode = TextServer.AUTOWRAP_OFF
	icon.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	icon.size_flags_vertical = SIZE_SHRINK_CENTER
	var description := VBoxContainer.new()
	description.size_flags_horizontal = SIZE_EXPAND_FILL
	ticket_row.add_child(description)
	_text(description, "新卡券 · %d 张" % int(data.tickets), 21, game.GOLD)
	_text(description, "可指定一个卡包，抽取一张未拥有的卡牌。")
	var progress := float(data.ticketProgress)
	var interval := float(data.ticketInterval)
	_meter(description, progress, interval)
	var seconds := ceili((interval - progress) / 1000)
	_text(description, "再游玩 %d 分 %d 秒获得下一张。" % [floori(seconds / 60.0), seconds % 60], 13)
	var counts := _collection_totals(data.lotteryPacks)
	var owned: int = counts[0] + counts[2]
	var total: int = counts[1] + counts[3]
	_text(description, "卡牌收集率 · %d/%d（%.1f%%）" % [owned, total, 100.0 * owned / maxi(total, 1)], 13)
	_button(ticket_row, "前往抽卡", open.bind("online-lottery" if _is_online_account_page() else "lottery")).size_flags_vertical = SIZE_SHRINK_CENTER
	for kind in ["trail", "frame"]:
		var panel: PanelContainer = game._panel(sections, Color("#12273e"), game.EDGE, 14)
		game._dress_window(panel)
		var column := VBoxContainer.new()
		panel.add_child(column)
		var heading := HBoxContainer.new()
		column.add_child(heading)
		_text(heading, "广场尾迹" if kind == "trail" else "头像边框", 20, game.GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
		if data.cosmetics.get("equipped", {}).has(kind):
			_button(heading, "卸下", _transaction.bind({"action": "cosmetic", "type": kind, "id": ""}))
		var grid := HFlowContainer.new()
		grid.add_theme_constant_override("h_separation", 8)
		grid.add_theme_constant_override("v_separation", 8)
		column.add_child(grid)
		for item: Dictionary in data.cosmeticItems[kind]:
			var tile: PanelContainer = game._panel(grid, Color("#192d46"), game.EDGE)
			tile.custom_minimum_size.x = 128
			var entry := VBoxContainer.new()
			tile.add_child(entry)
			_text(entry, item.name + (" · 套装" if item.set else ""), 15)
			if item.unlocked:
				_button(entry, "已装备" if item.equipped else "装备",
					_transaction.bind({"action": "cosmetic", "type": kind, "id": item.id})).disabled = item.equipped
			else:
				_text(entry, "未解锁", 13, game.MUTED)


func _collection_totals(packs: Array) -> Array[int]:
	var total: Array[int] = [0, 0, 0, 0]
	for id: String in packs:
		var count: Dictionary = data.lotteryCollection[id]
		total[0] += int(count.unit[0])
		total[1] += int(count.unit[1])
		total[2] += int(count.game[0])
		total[3] += int(count.game[1])
	return total

func _transaction(payload: Dictionary) -> void:
	if not game.waiting:
		if _is_online_account_page():
			game._send("/online/account-page", HTTPClient.METHOD_POST, payload.merged({"page": page_name.trim_prefix("online-")}, true))
		else:
			game._send("/profile", HTTPClient.METHOD_POST, payload)


func _is_online_account_page() -> bool:
	return page_name in ["online-backpack", "online-lottery", "online-profile", "online-missions", "online-arcade"]


func _profile() -> void:
	var content := _auxiliary("个人信息", 690)
	var identity := HBoxContainer.new()
	identity.add_theme_constant_override("separation", 13)
	content.add_child(identity)
	var portrait: TextureRect = game._picture(game._portrait("skin-" + str(data.profile.get("avatarSkin", "Steven"))),
		TextureRect.STRETCH_KEEP_ASPECT_COVERED)
	portrait.custom_minimum_size = Vector2(70, 70)
	identity.add_child(portrait)
	var fields := VBoxContainer.new()
	fields.size_flags_horizontal = SIZE_EXPAND_FILL
	identity.add_child(fields)
	var rename := HBoxContainer.new()
	fields.add_child(rename)
	_text(rename, "昵称")
	var nickname := LineEdit.new()
	nickname.text = data.profile.nickname
	nickname.max_length = 24
	nickname.size_flags_horizontal = SIZE_EXPAND_FILL
	rename.add_child(nickname)
	var save := _button(rename, "保存昵称", func() -> void: _transaction({"action": "nickname", "name": nickname.text}))
	save.disabled = true
	nickname.text_changed.connect(func(value: String) -> void: save.disabled = value.strip_edges() in ["", data.profile.nickname])
	var look := HBoxContainer.new()
	fields.add_child(look)
	_text(look, "广场头像")
	var skins := OptionButton.new()
	skins.size_flags_horizontal = SIZE_EXPAND_FILL
	look.add_child(skins)
	for skin: Dictionary in data.skins:
		if skin.owned or skin.id == data.profile.get("avatarSkin", "Steven"):
			skins.add_item(skin.name)
			skins.set_item_metadata(skins.item_count - 1, skin.id)
			if skin.id == data.profile.get("avatarSkin", "Steven"):
				skins.select(skins.item_count - 1)
	skins.item_selected.connect(func(index: int) -> void:
		_transaction({"action": "equip-skin", "id": skins.get_item_metadata(index)}))
	_text(look, "个人称号")
	var titles := OptionButton.new()
	titles.add_item("无称号")
	titles.set_item_metadata(0, "")
	for id: String in data.titles:
		titles.add_item(data.titleNames[id])
		titles.set_item_metadata(titles.item_count - 1, id)
		if id == data.equippedTitle:
			titles.select(titles.item_count - 1)
	titles.item_selected.connect(func(_value: int) -> void:
		_transaction({"action": "title", "id": titles.get_selected_metadata()}))
	look.add_child(titles)
	_text(content, "胜  %d　　负  %d　　平  %d　　累计对战  %d 分钟" % [
		int(data.rank.wins), int(data.rank.losses), int(data.rank.draws), floori(float(data.profile.totalBattleMs) / 60000.0)], 15, game.GOLD)
	_text(content, "最近战绩", 20, game.GOLD)
	if data.profile.recent.is_empty():
		_text(content, "暂无近期对局记录", 14, game.MUTED)
	for match_info: Dictionary in data.profile.recent:
		var result: String = {"win": "胜利", "loss": "失败", "draw": "平局"}.get(match_info.outcome, "")
		var mode: String = {"ai": "训练模式", "local-ai": "训练模式", "local-duel": "本地对战", "plaza": "广场", "arena": "传统", "activity": "活动"}.get(match_info.mode, match_info.mode)
		var day := Time.get_date_string_from_unix_time(int(match_info.time) / 1000)
		_text(content, "%s　·　%s %s　·　%s" % [result, mode, match_info.get("format", ""), day])
	_text(content, "成就", 20, game.GOLD)
	for achievement: Dictionary in data.achievements:
		var row := HBoxContainer.new()
		content.add_child(row)
		var label := _text(row, achievement.name, 14)
		label.size_flags_horizontal = SIZE_EXPAND_FILL
		var progression := VBoxContainer.new()
		progression.custom_minimum_size.x = 92
		row.add_child(progression)
		_meter(progression, achievement.progress, achievement.target)
		_text(progression, "%d / %d" % [int(achievement.progress), int(achievement.target)], 12, game.MUTED)
		if achievement.progress >= achievement.target and not achievement.claimed:
			_button(row, "领取奖励", _transaction.bind({"action": "claim", "id": achievement.id}))
		else:
			_text(row, "已领取" if achievement.claimed else "未达成", 13, game.MUTED)


func _missions() -> void:
	_mission_contents(_auxiliary("当前任务", 470), data, false)


func _mission_contents(parent: Container, state: Dictionary, show_heading := true) -> void:
	if show_heading:
		_text(parent, "当前任务", 21, game.GOLD)
	_text(parent, "北京时间 00:00 刷新\n每周一更新每周任务", 12, game.MUTED)
	for mission: Dictionary in state.get("missions", []):
		if page_name == "home":
			parent.add_child(HSeparator.new())
		var row := HBoxContainer.new()
		parent.add_child(row)
		var task := VBoxContainer.new()
		task.size_flags_horizontal = SIZE_EXPAND_FILL
		task.add_theme_constant_override("separation", 1)
		row.add_child(task)
		var period := "每日任务" if mission.kind == "daily" else "每周任务 %d" % int(mission.slot)
		_text(task, "%s · %d 金币" % [period, int(mission.reward)], 12, game.MUTED)
		_text(task, str(mission.name), 14, game.TEXT)
		_meter(task, mission.progress, mission.target)
		_text(task, "已完成" if mission.progress >= mission.target else "%d / %d" % [int(mission.progress), int(mission.target)], 12, game.MUTED)
		var swap := _button(row, "替换", _transaction.bind({"action": "replace-mission", "id": mission.id}))
		if page_name == "home":
			_home_button_skin(swap)
		swap.disabled = not mission.replaceable
		swap.size_flags_vertical = SIZE_SHRINK_CENTER
	_text(parent, "今日替换次数已用完" if state.get("missionReplaced", false) else "今天可替换 1 项任务", 12, game.MUTED)
	if not _is_online_account_page():
		if page_name == "home":
			var gap := Control.new()
			gap.size_flags_vertical = SIZE_EXPAND_FILL
			parent.add_child(gap)
		var arcade := _button(parent, "小游戏  ›", open.bind("arcade"))
		if page_name == "home":
			_home_button_skin(arcade)


func _meter(parent: Container, value: float, limit: float) -> void:
	var meter := ProgressBar.new()
	meter.max_value = maxf(1, limit)
	meter.value = value
	meter.show_percentage = false
	meter.custom_minimum_size.y = 5
	var track: StyleBoxFlat = game._style(Color("#17283f"), game.EDGE, 3, 0)
	var fill: StyleBoxFlat = game._style(game.ui_theme.color("gold", game.CYAN), Color.TRANSPARENT, 3, 0)
	if page_name == "home" and game.ui_theme.selected.get("id") != "paper":
		track.bg_color = game.ui_theme.hall_color("surface").darkened(0.35)
		fill.bg_color = game.ui_theme.hall_color("light")
	meter.add_theme_stylebox_override("background", track)
	meter.add_theme_stylebox_override("fill", fill)
	parent.add_child(meter)


func _auxiliary(title: String, preferred_width: int) -> VBoxContainer:
	_reset(title)
	wallpaper.show()
	body_outline.hide()
	var center := CenterContainer.new()
	center.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(center)
	var window: PanelContainer = game._panel(center, Color("#0c192cf7"), game.EDGE, 15)
	window.name = "Auxiliary" + page_name
	game._dress_window(window)
	window.custom_minimum_size = Vector2(minf(preferred_width, game.size.x - 78), minf(590, game.size.y - 138))
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 10)
	window.add_child(stack)
	var header := HBoxContainer.new()
	stack.add_child(header)
	var caption := _text(header, title, 23, game.GOLD)
	caption.size_flags_horizontal = SIZE_EXPAND_FILL
	if page_name == "online-arcade":
		_button(header, "最小化", open.bind("online"))
		_button(header, "关闭并结算", _close_online_arcade)
	else:
		_button(header, "关闭", open.bind("online" if _is_online_account_page() else "home"))
	var content := VBoxContainer.new()
	content.add_theme_constant_override("separation", 11)
	game._scroll(stack, content)
	return content


func _lottery() -> void:
	_reset("抽取奖励")
	var drawn: Array = data.get("prizes", [])
	var row := HBoxContainer.new()
	row.size_flags_vertical = SIZE_EXPAND_FILL
	row.add_theme_constant_override("separation", 14)
	body.add_child(row)
	var stage: PanelContainer = game._panel(row, Color("#162a42"), game.EDGE, 12)
	stage.size_flags_horizontal = SIZE_EXPAND_FILL
	game._dress_window(stage)
	var stage_column := VBoxContainer.new()
	stage_column.add_theme_constant_override("separation", 10)
	stage.add_child(stage_column)
	var progress := _text(stage_column, "", 16, game.GOLD)
	progress.name = "LotteryRevealProgress"
	progress.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	progress.visible = not drawn.is_empty()
	var board := GridContainer.new()
	board.name = "LotteryRewards"
	board.columns = mini(5, maxi(1, drawn.size()))
	board.size_flags_vertical = SIZE_EXPAND_FILL
	board.add_theme_constant_override("h_separation", 12)
	board.add_theme_constant_override("v_separation", 12)
	stage_column.add_child(board)
	reveal_buttons.clear()
	shown_prizes.clear()
	reveal_all = _button(stage_column, "全部翻开", _reveal_remaining)
	reveal_all.size_flags_horizontal = SIZE_SHRINK_CENTER
	reveal_all.hide()
	var dock: PanelContainer = game._panel(row, Color("#12273e"), game.EDGE, 12)
	game._dress_window(dock)
	dock.name = "LotteryDock"
	dock.custom_minimum_size.x = clampf(game.size.x * 0.275, 258, 530)
	var dock_column := VBoxContainer.new()
	dock_column.add_theme_constant_override("separation", 10)
	dock.add_child(dock_column)
	var options := VBoxContainer.new()
	options.add_theme_constant_override("separation", 9)
	game._scroll(dock_column, options)
	var tickets: PanelContainer = game._panel(options, Color("#192d46"), game.EDGE, 9)
	var ticket_column := VBoxContainer.new()
	tickets.add_child(ticket_column)
	_text(ticket_column, "新卡券 · %d 张" % int(data.tickets), 18, game.GOLD)
	_text(ticket_column, "选择卡包", 13)
	var ticket_pack := OptionButton.new()
	ticket_pack.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	ticket_column.add_child(ticket_pack)
	var first_available := -1
	for pack: Dictionary in data.newCardPacks:
		ticket_pack.add_item("%s · 未拥有 %d 种" % [data.packs[pack.id], int(pack.missing)])
		var index := ticket_pack.item_count - 1
		ticket_pack.set_item_metadata(index, pack.id)
		ticket_pack.set_item_disabled(index, pack.missing <= 0)
		if first_available < 0 and pack.missing > 0:
			first_available = index
	ticket_pack.select(first_available)
	ticket_pack.disabled = first_available < 0
	var ticket := _button(ticket_column, "使用 1 张新卡券", func() -> void:
		_transaction({"action": "ticket", "pack": ticket_pack.get_selected_metadata()}))
	ticket.disabled = data.tickets < 1 or first_available < 0
	var selected := _text(options, "", 18, game.GOLD)
	var packs := GridContainer.new()
	packs.columns = 2
	options.add_child(packs)
	if chosen_packs.is_empty():
		var stored: Array = game.settings.get_value("lottery", "packs", [])
		var valid: Array = data.lotteryPacks.filter(func(id: String) -> bool: return id in stored)
		for id: String in data.lotteryPacks:
			chosen_packs[id] = valid.size() < int(data.minimumLotteryPacks) or id in valid
	var overall := _text(options, "", 14)
	for id: String in data.lotteryPacks:
		var check := CheckBox.new()
		check.text = data.packs[id]
		chosen_packs[id] = chosen_packs.get(id, true)
		check.button_pressed = chosen_packs[id]
		check.toggled.connect(func(value: bool) -> void:
			if not value and _selected_lottery_packs().size() <= int(data.minimumLotteryPacks):
				check.set_pressed_no_signal(true)
				return
			chosen_packs[id] = value
			game._remember("lottery", "packs", _selected_lottery_packs())
			_lottery_progress(selected, overall))
		packs.add_child(check)
	_lottery_progress(selected, overall)
	_text(options, "保底累计 %d 抽 · 第 %d 抽保底" % [int(data.skinMisses), int(data.skinGuarantee)], 14, game.GOLD)
	var by_pack := _lottery_foldout(options, "各卡包持有进度")
	for id: String in data.lotteryPacks:
		_text(by_pack, "%s  ·  %s" % [data.packs[id], _pool_text(_collection_totals([id]))], 13)
	var odds := _lottery_foldout(options, "抽取概率")
	_text(odds, "牌手皮肤 %.1f%% · 广场尾迹 %.1f%% · 头像边框 %.1f%% · 卡牌 %.1f%%" % [
		100 * data.lotteryOdds.skin, 50 * data.lotteryOdds.cosmetics, 50 * data.lotteryOdds.cosmetics,
		100 * (1.0 - data.lotteryOdds.skin - data.lotteryOdds.cosmetics)], 13)
	_text(odds, "卡牌中随从牌占 %.0f%%，游戏牌占 %.0f%%。" % [
		100 * data.lotteryOdds.unitAmongCards, 100 * (1.0 - data.lotteryOdds.unitAmongCards)], 13)
	var cosmetics := _lottery_foldout(options, "抽奖装饰一览")
	for kind in ["trail", "frame"]:
		_text(cosmetics, "广场尾迹" if kind == "trail" else "头像边框", 15, game.GOLD)
		for item: Dictionary in data.cosmeticItems[kind]:
			_text(cosmetics, "%s · %s" % [item.name, "暂停发放" if item.revoked else ("已拥有" if item.unlocked else "可抽取")], 13)
	var draw_row := HBoxContainer.new()
	dock_column.add_child(draw_row)
	var once := _button(draw_row, "抽取一次\n%d 金币" % int(data.lotteryPrice), _request_draw.bind(1))
	var ten := _button(draw_row, "十连抽\n%d 金币" % (int(data.lotteryPrice) * 10), _request_draw.bind(10))
	for control in [once, ten]:
		control.size_flags_horizontal = SIZE_EXPAND_FILL
		control.custom_minimum_size.y = 56
	once.disabled = data.coins < data.lotteryPrice
	ten.disabled = data.coins < data.lotteryPrice * 10
	if drawn.is_empty():
		var ready := VBoxContainer.new()
		ready.size_flags_horizontal = SIZE_EXPAND_FILL
		ready.size_flags_vertical = SIZE_EXPAND | SIZE_SHRINK_CENTER
		board.add_child(ready)
		var seal := _text(ready, "✧", 80, game.GOLD)
		seal.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_text(ready, "等待抽奖", 20).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		return
	var draw_controls := [once, ten, ticket]
	var previous_state := draw_controls.map(func(button: Button) -> bool: return button.disabled)
	for button: Button in draw_controls:
		button.disabled = true
	for index in range(drawn.size()):
		var prize: Dictionary = drawn[index]
		var face := RewardTile.new()
		board.add_child(face)
		face.setup(game, not prize.type in ["card", "unit"])
		if drawn.size() == 1:
			face.custom_minimum_size = Vector2(188, 254)
			face.size_flags_horizontal = SIZE_EXPAND | SIZE_SHRINK_CENTER
			face.size_flags_vertical = SIZE_EXPAND | SIZE_SHRINK_CENTER
		else:
			face.size_flags_vertical = SIZE_EXPAND_FILL
		face.pressed.connect(_reveal.bind(index, true))
		face.set_meta("pending_prize", prize)
		face.disabled = true
		face.modulate.a = 0.0
		reveal_buttons.append(face)
	progress.text = "点击逐个揭开奖励 · 0/%d" % drawn.size()
	reveal_all.visible = drawn.size() > 1
	reveal_all.disabled = true
	await get_tree().process_frame
	for index in range(reveal_buttons.size()):
		var face := reveal_buttons[index]
		face.pivot_offset = face.size * 0.5
		var from := ten.get_global_rect().get_center() if drawn.size() > 1 else once.get_global_rect().get_center()
		var glide := face.create_tween().set_parallel(true)
		glide.tween_property(face, "modulate:a", 1.0, 0.26).set_delay(index * 0.09)
		glide.tween_property(face, "position", face.position, 0.42).from(face.position + from - face.get_global_rect().get_center()).set_delay(index * 0.09).set_trans(Tween.TRANS_CUBIC)
		glide.tween_property(face, "scale", Vector2.ONE, 0.42).from(Vector2(0.35, 0.35)).set_delay(index * 0.09)
		glide.finished.connect(func() -> void:
			if is_instance_valid(face):
				face.disabled = false
				reveal_all.disabled = reveal_buttons.any(func(button: Button) -> bool: return button.disabled))
	reveal_all.set_meta("draw_controls", draw_controls)
	reveal_all.set_meta("previous_state", previous_state)
	reveal_all.set_meta("progress", progress)


func _selected_lottery_packs() -> Array:
	return data.lotteryPacks.filter(func(id: String) -> bool: return chosen_packs.get(id, false))


func _pool_text(counts: Array[int]) -> String:
	return "随从牌 %d/%d，游戏牌 %d/%d" % counts


func _lottery_progress(selected: Label, overall: Label) -> void:
	var packs := _selected_lottery_packs()
	selected.text = "抽奖卡包 · 已选 %d 个" % packs.size()
	overall.text = "奖池总进度 · " + _pool_text(_collection_totals(packs))


func _lottery_foldout(parent: Container, title: String) -> VBoxContainer:
	var column := VBoxContainer.new()
	var toggle := _button(parent, "▸ " + title, func() -> void: column.visible = not column.visible)
	column.visibility_changed.connect(func() -> void: toggle.text = ("▾ " if column.visible else "▸ ") + title)
	parent.add_child(column)
	column.hide()
	return column


func _request_draw(count: int) -> void:
	var packs := _selected_lottery_packs()
	_transaction({"action": "lottery", "count": count, "packs": packs})


func _reveal(index: int, sound: bool) -> void:
	var button := reveal_buttons[index] as RewardTile
	if button.disabled or not button.has_meta("pending_prize"):
		return
	var prize: Dictionary = button.get_meta("pending_prize")
	button.remove_meta("pending_prize")
	if sound:
		game._play_sound("lottery-box" if button.chest else "lottery-card", 0.75)
	button.unveil(prize)
	if prize.type == "skin":
		var timer := button.create_tween()
		timer.tween_interval(0.72)
		timer.tween_callback(func() -> void:
			skin_queue.append(prize)
			_show_skin())
	shown_prizes.append(prize)
	var progress: Label = reveal_all.get_meta("progress")
	progress.text = ("抽奖结果" if shown_prizes.size() == reveal_buttons.size() else "点击逐个揭开奖励") + " · %d/%d" % [shown_prizes.size(), reveal_buttons.size()]
	if shown_prizes.size() == reveal_buttons.size():
		reveal_all.disabled = true
		var buttons: Array = reveal_all.get_meta("draw_controls")
		for i in range(buttons.size()):
			buttons[i].disabled = reveal_all.get_meta("previous_state")[i]


func _reveal_remaining() -> void:
	var played := {}
	for index in range(reveal_buttons.size()):
		var button := reveal_buttons[index]
		if button.has_meta("pending_prize") and not button.disabled:
			var prize: Dictionary = button.get_meta("pending_prize")
			var category: String = "card" if prize.type in ["card", "unit"] else "chest"
			_reveal(index, not played.has(category))
			played[category] = true


func _show_skin() -> void:
	if skin_queue.is_empty() or is_instance_valid(prize_overlay):
		return
	var prize: Dictionary = skin_queue.pop_front()
	game._play_sound("lottery-skin")
	var overlay := Button.new()
	overlay.add_theme_stylebox_override("normal", game._style(Color("#09141eea"), game.GOLD, 8, 1, 8))
	add_child(overlay)
	overlay.top_level = true
	overlay.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	prize_overlay = overlay
	var art: TextureRect = game._picture(game._original_art(prize.art), TextureRect.STRETCH_KEEP_ASPECT_CENTERED)
	overlay.add_child(art)
	art.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_MINSIZE, 67)
	var caption: Label = game._label("牌手皮肤 · " + str(prize.name), 22, game.GOLD)
	overlay.add_child(caption)
	caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	caption.mouse_filter = MOUSE_FILTER_IGNORE
	caption.set_anchors_and_offsets_preset(PRESET_TOP_WIDE)
	var close := func() -> void:
		if is_instance_valid(overlay) and overlay == prize_overlay:
			remove_child(overlay)
			overlay.queue_free()
			prize_overlay = null
			_show_skin()
	overlay.pressed.connect(close)
	var timeout := Timer.new()
	timeout.one_shot = true
	overlay.add_child(timeout)
	timeout.timeout.connect(close)
	timeout.start(3.0)


func _close_online_arcade() -> void:
	if not game.waiting:
		arcade_closing = true
		_transaction({"action": "arcade", "move": {"type": "close"}})


func _arcade_now() -> float:
	return Time.get_unix_time_from_system() * 1000.0 + arcade_clock_offset


func _arcade() -> void:
	var content := _auxiliary("小游戏", 820)
	var now := _arcade_now()
	var payout_at := INF
	for game_id in ["slots", "race"]:
		var round_summary: Dictionary = data.arcade.get(game_id, {})
		if not round_summary.get("paid", true):
			payout_at = minf(payout_at, float(round_summary.finishAt))
	if is_finite(payout_at):
		var payout_clock := Timer.new()
		payout_clock.one_shot = true
		content.add_child(payout_clock)
		payout_clock.timeout.connect(func() -> void:
			if page_name in ["arcade", "online-arcade"]:
				if game.waiting:
					payout_clock.start(0.12)
				else:
					_transaction({"action": "arcade", "move": {"type": "collect"}}))
		payout_clock.start(maxf(0.10, (payout_at - now) / 1000.0 + 0.08))
	var tabs := HBoxContainer.new()
	tabs.name = "ArcadeTabs"
	content.add_child(tabs)
	var games_list := [["老虎机", "slots"], ["猜拳比赛", "race"], ["二十一点", "blackjack"]]
	for option: Array in games_list:
		var tab := _button(tabs, option[0], func() -> void:
			arcade_mode = option[1]
			_arcade())
		tab.size_flags_horizontal = SIZE_EXPAND_FILL
		tab.disabled = arcade_mode == option[1]
	var wagering := HBoxContainer.new()
	content.add_child(wagering)
	_text(wagering, "余额  %d 金币" % int(data.coins), 15, game.GOLD).size_flags_horizontal = SIZE_EXPAND_FILL
	var stakes := SpinBox.new()
	stakes.min_value = 1
	stakes.max_value = maxi(1, mini(int(data.coins), 100000000))
	stakes.value = arc_stake
	stakes.prefix = "押注 "
	stakes.value_changed.connect(func(value: float) -> void: arc_stake = int(value))
	wagering.add_child(stakes)
	var games := HBoxContainer.new()
	games.size_flags_vertical = SIZE_EXPAND_FILL
	content.add_child(games)
	for item in games_list:
		if item[1] != arcade_mode:
			continue
		var shell: PanelContainer = game._panel(games, Color("#14283e"), game.EDGE, 10)
		game._dress_window(shell)
		shell.size_flags_horizontal = SIZE_EXPAND_FILL
		var controls := VBoxContainer.new()
		shell.add_child(controls)
		_text(controls, item[0], 18, game.GOLD)
		var current: Dictionary = data.arcade.get(item[1], {})
		if current.is_empty():
			var idle: String = {"slots": "◆     ◆     ◆", "race": "✊     ✋     ✌", "blackjack": "♠     ♥     ♣     ♦"}[arcade_mode]
			var stage := _text(controls, idle, 40, game.GOLD)
			stage.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			stage.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			stage.custom_minimum_size.y = 165
		if item[1] == "blackjack" and not current.is_empty():
			_text(controls, "庄家 · " + _values(current.dealer))
			for hand: Dictionary in current.hands:
				_text(controls, "你 · " + _values(hand.cards))
			for move: String in current.actions:
				_button(controls, {"hit": "要牌", "stand": "停牌", "double": "加倍", "split": "分牌",
					"insure": "买保险", "decline-insurance": "放弃保险"}.get(move, move),
					_transaction.bind({"action": "arcade", "move": {"type": "blackjack-action", "round": current.id,
						"revision": current.revision, "move": move}}))
			if not current.settled:
				continue
		if current.has("payout"):
			if current.has("reels"):
				_arcade_reels(controls, current)
			if item[1] == "race" and data.has("raceTrack"):
				var board := ArcadeRace.new()
				controls.add_child(board)
				board.setup(current, data.raceTrack, arcade_clock_offset)
			var pending: bool = current.get("paid", true) == false
			var remaining := (float(current.get("finishAt", 0)) - _arcade_now()) / 1000.0
			if pending and remaining > 0.0:
				_text(controls, "进行中…")
				continue
			if current.has("winner"):
				_text(controls, "胜出 · " + str({"rock": "石头", "paper": "布", "scissors": "剪刀"}.get(current.winner, "未分胜负")))
			_text(controls, "派发 %s 金币" % current.payout)
			if pending:
				_button(controls, "领取", _transaction.bind({"action": "arcade", "move": {"type": "collect"}}))
				continue
		if item[1] == "race":
			for gesture in [["rock", "石头"], ["paper", "布"], ["scissors", "剪刀"]]:
				_button(controls, gesture[1], _arcade_bet.bind("race", gesture[0])).disabled = data.coins < 1
		else:
			_button(controls, "转动" if item[1] == "slots" else "发牌", _arcade_bet.bind(item[1], "")).disabled = data.coins < 1


func _arcade_reels(controls: Container, current: Dictionary) -> void:
	var row := HBoxContainer.new()
	row.name = "SlotReels"
	row.add_theme_constant_override("separation", 8)
	controls.add_child(row)
	var symbols := ["◆", "☀", "☾", "✦", "✿", "♜", "♛", "⚡", "🔔", "🍒", "🍋", "7"]
	var cells: Array[Label] = []
	for index in range(3):
		var slot: PanelContainer = game._panel(row, Color("#16273b"), game.EDGE, 8)
		slot.size_flags_horizontal = SIZE_EXPAND_FILL
		slot.custom_minimum_size.y = 90
		var symbol := _text(slot, symbols[int(current.reels[index])], 37, game.GOLD)
		symbol.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		symbol.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		cells.append(symbol)
	if current.paid:
		return
	var timer := Timer.new()
	timer.wait_time = 0.063
	row.add_child(timer)
	var update := func() -> void:
		var elapsed := maxf(0.0, _arcade_now() - float(current.startedAt))
		for index in range(cells.size()):
			var symbol := (floori(elapsed / 63.0) + index * 3) % symbols.size() if elapsed < 1100 + index * 260 else int(current.reels[index])
			cells[index].text = symbols[symbol]
		if elapsed >= 1620:
			timer.stop()
	timer.timeout.connect(update)
	timer.start()
	update.call()


func _values(cards: Array) -> String:
	var values := ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
	return "　".join(cards.map(func(card: Variant) -> String: return "？" if card == null else values[int(card) % 13]))


func _arcade_bet(kind: String, bet: String) -> void:
	_transaction({"action": "arcade", "move": {"type": kind, "stake": arc_stake, "bet": bet}})


func _settings() -> void:
	_reset("游戏设置")
	game._build_offline_settings(body)


func _music() -> void:
	var content := _auxiliary("音乐播放器", 690)
	var player: Node = game.music
	var current := _text(content, "", 18, game.GOLD)
	var refresh := func() -> void:
		var name: String = player.entries[player.current].name if player.current >= 0 and player.current < player.entries.size() else "请选择曲目"
		current.text = ("正在播放 · " if player.player.playing and not player.player.stream_paused else "") + name
	player.changed.connect(refresh)
	current.tree_exiting.connect(func() -> void:
		if player.changed.is_connected(refresh):
			player.changed.disconnect(refresh), CONNECT_ONE_SHOT)
	refresh.call()
	var options := HFlowContainer.new()
	content.add_child(options)
	_button(options, "上一首", player.previous)
	_button(options, "播放 / 暂停", player.toggle)
	_button(options, "下一首", player.next)
	_button(options, "导入本地音乐", _choose_music)
	_text(content, "播放列表", 17, game.GOLD)
	for index in range(player.entries.size()):
		var item: Dictionary = player.entries[index]
		var row := HBoxContainer.new()
		content.add_child(row)
		var keep := CheckBox.new()
		keep.text = "加入播放列表"
		keep.button_pressed = item.file not in player.excluded
		keep.toggled.connect(func(value: bool) -> void: player.exclude(index, not value))
		row.add_child(keep)
		var track := _button(row, item.name, player.play.bind(index))
		track.alignment = HORIZONTAL_ALIGNMENT_LEFT
		track.size_flags_horizontal = SIZE_EXPAND_FILL
		_button(row, "▶", player.play.bind(index))
	var advanced := HFlowContainer.new()
	content.add_child(advanced)
	for id in ["autoplay", "shuffle"]:
		var check := CheckBox.new()
		check.text = "启动时播放" if id == "autoplay" else "随机播放"
		check.button_pressed = player[id]
		check.toggled.connect(func(value: bool) -> void:
			player[id] = value
			player._reset_order()
			game._remember("music", id, value))
		advanced.add_child(check)
	for item in [["音乐音量", "volume", 1.0], ["曲间停顿（秒）", "gap", 15.0], ["淡入（秒）", "fade_in", 12.0],
		["淡出（秒）", "fade_out", 12.0]]:
		var row := HBoxContainer.new()
		content.add_child(row)
		_text(row, item[0])
		var slider := SpinBox.new()
		slider.max_value = item[2]
		slider.step = 0.01 if item[1] == "volume" else 0.1
		slider.value = player[item[1]]
		slider.value_changed.connect(func(value: float) -> void:
			player[item[1]] = value
			player._apply_gain(player.phase_gain)
			game._remember("music", item[1], value))
		row.add_child(slider)


func _choose_music() -> void:
	var dialog := FileDialog.new()
	dialog.use_native_dialog = false
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	dialog.title = "导入本地音乐"
	dialog.add_filter("*.mp3,*.ogg,*.wav", "音频文件")
	dialog.file_selected.connect(func(path: String) -> void:
		if game.music.import_device_file(path):
			_music()
		else:
			feedback.text = "无法导入这首曲目。"
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered_ratio(0.65)


func _replay_library() -> void:
	_reset("录像回放")
	var list := ItemList.new()
	list.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(list)
	var replay_files: Array = game._replay_files()
	var directory: String = game._replay_directory()
	_text(body, directory)
	for filename: String in replay_files:
		list.add_item(filename)
	var buttons := HBoxContainer.new()
	body.add_child(buttons)
	var selected := func() -> String:
		var choices := list.get_selected_items()
		return "" if choices.is_empty() else directory.path_join(str(replay_files[choices[0]]))
	var play := _button(buttons, "播放", func() -> void: game._open_replay_file(selected.call()))
	play.disabled = true
	_button(buttons, "打开录像文件", _choose_replay)
	_button(buttons, "选择保存目录", _replay_folder)
	_button(buttons, "保留数量", _replay_limit)
	var remove := _button(buttons, "删除录像", func() -> void:
		var path: String = selected.call()
		if not path.is_empty():
			_confirm_replay_delete(path))
	remove.disabled = true
	list.item_selected.connect(func(_index: int) -> void:
		play.disabled = false
		remove.disabled = false)
	list.item_activated.connect(func(_index: int) -> void: game._open_replay_file(selected.call()))


func _choose_replay() -> void:
	var dialog := FileDialog.new()
	dialog.use_native_dialog = false
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	dialog.title = "打开录像"
	dialog.add_filter("*.json", "次元召唤录像")
	dialog.file_selected.connect(func(path: String) -> void:
		dialog.queue_free()
		game._open_replay_file(path))
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered_ratio(0.65)


func _confirm_replay_delete(path: String) -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "删除录像"
	dialog.dialog_text = "确定删除这份本地录像？"
	dialog.confirmed.connect(func() -> void:
		if DirAccess.remove_absolute(ProjectSettings.globalize_path(path)) != OK:
			feedback.text = "无法删除本地录像。"
		_replay_library()
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered()


func _replay_folder() -> void:
	var dialog := FileDialog.new()
	dialog.title = "选择录像保存目录"
	dialog.use_native_dialog = false
	dialog.access = FileDialog.ACCESS_FILESYSTEM
	dialog.file_mode = FileDialog.FILE_MODE_OPEN_DIR
	dialog.current_dir = game._replay_directory()
	dialog.dir_selected.connect(func(path: String) -> void:
		game._remember("replay", "directory", path.simplify_path())
		dialog.queue_free()
		_replay_library())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered_ratio(0.65)


func _replay_limit() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "保留录像数量"
	dialog.dialog_text = "−1 不限，0 关闭保存。设置正整数会删除超过上限的最旧录像。"
	var limit := SpinBox.new()
	limit.min_value = -1
	limit.max_value = 5000
	limit.value = float(game.settings.get_value("replay", "limit", 30))
	dialog.add_child(limit)
	dialog.confirmed.connect(func() -> void:
		game._remember("replay", "limit", int(limit.value))
		game._trim_replays()
		dialog.queue_free()
		if page_name == "replay":
			_replay_library())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered()


func _plaza() -> void:
	_reset("广场")
	plaza = PlazaPanel.new()
	plaza.size_flags_vertical = SIZE_EXPAND_FILL
	body.add_child(plaza)
	plaza.setup(game, self)


func _rules() -> void:
	_reset("规则练习")
	var chapters := OptionButton.new()
	for item: Dictionary in data.lessons:
		chapters.add_item(item.title)
	chapters.select(selected_rule)
	chapters.item_selected.connect(func(index: int) -> void:
		selected_rule = index
		data.erase("trial")
		_rules())
	body.add_child(chapters)
	var rule: Dictionary = data.lessons[selected_rule]
	_text(body, rule.overview)
	_text(body, rule.question, 17)
	var answer := _text(body, "")
	for index in range(rule.options.size()):
		_button(body, rule.options[index], func() -> void:
			answer.text = ("正确 · " if index == int(rule.correct) else "再想想 · ") + rule.explanation)
	_button(body, "运行规则演示", func() -> void:
		game._send("/tutorial/rules", HTTPClient.METHOD_POST, {"id": rule.id}))
	if data.has("trial"):
		var trial: Dictionary = data.trial
		_text(body, rule.explanation + "\n" + str(trial.values))
