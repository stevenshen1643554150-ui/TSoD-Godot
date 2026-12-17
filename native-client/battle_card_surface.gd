extends Control

var artwork: Texture2D
var ornament: Texture2D
var edge := Color("#6a9ab8")
var fill := Color("#162a40")
var depth := Color("#102338")
var highlight := Color.TRANSPARENT
var smooth := false
var compact := false
var art_surface := ""
var beveled_frame := false
var art_only := false
var concealed := false
var badges: Array[Texture2D] = []
var dormant := false
var undeployed := false
var sleep_count := 0
static var concealed_art: Texture2D
static var armor_colors: Dictionary


static func load_armor_colors(manifest: Dictionary) -> void:
	if not armor_colors.is_empty():
		return
	for variant: String in manifest:
		var image := Image.new()
		if image.load_webp_from_buffer(Marshalls.base64_to_raw(manifest[variant])) == OK:
			armor_colors[variant] = ImageTexture.create_from_image(image)


func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


func _draw() -> void:
	var active := highlight
	var parent := get_parent()
	if active.a == 0.0 and parent is BaseButton and parent.is_hovered() and not parent.disabled:
		active = Color(edge.lightened(0.45), 0.68)
	var bounds := Rect2(Vector2.ZERO, size)
	if art_only:
		if artwork:
			paint_art(self, bounds, artwork, 2.0, 1.0, art_surface)
		return
	paint(self, bounds, _concealed_art() if concealed and beveled_frame else artwork, ornament, edge, fill, depth, active, 1.0, smooth, compact, art_surface,
		0.72 if dormant or undeployed else 1.0, beveled_frame, "dormant" if dormant else ("undeployed" if undeployed else ""))
	paint_badges(self, bounds, badges, depth, 1.0)
	if dormant:
		var font := get_theme_default_font()
		var pixels := clampi(roundi(size.x * 0.42), 16, 86)
		var point := Vector2(0, size.y * 0.5 + font.get_ascent(pixels) * 0.43)
		draw_string_outline(font, point, str(sleep_count), HORIZONTAL_ALIGNMENT_CENTER, size.x, pixels, 4, Color("#382345"))
		draw_string(font, point, str(sleep_count), HORIZONTAL_ALIGNMENT_CENTER, size.x, pixels, Color("#fff3ff"))


static func _concealed_art() -> Texture2D:
	if concealed_art:
		return concealed_art
	var picture := Image.create_empty(72, 96, false, Image.FORMAT_RGBA8)
	for y in range(picture.get_height()):
		for x in range(picture.get_width()):
			var radius := ((Vector2(x, y) - Vector2(36, 48)) / Vector2(44, 58)).length()
			var color := Color("#43334e").lerp(Color("#141e32"), clampf(radius, 0.0, 1.0))
			if (x + y) % 7 == 0:
				color = color.darkened(0.12)
			picture.set_pixel(x, y, color)
	concealed_art = ImageTexture.create_from_image(picture)
	return concealed_art


static func paint(canvas: CanvasItem, bounds: Rect2, face: Texture2D, frame: Texture2D,
		rim: Color, panel: Color, base: Color, active: Color, opacity: float, lite: bool, small := false,
		surface := "", brightness := 1.0, bevel := false, frame_state := "") -> void:
	if bounds.size.x < 3.0 or bounds.size.y < 3.0 or opacity <= 0.0:
		return
	var radius := clampf(bounds.size.x * 0.065, 2.0, 9.0)
	var thickness := clampf(bounds.size.y * (0.024 if small else 0.037), 1.2, 4.5)
	var inset := clampf(bounds.size.x * 0.022, 1.0, 2.5) if not frame else clampf(bounds.size.x * 0.027, 2.0, 5.0)
	if not lite and not small:
		_box(canvas, bounds.grow(1.0), radius, Vector2(0, thickness + 2.0), Color("#050a124f") * Color(1, 1, 1, opacity))
	_box(canvas, bounds, radius, Vector2(0, thickness), Color(base.darkened(0.26), opacity))
	_box(canvas, bounds, radius, Vector2(0, thickness * 0.5), Color(rim.lerp(base, 0.39), opacity))
	var border := rim
	if frame and bevel:
		var opposing := rim.r > rim.b
		border = Color("#927a8a") if opposing else Color("#6a91a6")
		radius = clampf(bounds.size.x * 0.045, 3.0, 8.0)
		var glass := bounds.grow(0.65)
		_box(canvas, glass, radius, Vector2(0, thickness + 1.0), Color("#507c98", opacity))
		_box(canvas, glass, radius, Vector2(0, thickness), Color("#0c1a2e", opacity))
		_box(canvas, glass, radius, Vector2(0, 1.0), Color(border.lightened(0.24), opacity))
	_box(canvas, bounds, radius, Vector2.ZERO, Color(border, opacity))
	var inner := bounds.grow(-inset)
	_box(canvas, inner, radius - inset, Vector2.ZERO, Color(panel, opacity))
	var art_mask := _corners(inner, radius - inset)
	var frame_width := 0.0
	if frame:
		frame_width = clampf(canvas.get_viewport_rect().size.x * 0.013, 10.0, 23.0)
		frame_width = minf(frame_width, minf(bounds.size.x, bounds.size.y) * 0.35)
		if bevel:
			art_mask = _beveled_corners(inner, maxf(0.0, frame_width * 0.65 - inset))
	if face and inner.has_area():
		_paint_masked_art(canvas, inner, face, art_mask, opacity, surface, brightness)
	if frame:
		var variant := frame_state if not frame_state.is_empty() else ("opposing" if rim.r > rim.b else "")
		var texture: Texture2D = armor_colors.get(variant, frame) if bevel else frame
		var frame_opacity := 0.56 if frame_state == "dormant" else (0.48 if frame_state == "undeployed" else 0.88)
		_paint_frame(canvas, bounds, texture, frame_width, Color(Color.WHITE, opacity * frame_opacity))
	var sheen := Color("#effcff88") if not lite else Color("#effcff55")
	sheen.a *= opacity
	if not frame:
		canvas.draw_line(bounds.position + Vector2(radius, 1.0), Vector2(bounds.end.x - radius, bounds.position.y + 1.0), sheen, 1.0, true)
	if active.a > 0.0:
		var line := _corners(bounds.grow(-0.9), radius)
		line.append(line[0])
		canvas.draw_polyline(line, Color(active, active.a * opacity), 3.0, true)


static func _paint_frame(canvas: CanvasItem, bounds: Rect2, frame: Texture2D, width: float, color: Color) -> void:
	# Match the CSS border-image slice so corner ornaments keep their proportions.
	var source := frame.get_size()
	var sx := [0.0, source.x * 0.30, source.x * 0.70, source.x]
	var sy := [0.0, source.y * 0.30, source.y * 0.70, source.y]
	var dx := [bounds.position.x, bounds.position.x + width, bounds.end.x - width, bounds.end.x]
	var dy := [bounds.position.y, bounds.position.y + width, bounds.end.y - width, bounds.end.y]
	for row in range(3):
		for column in range(3):
			if row == 1 and column == 1:
				continue
			var source_slice := Rect2(sx[column], sy[row], sx[column + 1] - sx[column], sy[row + 1] - sy[row])
			var destination := Rect2(dx[column], dy[row], dx[column + 1] - dx[column], dy[row + 1] - dy[row])
			canvas.draw_texture_rect_region(frame, destination, source_slice, color, false, true)


static func _beveled_corners(bounds: Rect2, inset: float) -> PackedVector2Array:
	var start := bounds.position
	var end := bounds.end
	return PackedVector2Array([
		start + Vector2(inset, 0), Vector2(end.x - inset, start.y), Vector2(end.x, start.y + inset),
		Vector2(end.x, end.y - inset), end - Vector2(inset, 0), Vector2(start.x + inset, end.y),
		Vector2(start.x, end.y - inset), start + Vector2(0, inset),
	])


static func _box(canvas: CanvasItem, bounds: Rect2, radius: float, shift: Vector2, color: Color) -> void:
	if bounds.size.x <= 0.0 or bounds.size.y <= 0.0:
		return
	canvas.draw_colored_polygon(_corners(Rect2(bounds.position + shift, bounds.size), radius), color)


static func _corners(box: Rect2, wanted: float) -> PackedVector2Array:
	var radius := clampf(wanted, 0.5, maxf(0.5, minf(box.size.x, box.size.y) * 0.5))
	var points := PackedVector2Array()
	for index in range(4):
		var corner := [Vector2(box.end.x, box.position.y), box.end, Vector2(box.position.x, box.end.y), box.position][index] as Vector2
		var normal := Vector2(1 if index < 2 else -1, 1 if index == 1 or index == 2 else -1)
		var center := corner - normal * radius
		for segment in range(5):
			var angle := (float(index) - 1.0 + float(segment) / 4.0) * PI / 2.0
			points.append(center + Vector2.from_angle(angle) * radius)
	return points


static func art_window(face: Texture2D, face_shape: Vector2, surface := "") -> Rect2:
	var framing: Dictionary = face.get_meta("framing", {}) if face.has_meta("framing") else {}
	if surface.is_empty():
		surface = "board" if framing.has("board") else ("avatar" if framing.has("avatar") else "card")
	var crop: Dictionary = framing.get(surface, framing.get("card", {}))
	var size_of_art := face.get_size()
	var focus := Vector2(crop.get("x", 50.0), crop.get("y", 50.0)) / 100.0
	var zoom := float(crop.get("zoom", 1.0))
	var axis := face_shape / size_of_art
	var fit := minf(axis.x, axis.y) if crop.get("fit") == "contain" else maxf(axis.x, axis.y)
	var drawn := size_of_art * fit * zoom
	var room := face_shape - drawn
	var offset := room * focus
	if crop.has("fit"):
		offset = (face_shape * 0.5 - drawn * focus).clamp(room.min(Vector2.ZERO), room.max(Vector2.ZERO))
	elif surface == "card":
		offset = (face_shape - drawn / zoom) * (0.5 * zoom) + face_shape * focus * (1.0 - zoom)
	return Rect2(offset, drawn)


static func paint_art(canvas: CanvasItem, bounds: Rect2, face: Texture2D, radius: float, opacity: float, surface := "", brightness := 1.0) -> void:
	_paint_masked_art(canvas, bounds, face, _corners(bounds, radius), opacity, surface, brightness)


static func _paint_masked_art(canvas: CanvasItem, bounds: Rect2, face: Texture2D, corners: PackedVector2Array,
		opacity: float, surface: String, brightness: float) -> void:
	var window := art_window(face, bounds.size, surface)
	window.position += bounds.position
	if not window.encloses(bounds):
		var clip := PackedVector2Array([window.position, Vector2(window.end.x, window.position.y),
			window.end, Vector2(window.position.x, window.end.y)])
		var polygons := Geometry2D.intersect_polygons(corners, clip)
		if polygons.is_empty():
			return
		corners = polygons[0]
	var uv := PackedVector2Array()
	for point in corners:
		uv.append((point - window.position) / window.size)
	canvas.draw_polygon(corners, PackedColorArray([Color(brightness, brightness, brightness, opacity)]), uv, face)


static func paint_badges(canvas: CanvasItem, bounds: Rect2, icons: Array[Texture2D], panel: Color, opacity: float) -> void:
	if icons.is_empty() or opacity <= 0.0:
		return
	var available := bounds.size.x - 12.0
	var icon_size := clampf(bounds.size.x * 0.16, 12.0, 25.0)
	var columns := maxi(1, floori(available / (icon_size + 2.0)))
	for index in range(icons.size()):
		var point := Vector2(bounds.end.x - icon_size - 5.0 - (index % columns) * (icon_size + 2.0),
			bounds.position.y + 6.0 + floorf(float(index) / columns) * (icon_size + 2.0))
		var box := Rect2(point, Vector2.ONE * icon_size)
		_box(canvas, box, 3.0, Vector2.ZERO, Color(panel.darkened(0.26), opacity * 0.92))
		canvas.draw_texture_rect(icons[index], box.grow(-2.0), false, Color(Color.WHITE, opacity))
