shader_type canvas_item;
render_mode unshaded;

uniform sampler2D battle : hint_screen_texture, filter_linear, repeat_disable;
uniform float progress : hint_range(0.0, 1.0) = 0.0;
uniform bool revealing = false;
uniform bool distort = false;

void fragment() {
	vec2 centered = UV - vec2(0.5);
	float radius = length(centered * vec2(1.0, 1.18));
	vec3 veil = mix(vec3(0.047, 0.031, 0.114), vec3(0.19, 0.12, 0.35), 1.0 - smoothstep(0.14, 0.68, radius));
	veil = mix(veil, vec3(0.52, 0.34, 0.78), 1.0 - smoothstep(0.022, 0.24, radius));
	veil = mix(veil, vec3(0.84, 0.78, 1.0), 1.0 - smoothstep(0.0, 0.065, radius));
	if (revealing) {
		COLOR = vec4(veil, 1.0 - smoothstep(0.14, 1.0, progress));
	} else {
		float gather = smoothstep(0.20, 0.85, progress);
		vec2 contraction = max(vec2(0.01), vec2(1.0) - gather * vec2(0.985, 0.994));
		float angle = gather * 0.96;
		mat2 rotate = mat2(vec2(cos(angle), sin(angle)), vec2(-sin(angle), cos(angle)));
		vec2 sample_point = rotate * centered;
		sample_point.x += sample_point.y * gather * 0.42;
		sample_point /= contraction;
		if (distort) {
			vec2 currents = sin(sample_point.yx * vec2(28.0, 22.0) + progress * vec2(7.0, -8.0));
			sample_point += currents * gather * 0.10;
		}
		vec2 scene_uv = sample_point + vec2(0.5);
		float inside = step(0.0, scene_uv.x) * step(0.0, scene_uv.y) * step(scene_uv.x, 1.0) * step(scene_uv.y, 1.0);
		vec3 scene = mix(vec3(0.047, 0.031, 0.114), texture(battle, clamp(scene_uv, vec2(0.0), vec2(1.0))).rgb, inside);
		float cover = smoothstep(0.46, 0.81, progress);
		float focus = smoothstep(0.26, 0.70, progress) * (1.0 - smoothstep(0.71, 0.85, progress));
		float ring_radius = max(0.028, 0.52 * (1.0 - gather));
		float ring = (1.0 - smoothstep(0.005, 0.030, abs(radius - ring_radius))) * focus;
		COLOR = vec4(mix(scene, veil, cover) + vec3(0.29, 0.20, 0.43) * ring, 1.0);
	}
}
