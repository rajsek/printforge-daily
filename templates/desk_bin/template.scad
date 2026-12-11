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
    translate([0, 0, shell_z])
        linear_extrude(height = hb, twist = twist_eff, slices = slices_n, scale = scale_top) fluted(r_ridge, d_eff);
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
