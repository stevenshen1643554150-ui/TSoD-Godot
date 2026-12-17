shader_type canvas_item;
render_mode unshaded;

uniform float flow_time;
uniform float strength : hint_range(0.0, 1.0) = 1.0;
uniform bool high_quality = false;

float hash_cell(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise_at(vec2 p) {
	vec2 cell = floor(p);
	vec2 fraction = fract(p);
	vec2 weight = fraction * fraction * (3.0 - 2.0 * fraction);
	return mix(mix(hash_cell(cell), hash_cell(cell + vec2(1.0, 0.0)), weight.x),
		mix(hash_cell(cell + vec2(0.0, 1.0)), hash_cell(cell + vec2(1.0)), weight.x), weight.y);
}

void fragment() {
	float along = UV.x;
	float across = (UV.y - 0.5) * 2.0;
	float time = flow_time * 2.7;
	vec2 flow = vec2(along * 13.0 - time, across * 4.0);
	float turbulence = noise_at(flow) * 0.63 + noise_at(flow * 2.2 + vec2(-time, 5.0)) * 0.37;
	if (high_quality) {
		turbulence = turbulence * 0.83 + noise_at(flow * 4.1 + vec2(time * -0.5, 1.0)) * 0.17;
	}
	float bend = (noise_at(vec2(along * 8.0 - time * 0.8, 8.3)) - 0.5) * along * 0.57;
	float width = mix(0.085, 0.64, pow(along, 0.73));
	float heat = (1.0 - abs(across + bend) / width) * 0.72 + turbulence * 0.78;
	float silhouette = smoothstep(0.39, 0.74, heat);
	float contact = smoothstep(0.0, 0.075, along) * (1.0 - smoothstep(0.87, 1.0, along));
	vec3 ember = mix(vec3(0.75, 0.15, 0.035), vec3(1.0, 0.41, 0.08), smoothstep(0.42, 0.84, heat));
	vec3 hot = mix(ember, vec3(1.0, 0.91, 0.59), smoothstep(0.73, 1.28, heat));
	COLOR = vec4(hot, silhouette * contact * strength);
}
