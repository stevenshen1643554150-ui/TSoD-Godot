extends RefCounted

var themes: Array[Dictionary]
var selected: Dictionary


func load_themes() -> void:
	var theme_json: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://generated/art/themes.json"))
	if theme_json is Array:
		themes.assign(theme_json)


func select(id: String) -> void:
	selected = {}
	for item in themes:
		if item.id == id:
			selected = item
			return


func color(role: String, fallback: Color) -> Color:
	var value: Variant = selected.get("colors", {}).get(role)
	return Color(value) if value is String else fallback


func asset(role: String, fallback: String) -> String:
	return selected.get(role, fallback)


func hall_color(role: String) -> Color:
	var table := color("plaza_table", Color("#182c41"))
	var rim := color("plaza_rim", Color("#b9e8ff"))
	var mirror := color("plaza_mirror", Color("#233961"))
	return {
		"ink": rim.lerp(Color.WHITE, 0.91),
		"light": rim.lerp(Color.WHITE, 0.47),
		"rim": table.lerp(rim, 0.58),
		"raised": Color("#664935") if selected.get("id") == "european-classical" else table.lerp(mirror, 0.70),
		"surface": Color("#36231e") if selected.get("id") == "european-classical" else Color("#08121d").lerp(table, 0.56),
	}.get(role, table)


func _plain() -> bool:
	return selected.is_empty() or selected.id == "sci-fi"


func surface(fill: Color) -> Color:
	if _plain() or fill.a <= 0.0 or fill.get_luminance() > 0.23 or fill.s > 0.72:
		return fill
	var base := color("panel", Color("#102338"))
	var high := color("raised", base.lightened(0.10))
	var value := clampf((fill.v - 0.12) / 0.35, 0.0, 1.0)
	return Color(base.lerp(high, value), fill.a)


func line(edge: Color) -> Color:
	if _plain() or edge.a <= 0.0:
		return edge
	if edge.b > edge.r * 1.28 and edge.g > edge.r * 1.1 and edge.v < 0.85:
		return Color(color("edge", edge), edge.a)
	return edge


func foreground(ink: Color) -> Color:
	if _plain() or ink.get_luminance() < 0.12:
		return ink
	var base := color("panel", Color("#102338"))
	var foreground_ink := color("ink", Color("#e0e9f2"))
	var wanted := foreground_ink
	if ink.r > ink.b * 1.18 and ink.g > ink.b * 1.06:
		wanted = color("gold", ink)
	elif ink.r > ink.b * 1.04 and ink.r > ink.g * 1.28:
		wanted = color("away", ink)
	elif ink.b > ink.r * 1.22 and ink.g > ink.r * 1.22:
		wanted = color("home", ink)
	elif ink.r < 0.76:
		wanted = color("muted", ink)
	if _contrast(wanted, base) < 4.5:
		wanted = foreground_ink
	if _contrast(wanted, base) < 4.5:
		var dark := Color("#171e29")
		var light := Color("#f6f7fc")
		wanted = dark if _contrast(dark, base) > _contrast(light, base) else light
		if _contrast(wanted, base) < 4.5:
			wanted = Color.BLACK if _contrast(Color.BLACK, base) > _contrast(Color.WHITE, base) else Color.WHITE
	return Color(wanted, ink.a)


func readable_ink(ink: Color, background: Color) -> Color:
	var preferred := foreground(ink)
	if _contrast(preferred, background) >= 4.5:
		return preferred
	return Color.WHITE if _contrast(Color.WHITE, background) > _contrast(Color.BLACK, background) else Color.BLACK


func _contrast(first: Color, second: Color) -> float:
	var a := first.srgb_to_linear().get_luminance()
	var b := second.srgb_to_linear().get_luminance()
	return (maxf(a, b) + 0.05) / (minf(a, b) + 0.05)


func apply_style(style: StyleBoxFlat) -> void:
	if not style.has_meta("native_original"):
		style.set_meta("native_original", [style.bg_color, style.border_color])
	var original: Array = style.get_meta("native_original")
	style.bg_color = surface(original[0])
	style.border_color = line(original[1])
