// Twisted-flute desk bin. An open-top waste bin: a smooth foot, a fluted wall that rotates as it
// rises, and a slightly leaning profile. The smooth foot is the colour band: switch filament at the
// top of the foot for a two-tone base, no extra geometry needed.
// Every surface is either near-vertical (under 30 degrees off vertical) or a flat horizontal ledge,
// so it prints upright with no supports.
// The bore is a plain cylinder, so the minimum wall sits in a flute valley and the inside is easy to wipe.
// Written for OpenSCAD 2021.01 (what MakerWorld runs): no newer-only features.
// @params-begin (generated from schema.json by `npm run customizer`, do not edit by hand)

/* [Size] */
// Overall height (mm)
height = 130; // [80:5:180]
// Outside diameter across a ridge at the base (mm)
diameter = 112; // [90:2:150]
// Minimum wall thickness, measured at a flute valley (mm)
wall = 3.2; // [3:0.1:4.5]
// Floor thickness above the foot (mm)
base = 4.5; // [3:0.5:8]

/* [Texture] */
// Number of flutes around the bin
flute_count = 20; // [8:1:28]
// How far each flute stands proud of the valley. Capped automatically when the flutes would get too steep to print (mm)
flute_depth = 1.4; // [0.6:0.1:2.2]
// How far the flutes rotate from the foot to the rim. 0 gives straight reeds. Capped automatically when the helix would get too steep to print (deg)
twist = 20; // [0:5:45]

/* [Shape] */
// How much the wall leans outward toward the rim. 0 is a straight cylinder (deg)
taper = 1.5; // [0:0.5:4]

/* [Texture] */
// Height of the smooth straight band at the rim, where the flutes stop (mm)
rim_band = 5; // [3:1:12]

/* [Holder] */
// Desk top thickness the holder clamps to (mm)
desk_thickness = 25; // [15:1:45]
// How far the holder reaches over the desk edge (mm)
clamp_depth = 42; // [30:2:60]

/* [Hidden] */
part = "body";
// @params-end

// ---- derived values -------------------------------------------------------
plinth_h = max(5, base + 2.5);              // height of the smooth foot
shell_z = max(0.8, plinth_h - 0.8);         // the wall starts just inside the foot so the union is solid
hb = height - shell_z;                      // height of the fluted wall
r_ridge = diameter / 2;                     // outer radius at a ridge, at the base
scale_top = 1 + hb * tan(taper) / r_ridge;  // uniform scale that leans the wall by `taper`
slices_n = max(12, min(60, round(hb / 4)));
rim_h = max(3, min(12, rim_band));           // smooth straight band at the rim, where the flutes stop
hb_f = hb - rim_h;                           // height of the fluted part
slices_f = max(10, min(60, round(hb_f / 4)));
r_rim = (r_ridge - d_eff) * (1 + hb_f * (scale_top - 1) / hb);  // valley radius where the flutes stop
// Keep the texture printable: cap the ridge slope near 23 degrees and the helix near 20 degrees off vertical.
d_eff = min(flute_depth, 0.42 * r_ridge / max(1, flute_count));
twist_eff = min(twist, 19.8 * hb / r_ridge);
r_inner = r_ridge - d_eff - wall;           // smooth bore
pts = flute_count * 4;
fn_round = max(96, pts);

module fluted(r, d) {
    polygon([for (i = [0 : pts - 1]) let(a = 360 * i / pts, rr = r + d * cos(flute_count * a)) [rr * cos(a), rr * sin(a)]]);
}

module foot() {
    // A hair wider than the ridges, so the foot reads as a lip and the wall meets it cleanly.
    cylinder(h = plinth_h, r = r_ridge + d_eff + 0.4, $fn = fn_round);
}

module shell() {
    // fluted, twisting wall up to the rim band
    translate([0, 0, shell_z])
        linear_extrude(height = hb_f, twist = twist_eff * hb_f / hb, slices = slices_f, scale = 1 + hb_f * (scale_top - 1) / hb)
            fluted(r_ridge, d_eff);
    // straight, unfluted band at the rim: the top edge is a clean circle, not a scallop
    translate([0, 0, height - rim_h]) cylinder(h = rim_h + 0.01, r = r_rim, $fn = fn_round);
}

// ---- desk-edge holder ------------------------------------------------------
// A clamp for the desk edge that carries the bin in a socket cup. His own design: the lower jaw is
// ramped so pushing it on jams against the desk underside, and the cup is a 45 degree cone so the bin
// drops in and lifts straight out to empty. No metal, no glue, no tape, nothing that marks the desk.
holder_w = 92;                 // width along the desk edge
plate_t = 7;                   // back plate thickness
arm_t = 8;                     // arm thickness
jaw = desk_thickness + 0.5;    // jaw opening, a hair over the desk top
socket_r = r_ridge + d_eff + 0.4 + 0.6;   // bin foot radius plus clearance
socket_wall = 4;
socket_h = 10;
socket_floor = 3;

module holder() {
    socket_x = clamp_depth * 0.55;
    union() {
        // back plate, standing against the desk edge
        translate([-plate_t, -holder_w / 2, -arm_t]) cube([plate_t, holder_w, jaw + 2 * arm_t]);
        // top arm, over the desk top
        translate([0, -holder_w / 2, jaw]) cube([clamp_depth, holder_w, arm_t]);
        // lower arm, ramped up toward the tip so the clamp grips the desk underside
        hull() {
            translate([0, -holder_w / 2, -arm_t]) cube([1, holder_w, arm_t]);
            translate([clamp_depth - 1, -holder_w / 2, -arm_t + 1.5]) cube([1, holder_w, arm_t]);
        }
        // socket cup: 45 degree cone outside, straight bore inside, with a floor for the bin to sit on
        translate([socket_x, 0, jaw + arm_t])
            difference() {
                cylinder(h = socket_h, r1 = socket_r + socket_wall + 6, r2 = socket_r + socket_wall, $fn = fn_round);
                translate([0, 0, socket_floor]) cylinder(h = socket_h, r = socket_r, $fn = fn_round);
            }
    }
}

module body() {
    difference() {
        union() {
            foot();
            shell();
        }
        translate([0, 0, base]) cylinder(h = height, r = r_inner, $fn = fn_round);
    }
}

if (part == "body") body();
if (part == "holder") holder();
