// Twisted-flute desk bin, with a clamp-on desk-edge holder. Two parts in one template:
//   body   - open-top waste bin: smooth foot, fluted wall that twists as it rises, straight unfluted band
//            at the rim so the top edge is a clean circle. Prints upright, no supports.
//   holder - yoke clamp for the desk edge: two arms carry a ring that grips the bin just under its rim, so
//            the bin drops in from above, rests on the lip, and lifts straight out to empty.
// The smooth foot is the colour band: switch filament at the top of the foot for a two-tone base.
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

// ---- body: derived values --------------------------------------------------
plinth_h = max(5, base + 2.5);              // height of the smooth foot
shell_z = max(0.8, plinth_h - 0.8);         // the wall starts just inside the foot so the union is solid
hb = height - shell_z;                      // height of the fluted wall
r_ridge = diameter / 2;                     // outer radius at a ridge, at the base
scale_top = 1 + hb * tan(taper) / r_ridge;  // uniform scale that leans the wall by `taper`
rim_h = max(3, min(12, rim_band));          // straight, unfluted band at the rim
hb_f = hb - rim_h;                          // height of the fluted part
slices_f = max(10, min(60, round(hb_f / 4)));
// Keep the texture printable: cap the ridge slope near 23 degrees and the helix near 20 degrees off vertical.
d_eff = min(flute_depth, 0.42 * r_ridge / max(1, flute_count));
twist_eff = min(twist, 19.8 * hb / r_ridge);
r_inner = r_ridge - d_eff - wall;           // smooth bore, so the minimum wall sits in a flute valley
r_rim = (r_ridge + d_eff) * (1 + hb_f * (scale_top - 1) / hb);  // ridge radius where the flutes stop: the rim band is flush with the ridges, so the top edge is the widest point and reads as a true circle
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
    // straight, unfluted band at the rim: a true circle, not a scallop
    translate([0, 0, height - rim_h]) cylinder(h = rim_h + 0.01, r = r_rim, $fn = fn_round);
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

// ---- holder: derived values ------------------------------------------------
holder_w = 64;                 // jaw width along the desk edge
plate_t = 7;                   // back plate thickness
arm_t = 7;                     // arm thickness
arm_w = 18;                    // width of each yoke arm
arm_gap = 26;                  // clear gap between the two arms
jaw = desk_thickness + 0.5;    // jaw opening, a hair over the desk top
ring_wall = 5;
ring_h = 9;
lip_h = 2.5;
lip_depth = 2;
r_ring_in = r_rim + 0.6;                 // bore clears the bin's rim band
r_ring_out = r_ring_in + ring_wall;
ring_x = clamp_depth + r_ring_out - 14;  // the ring laps 14 mm onto the arms and hangs past the desk edge

module holder() {
    union() {
        // back plate against the desk edge
        translate([-plate_t, -holder_w / 2, -arm_t]) cube([plate_t, holder_w, jaw + 2 * arm_t]);
        // lower jaw, ramped up toward the tip so the clamp grips the desk underside by hand
        hull() {
            translate([0, -holder_w / 2, -arm_t]) cube([1, holder_w, arm_t]);
            translate([clamp_depth - 1, -holder_w / 2, -arm_t + 1.5]) cube([1, holder_w, arm_t]);
        }
        // two arms carrying the ring
        for (side = [1, -1])
            translate([0, side > 0 ? arm_gap / 2 : -arm_gap / 2 - arm_w, jaw]) cube([clamp_depth + 4, arm_w, arm_t]);
        // ring with a lip: bin in from above, rim rests on the lip, lifts straight out
        translate([ring_x, 0, jaw + arm_t])
            difference() {
                cylinder(h = ring_h, r = r_ring_out, $fn = fn_round);
                translate([0, 0, lip_h]) cylinder(h = ring_h, r = r_ring_in, $fn = fn_round);
                cylinder(h = lip_h + 0.01, r = r_ring_in - lip_depth, $fn = fn_round);
            }
    }
}

if (part == "body") body();
if (part == "holder") holder();
