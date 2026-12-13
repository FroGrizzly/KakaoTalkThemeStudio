const std = @import("std");
const math = std.math;

const MAX_PARTICLES: usize = 256;
const FLOATS_PER_INSTANCE: usize = 12;
const TAU: f32 = math.pi * 2.0;

// Shape IDs rendered by the WebGL2 SDF fragment shader:
// 0 = soft bokeh / glow orb
// 1 = iridescent soap bubble (Fresnel rim + rainbow thin-film + specular arc)
// 2 = crisp expanding ring / shockwave / bumper
// 3 = 4-point star / diamond sparkle
// 4 = organic blossom petal / leaf
// 5 = analytical heart SDF
// 6 = oriented light streak / ribbon / beam / shooting star
// 7 = faceted prism / mirror shard / confetti tile

const Rgb = [3]f32;
const EraPalette = struct {
    primary: Rgb,
    secondary: Rgb,
    highlight: Rgb,
};

const ERA_PALETTES = [8]EraPalette{
    // 0: floral-amber
    .{ .primary = .{ 0.635, 0.259, 0.298 }, .secondary = .{ 0.918, 0.612, 0.478 }, .highlight = .{ 0.973, 0.831, 0.722 } },
    // 1: ambergris-sea
    .{ .primary = .{ 0.165, 0.478, 0.573 }, .secondary = .{ 0.494, 0.776, 0.855 }, .highlight = .{ 0.737, 0.910, 0.957 } },
    // 2: soap-bubble
    .{ .primary = .{ 0.235, 0.518, 0.463 }, .secondary = .{ 0.682, 0.871, 0.824 }, .highlight = .{ 0.808, 0.722, 0.925 } },
    // 3: grass-dew
    .{ .primary = .{ 0.220, 0.447, 0.282 }, .secondary = .{ 0.612, 0.792, 0.565 }, .highlight = .{ 0.894, 0.808, 0.541 } },
    // 4: berry-pop
    .{ .primary = .{ 0.722, 0.220, 0.400 }, .secondary = .{ 0.957, 0.588, 0.682 }, .highlight = .{ 0.980, 0.776, 0.557 } },
    // 5: musk-pulse
    .{ .primary = .{ 0.604, 0.376, 0.165 }, .secondary = .{ 0.957, 0.784, 0.486 }, .highlight = .{ 0.847, 0.573, 0.384 } },
    // 6: neon-rush
    .{ .primary = .{ 0.267, 0.345, 0.659 }, .secondary = .{ 0.557, 0.651, 0.933 }, .highlight = .{ 0.949, 0.612, 0.714 } },
    // 7: starlight-ost
    .{ .primary = .{ 0.439, 0.306, 0.612 }, .secondary = .{ 0.776, 0.690, 0.933 }, .highlight = .{ 0.973, 0.855, 0.580 } },
};

const Particle = struct {
    x: f32 = 0, // normalized [0..1]
    y: f32 = 0, // normalized [0..1]
    vx: f32 = 0,
    vy: f32 = 0,
    size: f32 = 0,
    rot: f32 = 0,
    vrot: f32 = 0,
    phase: f32 = 0,
    seed: f32 = 0,
    mix: f32 = 0,
    shape: f32 = 0,
    param1: f32 = 0,
    param2: f32 = 0,
    glow: f32 = 0,
};

var particles: [MAX_PARTICLES]Particle = undefined;
var out_buf: [MAX_PARTICLES * FLOATS_PER_INSTANCE]f32 = undefined;
var active_scene: u32 = 999;
var active_count: usize = 0;
var sim_time: f32 = 0;
var prev_pulse: f32 = 0;
var shock: f32 = 0;

fn hash(n: f32) f32 {
    const s = @sin(n * 127.1 + 311.7) * 43758.5453;
    return s - @floor(s);
}

fn fract(v: f32) f32 {
    return v - @floor(v);
}

fn wrap01(v: f32) f32 {
    var r = v;
    if (r < -0.08) r += 1.16;
    if (r > 1.08) r -= 1.16;
    return r;
}

fn mixColor(pal: EraPalette, t: f32) Rgb {
    if (t < 0.5) {
        const u = t * 2.0;
        return .{
            pal.primary[0] + (pal.secondary[0] - pal.primary[0]) * u,
            pal.primary[1] + (pal.secondary[1] - pal.primary[1]) * u,
            pal.primary[2] + (pal.secondary[2] - pal.primary[2]) * u,
        };
    } else {
        const u = (t - 0.5) * 2.0;
        return .{
            pal.secondary[0] + (pal.highlight[0] - pal.secondary[0]) * u,
            pal.secondary[1] + (pal.highlight[1] - pal.secondary[1]) * u,
            pal.secondary[2] + (pal.highlight[2] - pal.secondary[2]) * u,
        };
    }
}

fn seedScene(scene_id: u32, compact: bool) void {
    active_scene = scene_id;
    sim_time = 0;
    shock = 0.6;

    const base_count: usize = switch (scene_id) {
        0 => 56, // pinball-bumpers
        1 => 76, // ocean-hearts
        2 => 64, // sky-trails
        3 => 120, // seafoam-sparkles
        4 => 56, // velvet-pendulum
        5 => 104, // burning-petals
        6 => 88, // soap-bubbles
        7 => 96, // prism-burst
        8 => 68, // cotton-clouds
        9 => 92, // mint-ribbons
        10 => 72, // dew-ripples
        11 => 112, // sunbeam-motes
        12 => 108, // bloom-petals
        13 => 86, // heart-drop
        14 => 64, // sound-echo
        15 => 110, // xo-confetti
        16 => 64, // stage-beams
        17 => 104, // mirror-glint
        18 => 76, // pulse-bokeh
        19 => 128, // gold-shimmer
        20 => 108, // blossom-spiral
        21 => 120, // dot-matrix
        22 => 92, // dragon-ribbons
        23 => 96, // speed-streaks
        24 => 84, // night-highway
        25 => 112, // constellations
        26 => 92, // lantern-fireflies
        27 => 88, // radio-waves
        28 => 84, // aurora-lift
        29 => 136, // magic-stardust
        else => 80,
    };
    active_count = if (compact) @max(36, (base_count * 62) / 100) else @min(MAX_PARTICLES, base_count);

    var i: usize = 0;
    while (i < active_count) : (i += 1) {
        const fi = @as(f32, @floatFromInt(i));
        const h1 = hash(fi * 3.1 + @as(f32, @floatFromInt(scene_id)) * 17.3 + 1.0);
        const h2 = hash(fi * 5.7 + @as(f32, @floatFromInt(scene_id)) * 13.1 + 2.0);
        const h3 = hash(fi * 7.3 + 3.0);
        const h4 = hash(fi * 11.9 + 4.0);
        var p = Particle{
            .x = h1,
            .y = h2,
            .vx = (h3 - 0.5) * 0.04,
            .vy = (h4 - 0.5) * 0.04,
            .size = 10.0 + h3 * 22.0,
            .rot = h4 * TAU,
            .vrot = (h3 - 0.5) * 1.4,
            .phase = h2 * TAU,
            .seed = h1,
            .mix = h4,
            .shape = 0,
            .param1 = 0.5,
            .param2 = 0.5,
            .glow = 0.35,
        };

        switch (scene_id) {
            0 => { // pinball-bumpers: expanding bumper rings + zipping chrome balls
                if (i < active_count / 3) {
                    p.shape = 2.0; // ring
                    p.x = 0.1 + h1 * 0.8;
                    p.y = 0.12 + h2 * 0.76;
                    p.size = 24.0 + h3 * 34.0;
                    p.param1 = 0.12;
                    p.glow = 0.55;
                } else {
                    p.shape = 0.0; // luminous pinball orb
                    const ang = h3 * TAU;
                    const spd = 0.12 + h4 * 0.16;
                    p.vx = @cos(ang) * spd;
                    p.vy = @sin(ang) * spd;
                    p.size = 7.0 + h3 * 10.0;
                    p.glow = 0.65;
                }
            },
            1 => { // ocean-hearts: gentle buoyant sea hearts + soft seafoam orbs
                p.shape = if (i % 3 == 0) 0.0 else 5.0;
                p.vy = -(0.028 + h3 * 0.042);
                p.vx = (h4 - 0.5) * 0.018;
                p.size = if (p.shape == 5.0) 11.0 + h3 * 16.0 else 18.0 + h3 * 26.0;
                p.glow = 0.45;
            },
            2 => { // sky-trails: diagonal contrails + cruising glints
                p.shape = if (i % 4 == 0) 3.0 else 6.0;
                p.vx = 0.11 + h3 * 0.14;
                p.vy = -(0.045 + h4 * 0.06);
                p.size = if (p.shape == 6.0) 42.0 + h3 * 64.0 else 10.0 + h3 * 12.0;
                p.rot = math.atan2(p.vy, p.vx);
                p.param1 = 0.14;
                p.glow = 0.5;
            },
            3 => { // seafoam-sparkles: sparkling foam mist & 4-point glints
                p.shape = if (i % 2 == 0) 3.0 else 1.0;
                p.vx = 0.02 + h3 * 0.035;
                p.vy = -(0.012 + h4 * 0.025);
                p.size = if (p.shape == 3.0) 8.0 + h3 * 14.0 else 10.0 + h3 * 20.0;
                p.glow = 0.6;
            },
            4 => { // velvet-pendulum: sweeping amber arcs + warm rose bokeh
                p.shape = if (i % 3 == 0) 2.0 else 0.0;
                p.x = 0.15 + h1 * 0.7;
                p.y = 0.12 + h2 * 0.72;
                p.size = if (p.shape == 2.0) 36.0 + h3 * 52.0 else 20.0 + h3 * 36.0;
                p.param1 = 0.08;
                p.glow = 0.5;
            },
            5 => { // burning-petals: rising ember sparks + swirling rose petals
                p.shape = if (i % 3 == 0) 0.0 else 4.0;
                p.vx = (h3 - 0.35) * 0.045;
                p.vy = -(0.045 + h4 * 0.065);
                p.size = if (p.shape == 4.0) 11.0 + h3 * 15.0 else 6.0 + h3 * 10.0;
                p.vrot = (h4 - 0.5) * 2.2;
                p.glow = 0.65;
            },
            6 => { // soap-bubbles: buoyant thin-film iridescent bubbles
                p.shape = 1.0;
                p.vy = -(0.028 + h3 * 0.048);
                p.vx = (h4 - 0.5) * 0.02;
                p.size = 16.0 + h3 * 38.0;
                p.param1 = h4; // rainbow phase offset
                p.glow = 0.45;
            },
            7 => { // prism-burst: radial crystal shards + sparkling flares
                p.shape = if (i % 3 == 0) 3.0 else 7.0;
                const ang = h1 * TAU;
                const dist = 0.05 + h2 * 0.45;
                p.x = 0.5 + @cos(ang) * dist;
                p.y = 0.5 + @sin(ang) * dist;
                p.vx = @cos(ang) * (0.045 + h3 * 0.085);
                p.vy = @sin(ang) * (0.045 + h3 * 0.085);
                p.size = 12.0 + h4 * 22.0;
                p.vrot = (h3 - 0.5) * 2.8;
                p.glow = 0.65;
            },
            8 => { // cotton-clouds: soft dreamy floating puffs + tiny stars
                p.shape = if (i % 5 == 0) 3.0 else 0.0;
                p.vx = 0.012 + h3 * 0.022;
                p.vy = (h4 - 0.5) * 0.008;
                p.size = if (p.shape == 0.0) 38.0 + h3 * 54.0 else 9.0 + h3 * 10.0;
                p.glow = 0.3;
            },
            9 => { // mint-ribbons: flowing ribbon segments + crisp bubbles
                p.shape = if (i % 4 == 0) 1.0 else 6.0;
                p.vx = 0.055 + h3 * 0.05;
                p.vy = (h4 - 0.5) * 0.02;
                p.size = if (p.shape == 6.0) 36.0 + h3 * 44.0 else 14.0 + h3 * 18.0;
                p.param1 = 0.18;
                p.glow = 0.45;
            },
            10 => { // dew-ripples: concentric water ripples + floating dewdrops
                p.shape = if (i % 2 == 0) 2.0 else 1.0;
                p.size = if (p.shape == 2.0) 26.0 + h3 * 48.0 else 10.0 + h3 * 14.0;
                p.param1 = 0.09;
                p.glow = 0.45;
            },
            11 => { // sunbeam-motes: diagonal sunlit dust motes + soft sunbeams
                p.shape = if (i < 12) 6.0 else 0.0;
                if (p.shape == 6.0) {
                    p.x = 0.1 + h1 * 0.85;
                    p.y = 0.25 + h2 * 0.45;
                    p.size = 110.0 + h3 * 90.0;
                    p.rot = 1.15;
                    p.param1 = 0.22;
                } else {
                    p.vx = 0.014 + h3 * 0.022;
                    p.vy = 0.012 + h4 * 0.02;
                    p.size = 6.0 + h3 * 14.0;
                }
                p.glow = 0.55;
            },
            12 => { // bloom-petals: drifting cherry/berry petals
                p.shape = if (i % 6 == 0) 0.0 else 4.0;
                p.vx = 0.022 + h3 * 0.032;
                p.vy = 0.032 + h4 * 0.044;
                p.size = 11.0 + h3 * 17.0;
                p.vrot = (h4 - 0.5) * 2.0;
                p.glow = 0.4;
            },
            13 => { // heart-drop: falling glossy hearts + pop sparkles
                p.shape = if (i % 4 == 0) 3.0 else 5.0;
                p.vx = (h3 - 0.5) * 0.025;
                p.vy = 0.042 + h4 * 0.055;
                p.size = if (p.shape == 5.0) 11.0 + h3 * 16.0 else 9.0 + h3 * 10.0;
                p.vrot = (h3 - 0.5) * 1.4;
                p.glow = 0.5;
            },
            14 => { // sound-echo: expanding acoustic echo rings + resonance orbs
                p.shape = if (i < active_count / 2) 2.0 else 0.0;
                p.x = 0.2 + (h1 * 0.6);
                p.y = 0.2 + (h2 * 0.6);
                p.size = if (p.shape == 2.0) 32.0 + h3 * 64.0 else 10.0 + h3 * 16.0;
                p.param1 = 0.08;
                p.glow = 0.55;
            },
            15 => { // xo-confetti: tumbling faceted confetti + mini rings
                p.shape = if (i % 3 == 0) 2.0 else 7.0;
                p.vx = (h3 - 0.5) * 0.04;
                p.vy = 0.038 + h4 * 0.052;
                p.size = 10.0 + h3 * 14.0;
                p.vrot = (h4 - 0.5) * 3.4;
                p.param1 = 0.18;
                p.glow = 0.5;
            },
            16 => { // stage-beams: sweeping concert spotlights + floating dust
                p.shape = if (i < 16) 6.0 else 3.0;
                if (p.shape == 6.0) {
                    p.x = 0.08 + (@as(f32, @floatFromInt(i)) / 15.0) * 0.84;
                    p.y = 0.22;
                    p.size = 140.0 + h3 * 90.0;
                    p.param1 = 0.16;
                } else {
                    p.size = 7.0 + h3 * 11.0;
                }
                p.glow = 0.6;
            },
            17 => { // mirror-glint: rotating specular facets & 4-point reflections
                p.shape = if (i % 2 == 0) 7.0 else 3.0;
                p.vx = (h3 - 0.5) * 0.022;
                p.vy = (h4 - 0.5) * 0.022;
                p.size = 11.0 + h3 * 18.0;
                p.vrot = (h4 - 0.5) * 2.6;
                p.glow = 0.7;
            },
            18 => { // pulse-bokeh: warm breathing bokeh circles + heartbeats
                p.shape = if (i % 5 == 0) 2.0 else 0.0;
                p.vx = (h3 - 0.5) * 0.015;
                p.vy = -(0.008 + h4 * 0.016);
                p.size = 24.0 + h3 * 46.0;
                p.param1 = 0.1;
                p.glow = 0.5;
            },
            19 => { // gold-shimmer: shimmering gold stardust cascades
                p.shape = if (i % 2 == 0) 3.0 else 7.0;
                p.vx = (h3 - 0.5) * 0.02;
                p.vy = 0.022 + h4 * 0.036;
                p.size = 8.0 + h3 * 14.0;
                p.vrot = (h3 - 0.5) * 2.8;
                p.glow = 0.72;
            },
            20 => { // blossom-spiral: golden-angle vortex petals
                p.shape = if (i % 5 == 0) 3.0 else 4.0;
                const ang = fi * 2.3999632;
                const rad = 0.08 + @sqrt(fi / @as(f32, @floatFromInt(active_count))) * 0.44;
                p.x = 0.5 + @cos(ang) * rad;
                p.y = 0.5 + @sin(ang) * rad;
                p.phase = ang;
                p.seed = rad;
                p.size = 10.0 + h3 * 16.0;
                p.glow = 0.48;
            },
            21 => { // dot-matrix: crisp rhythmic LED lattice
                p.shape = 0.0;
                const cols: usize = if (compact) 8 else 12;
                const rows: usize = @max(1, active_count / cols);
                const c = i % cols;
                const r = i / cols;
                p.x = (@as(f32, @floatFromInt(c)) + 0.5) / @as(f32, @floatFromInt(cols));
                p.y = (@as(f32, @floatFromInt(r)) + 0.5) / @as(f32, @floatFromInt(@max(1, rows)));
                p.size = 8.0 + h3 * 6.0;
                p.glow = 0.55;
            },
            22 => { // dragon-ribbons: flowing silk energy trails + sparks
                p.shape = if (i % 4 == 0) 3.0 else 6.0;
                p.vx = 0.07 + h3 * 0.07;
                p.vy = (h4 - 0.5) * 0.03;
                p.size = if (p.shape == 6.0) 38.0 + h3 * 52.0 else 10.0 + h3 * 12.0;
                p.param1 = 0.16;
                p.glow = 0.6;
            },
            23 => { // speed-streaks: high-velocity neon rush lines
                p.shape = if (i % 5 == 0) 7.0 else 6.0;
                p.vx = 0.28 + h3 * 0.34;
                p.vy = -0.05 - h4 * 0.04;
                p.size = if (p.shape == 6.0) 48.0 + h3 * 72.0 else 9.0 + h3 * 10.0;
                p.rot = math.atan2(p.vy, p.vx);
                p.param1 = 0.11;
                p.glow = 0.72;
            },
            24 => { // night-highway: perspective headlight & taillight trails
                p.shape = if (i % 4 == 0) 0.0 else 6.0;
                const ang = (h1 - 0.5) * 2.4 + math.pi * 0.5;
                const dist = 0.06 + h2 * 0.45;
                p.x = 0.5 + @cos(ang) * dist;
                p.y = 0.35 + @sin(ang) * dist;
                p.vx = @cos(ang) * (0.14 + h3 * 0.22);
                p.vy = @sin(ang) * (0.14 + h3 * 0.22);
                p.size = if (p.shape == 6.0) 36.0 + h3 * 56.0 else 12.0 + h3 * 18.0;
                p.rot = ang;
                p.param1 = 0.13;
                p.glow = 0.7;
            },
            25 => { // constellations: twinkling stars + occasional shooting stars
                p.shape = if (i < 6) 6.0 else 3.0;
                if (p.shape == 6.0) {
                    p.vx = 0.24 + h3 * 0.18;
                    p.vy = 0.10 + h4 * 0.08;
                    p.size = 54.0 + h3 * 40.0;
                    p.rot = math.atan2(p.vy, p.vx);
                    p.param1 = 0.09;
                } else {
                    p.vx = (h3 - 0.5) * 0.006;
                    p.vy = (h4 - 0.5) * 0.006;
                    p.size = 7.0 + h3 * 14.0;
                }
                p.glow = 0.72;
            },
            26 => { // lantern-fireflies: warm floating lanterns + blinking fireflies
                p.shape = if (i % 3 == 0) 3.0 else 0.0;
                p.vy = -(0.022 + h3 * 0.032);
                p.vx = (h4 - 0.5) * 0.016;
                p.size = if (p.shape == 0.0) 14.0 + h3 * 24.0 else 7.0 + h3 * 10.0;
                p.glow = 0.7;
            },
            27 => { // radio-waves: harmonic FM carrier beads + arcs
                p.shape = if (i % 4 == 0) 2.0 else 0.0;
                p.x = fi / @as(f32, @floatFromInt(active_count));
                p.y = 0.5;
                p.size = if (p.shape == 2.0) 22.0 + h3 * 36.0 else 8.0 + h3 * 12.0;
                p.param1 = 0.1;
                p.glow = 0.55;
            },
            28 => { // aurora-lift: rising luminous aurora wisps + starlight
                p.shape = if (i % 3 == 0) 3.0 else 6.0;
                p.vy = -(0.018 + h3 * 0.03);
                p.vx = (h4 - 0.5) * 0.014;
                p.size = if (p.shape == 6.0) 64.0 + h3 * 76.0 else 9.0 + h3 * 11.0;
                p.rot = -math.pi * 0.5 + (h3 - 0.5) * 0.35;
                p.param1 = 0.22;
                p.glow = 0.6;
            },
            29 => { // magic-stardust: swirling fairy stardust + sparkling stars
                p.shape = if (i % 2 == 0) 3.0 else 0.0;
                p.vx = (h3 - 0.5) * 0.035;
                p.vy = -(0.015 + h4 * 0.03);
                p.size = 7.0 + h3 * 15.0;
                p.vrot = (h4 - 0.5) * 2.4;
                p.glow = 0.75;
            },
            else => {},
        }

        particles[i] = p;
    }
}

export fn get_buffer_ptr() [*]f32 {
    return &out_buf;
}

export fn get_max_instances() u32 {
    return @as(u32, MAX_PARTICLES);
}

export fn reset() void {
    active_scene = 999;
    active_count = 0;
    sim_time = 0;
    prev_pulse = 0;
    shock = 0;
}

export fn step(
    raw_dt: f32,
    w: f32,
    h: f32,
    scene_id: u32,
    era_id: u32,
    beat: f32,
    pulse: f32,
    breath: f32,
    sway: f32,
    fade: f32,
    compact_flag: u32,
) u32 {
    if (w <= 0.0 or h <= 0.0 or fade <= 0.004) return 0;

    const compact = compact_flag != 0;
    if (scene_id != active_scene or active_count == 0) {
        seedScene(scene_id, compact);
    }

    const dt = @min(0.05, @max(0.001, raw_dt));
    sim_time += dt;

    // Detect sharp beat onset for physical impulses
    if (pulse - prev_pulse > 0.18) {
        shock = 1.0;
    } else {
        shock *= @exp(-dt * 5.2);
    }
    prev_pulse = pulse;

    const pal = ERA_PALETTES[@min(7, era_id)];
    const count = active_count;
    const min_dim = @min(w, h);
    const scale_unit = @max(0.65, @min(1.35, min_dim / 900.0));

    var out_idx: usize = 0;
    var i: usize = 0;
    while (i < count) : (i += 1) {
        var p = &particles[i];
        const fi = @as(f32, @floatFromInt(i));

        // Curl-like organic drift field
        const curl_x = @sin(p.y * 5.2 + sim_time * 0.7 + p.phase) * 0.014;
        const curl_y = @cos(p.x * 5.2 - sim_time * 0.6 + p.phase) * 0.014;

        var draw_x = p.x;
        var draw_y = p.y;
        var draw_size = p.size * scale_unit * (0.94 + pulse * 0.22 + shock * 0.1);
        var draw_rot = p.rot;
        var alpha: f32 = (0.20 + pulse * 0.12 + breath * 0.05) * fade;
        var p1 = p.param1;
        var p2 = p.param2;

        switch (scene_id) {
            0 => { // pinball-bumpers
                if (p.shape == 2.0) {
                    const cyc = fract(beat * 0.35 + p.seed);
                    draw_size = (18.0 + cyc * 96.0) * scale_unit;
                    alpha = (1.0 - cyc) * (0.30 + pulse * 0.16) * fade;
                } else {
                    const boost = 1.0 + shock * 1.4;
                    p.x += p.vx * dt * boost;
                    p.y += p.vy * dt * boost;
                    if (p.x < 0.03 or p.x > 0.97) p.vx = -p.vx;
                    if (p.y < 0.04 or p.y > 0.96) p.vy = -p.vy;
                    draw_x = p.x;
                    draw_y = p.y;
                    alpha = (0.26 + pulse * 0.16) * fade;
                }
            },
            7, 24 => { // radial burst / night-highway perspective rush
                const boost = 1.0 + pulse * 1.1 + shock * 0.9;
                p.x += p.vx * dt * boost;
                p.y += p.vy * dt * boost;
                p.rot += p.vrot * dt;
                const dx = p.x - 0.5;
                const dy = p.y - (if (scene_id == 24) @as(f32, 0.35) else @as(f32, 0.5));
                const dist = @sqrt(dx * dx + dy * dy);
                if (dist > 0.72) {
                    const ang = math.atan2(dy, dx);
                    p.x = 0.5 + @cos(ang) * 0.05;
                    p.y = (if (scene_id == 24) @as(f32, 0.35) else @as(f32, 0.5)) + @sin(ang) * 0.05;
                }
                draw_x = p.x;
                draw_y = p.y;
                if (scene_id == 24) {
                    draw_size *= (0.45 + dist * 1.4);
                    draw_rot = math.atan2(p.vy, p.vx);
                } else {
                    draw_rot = p.rot;
                }
                alpha = @min(0.42, (0.14 + dist * 0.35 + pulse * 0.14) * fade);
            },
            10, 14 => { // dew-ripples & sound-echo
                if (p.shape == 2.0) {
                    const cyc = fract(beat * (if (scene_id == 10) @as(f32, 0.22) else @as(f32, 0.32)) + p.seed);
                    draw_size = (20.0 + cyc * 130.0) * scale_unit;
                    alpha = (1.0 - cyc) * (0.28 + pulse * 0.14) * fade;
                } else {
                    p.x = wrap01(p.x + (p.vx + curl_x) * dt);
                    p.y = wrap01(p.y + (p.vy + curl_y) * dt);
                    draw_x = p.x;
                    draw_y = p.y;
                }
            },
            16 => { // stage-beams
                if (p.shape == 6.0) {
                    draw_rot = math.pi * 0.5 + @sin(beat * 0.35 + p.phase) * 0.42 + sway * 0.18;
                    draw_x = p.x;
                    draw_y = 0.18 + breath * 0.05;
                    draw_size = p.size * scale_unit * (1.0 + pulse * 0.18);
                    alpha = (0.12 + pulse * 0.09) * fade;
                } else {
                    p.x = wrap01(p.x + curl_x * dt);
                    p.y = wrap01(p.y + (curl_y - 0.015) * dt);
                    draw_x = p.x;
                    draw_y = p.y;
                    alpha = (0.18 + @abs(@sin(beat * 0.9 + p.phase)) * 0.24) * fade;
                }
            },
            20 => { // blossom-spiral
                const ang = p.phase + sim_time * (0.22 + p.seed * 0.18) + sway * 0.12;
                const rad = p.seed * (0.94 + breath * 0.1 + pulse * 0.06);
                draw_x = 0.5 + @cos(ang) * rad;
                draw_y = 0.5 + @sin(ang) * rad;
                draw_rot = ang + math.pi * 0.5;
                alpha = (0.18 + pulse * 0.14) * fade;
            },
            21 => { // dot-matrix
                const wave = @sin(p.x * 8.0 + p.y * 5.0 - beat * 0.9);
                draw_size = (6.0 + (wave * 0.5 + 0.5) * 8.0 + pulse * 4.5) * scale_unit;
                alpha = (0.12 + (wave * 0.5 + 0.5) * 0.20 + pulse * 0.10) * fade;
            },
            27 => { // radio-waves
                const band = @as(f32, @floatFromInt(i % 3)) - 1.0;
                const u = fract(p.x + sim_time * 0.06);
                p.x = u;
                draw_x = u;
                draw_y = 0.5 + band * 0.16 + @sin(u * TAU * (2.2 + @abs(band) * 0.6) + beat * 0.85 + band) * (0.045 + pulse * 0.05);
                alpha = (0.18 + pulse * 0.14) * fade;
            },
            else => {
                // Stateful velocity + curl flow + beat surge
                const speed_mul = 1.0 + pulse * (if (scene_id == 23) @as(f32, 1.35) else @as(f32, 0.45));
                p.x = wrap01(p.x + (p.vx * speed_mul + curl_x + sway * 0.012) * dt);
                p.y = wrap01(p.y + (p.vy * speed_mul + curl_y) * dt);
                p.rot += p.vrot * dt * (1.0 + pulse * 0.5);
                draw_x = p.x;
                draw_y = p.y;
                draw_rot = if (p.shape == 6.0) math.atan2(p.vy + curl_y, p.vx + curl_x) else p.rot;

                // Twinkling / specular shimmer modulation
                if (p.shape == 3.0 or p.shape == 7.0) {
                    const tw = 0.45 + 0.55 * @sin(beat * 1.15 + p.phase);
                    alpha = (0.12 + tw * 0.26 + pulse * 0.12) * fade;
                    draw_size *= (0.78 + tw * 0.42);
                } else if (p.shape == 1.0) {
                    p1 = fract(p.param1 + sim_time * 0.18);
                    alpha = (0.24 + pulse * 0.12) * fade;
                } else if (scene_id == 8) {
                    alpha = (0.12 + breath * 0.07) * fade;
                }
            },
        }

        // Subtle margin-safe boost: keep edge ambience crisp while staying gentle behind central cards
        const col = mixColor(pal, fract(p.mix + @sin(sim_time * 0.25 + fi * 0.1) * 0.12));
        p2 = fract(p.seed + beat * 0.04);

        out_buf[out_idx + 0] = draw_x * w;
        out_buf[out_idx + 1] = draw_y * h;
        out_buf[out_idx + 2] = draw_size;
        out_buf[out_idx + 3] = draw_rot;
        out_buf[out_idx + 4] = col[0];
        out_buf[out_idx + 5] = col[1];
        out_buf[out_idx + 6] = col[2];
        out_buf[out_idx + 7] = @min(0.55, @max(0.0, alpha));
        out_buf[out_idx + 8] = p.shape;
        out_buf[out_idx + 9] = p1;
        out_buf[out_idx + 10] = p2;
        out_buf[out_idx + 11] = p.glow;
        out_idx += FLOATS_PER_INSTANCE;
    }

    return @as(u32, @intCast(count));
}
