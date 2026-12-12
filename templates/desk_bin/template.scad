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
taper = 1.5; // [0:0.5:3]

/* [Texture] */
// Height of the smooth straight band at the rim, where the flutes stop (mm)
rim_band = 5; // [5:1:12]

/* [Holder] */
// How far the clamp plate reaches in over the desk top (mm)
clamp_depth = 40; // [30:1:55]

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
// Cap the flute depth so the ridge slope stays printable (0.42 * r / n) and so the ledge under the rim band
// stays under the support-free budget (about 1.2% of the surface: the ledge is roughly d / height of it).
d_eff = min(flute_depth, 0.42 * r_ridge / max(1, flute_count), 0.012 * height);
twist_eff = min(twist, 19.8 * hb / r_ridge);
r_inner = r_ridge - d_eff - wall;           // smooth bore, so the minimum wall sits in a flute valley
r_rim = (r_ridge + d_eff) * (1 + hb_f * (scale_top - 1) / hb) + 0.3;  // ridge radius where the flutes stop: the rim band is flush with the ridges, so the top edge is the widest point and reads as a true circle
pts = flute_count * 6;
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
// Modelled for the thickest desk it covers (41 mm). On a thinner desk the whole clamp sits lower and the
// printed screw simply winds up further, so ONE printed holder fits any desk from 12 to 40 mm.
// The clamp stands outside the desk edge: a plate on the desk top, a wall down the outside of the edge, and
// a boss under the desk that carries the screw. Nothing else goes under the table.
// The ring hangs just past the edge at desk-top height, carried by two ribs, so the load goes down through
// the clamp instead of out along a single cantilever.
jaw_max = 41;                  // the thickest desk the screw covers
plate_t = 8;                   // plate thickness on the desk top
wall_x = 12;                   // outer wall thickness, outside the desk edge
wall_w = 64;                   // width along the desk edge
boss_w = 18;
ring_wall = 5;
ring_h = 9;
lip_h = 2.5;
lip_depth = 2;
r_ring_in = r_rim + 0.6;                 // bore clears the bin's rim band
r_ring_out = r_ring_in + ring_wall;
ring_z0 = jaw_max + plate_t + 6;         // ring bottom, a little above the desk top
ring_cx = wall_x + r_ring_out + 2;       // ring centre: its near edge sits just past the desk edge
rib_w = 14;
bore_r = 3.2;                            // the printed screw cuts its own thread into this

module holder() {
    difference() {
        union() {
            // plate on the desk top, reaching in over the desk
            translate([-clamp_depth, -wall_w / 2, jaw_max]) cube([clamp_depth + wall_x, wall_w, plate_t]);
            // outer wall, down the outside of the desk edge
            translate([0, -wall_w / 2, -12]) cube([wall_x, wall_w, jaw_max + plate_t + 12]);
            // boss under the desk, holding the screw
            translate([-6, -boss_w / 2, -16]) cube([boss_w, boss_w, 16]);
            // two ribs from the plate up to the ring
            for (side = [1, -1])
                translate([wall_x - 2, side * 26 - rib_w / 2, jaw_max + plate_t]) cube([12, rib_w, ring_z0 - jaw_max - plate_t + ring_h]);
            // ring with a lip: bin in from above, rim rests on the lip, lifts straight out
            translate([ring_cx, 0, ring_z0])
                difference() {
                    cylinder(h = ring_h, r = r_ring_out, $fn = fn_round);
                    translate([0, 0, lip_h]) cylinder(h = ring_h, r = r_ring_in, $fn = fn_round);
                    cylinder(h = lip_h + 0.01, r = r_ring_in - lip_depth, $fn = fn_round);
                }
        }
        // screw bore, through the boss and up into the desk gap
        translate([3, 0, -17]) cylinder(h = 20, r = bore_r, $fn = 48);
    }
}

// ---- screw: prints standing on its head, cuts its own thread in the bore ----
// 3 mm pitch over the 29 mm of travel between a 12 mm and a 40 mm desk: about 10 turns, and it holds
// wherever it stops, so a thin desk and a thick one both clamp with the same part.
screw_core = 5.2;
screw_thread = 7.0;
screw_pitch = 3;
screw_len = 34;
screw_head = 24;
screw_head_h = 9;

module screw() {
    union() {
        translate([0, 0, screw_head_h]) cylinder(h = screw_len, r = screw_core / 2, $fn = 48);
        translate([0, 0, screw_head_h])
            linear_extrude(height = screw_len, twist = 360 * screw_len / screw_pitch, slices = round(screw_len * 3))
                translate([screw_core / 2, 0]) circle(r = (screw_thread - screw_core) / 2, $fn = 12);
        cylinder(h = screw_head_h, r = screw_head / 2, $fn = 12);
        translate([0, 0, screw_head_h + screw_len]) cylinder(h = 2, r = 7, $fn = 48);
    }
}

if (part == "body") body();
if (part == "holder") holder();
if (part == "screw") screw();
