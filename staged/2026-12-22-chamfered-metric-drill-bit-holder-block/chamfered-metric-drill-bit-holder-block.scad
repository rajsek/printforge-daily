// Drill / hex bit holder block. One row of holes sized for each bit.
// Parts: "body" (main block) and "markers" (small inlay discs under each hole, optional second colour).
// Styles: plain, chamfered (lead-in cone on every hole), ribbed (V groove in front of every hole), honeycomb (shallow hex pockets on both faces).
// Written for OpenSCAD 2021.01 (what MakerWorld runs): no newer-only features.
// @params-begin (generated from schema.json by `npm run customizer`, do not edit by hand)

/* [Holes] */
// Bit shank diameter: how many
hole_diameters_count = 7; // [3:1:10]
// Bit shank diameter: number 1 (mm)
hole_diameters_1 = 3.5; // [1.5:0.1:13]
// Bit shank diameter: number 2 (mm)
hole_diameters_2 = 4.5; // [1.5:0.1:13]
// Bit shank diameter: number 3 (mm)
hole_diameters_3 = 5.5; // [1.5:0.1:13]
// Bit shank diameter: number 4 (mm)
hole_diameters_4 = 6.5; // [1.5:0.1:13]
// Bit shank diameter: number 5 (mm)
hole_diameters_5 = 7.5; // [1.5:0.1:13]
// Bit shank diameter: number 6 (mm)
hole_diameters_6 = 8.5; // [1.5:0.1:13]
// Bit shank diameter: number 7 (mm)
hole_diameters_7 = 9.5; // [1.5:0.1:13]
// Bit shank diameter: number 8 (mm)
hole_diameters_8 = 9.5; // [1.5:0.1:13]
// Bit shank diameter: number 9 (mm)
hole_diameters_9 = 9.5; // [1.5:0.1:13]
// Bit shank diameter: number 10 (mm)
hole_diameters_10 = 9.5; // [1.5:0.1:13]

/* [Fit] */
// Extra room added to every hole (print tolerance) (mm)
clearance = 0.3; // [0.2:0.05:0.6]

/* [Block] */
// Wall between holes in mm (mm)
wall = 3.2; // [3:0.5:6]
// Hole depth in mm (mm)
depth = 30; // [12:1:45]
// Solid floor under the holes (8 or more keeps 2 mm of material under the colour inlays) (mm)
base = 10; // [8:1:14]
// Chamfer on the bottom and top edges (stops first-layer flare) (mm)
edge = 1; // [0.4:0.1:1.5]

/* [Look] */
// Decorative style
style = "chamfered"; // [plain, chamfered, ribbed, honeycomb]

/* [Hidden] */
part = "body";
hole_diameters = [for (i = [0 : hole_diameters_count - 1]) [hole_diameters_1, hole_diameters_2, hole_diameters_3, hole_diameters_4, hole_diameters_5, hole_diameters_6, hole_diameters_7, hole_diameters_8, hole_diameters_9, hole_diameters_10][i]];
// @params-end

marker_depth = 0.8;
n = len(hole_diameters);
function hd(i) = hole_diameters[i] + clearance;
function xs(i) = i == 0 ? wall : xs(i - 1) + hd(i - 1) + wall;
length = xs(n - 1) + hd(n - 1) + wall;
width = max(hole_diameters) + clearance + 2 * wall;
height = base + depth;
function cx(i) = xs(i) + hd(i) / 2;
function min_pitch(i) = i >= n - 2 ? cx(n - 1) - cx(n - 2) : min(cx(i + 1) - cx(i), min_pitch(i + 1));
marker_d = min(3, min_pitch(0) - 2.2);   // keeps at least 2.2 mm between neighbouring inlay recesses
e = min(edge, height / 4);          // bottom and top edge chamfer, also stops elephant-foot flare
groove = 0.7;                        // decorative recess depth, mm (wall >= 3 leaves >= 2.3 mm)
hex_d = 5; hex_gap = 2.2;           // honeycomb pocket size and rib between pockets (rib >= 2 mm so it counts as a wall)

module marker_pos(i) {
    translate([cx(i), 0, (base + e) / 2]) rotate([-90, 0, 0]) children();
}

module shell() {
    hull() {
        translate([e, e, 0]) cube([length - 2 * e, width - 2 * e, 0.01]);
        translate([0, 0, e]) cube([length, width, height - 2 * e]);
        translate([e, e, height - 0.01]) cube([length - 2 * e, width - 2 * e, 0.01]);
    }
}

module ribs() {
    // V grooves on both long faces, centred on each hole (the wall in front of a hole is at least `wall` thick)
    for (i = [0 : n - 1]) {
        x = cx(i);
        for (f = [0, 1])
            translate([x, f * width, height / 2]) rotate([0, 0, 45]) cube([groove * 1.414, groove * 1.414, height - 2 * e - 5], center = true);
    }
}

module honeycomb() {
    pitch = hex_d + hex_gap;
    m = e + 2.5 + hex_d / 2;                       // pocket centres stay this far from every edge
    cols = floor((length - 2 * m - pitch / 2) / pitch) + 1;
    rows = floor((height - 2 * m) / (pitch * 0.866)) + 1;
    x0 = (length - ((cols - 1) * pitch + pitch / 2)) / 2;
    z0 = (height - (rows - 1) * pitch * 0.866) / 2;
    if (cols > 0 && rows > 0)
        for (r = [0 : rows - 1], c = [0 : cols - 1], f = [0, 1])
            translate([x0 + c * pitch + (r % 2) * pitch / 2, f * width, z0 + r * pitch * 0.866])
                rotate([90, 0, 0]) cylinder(d = hex_d, h = groove * 2, center = true, $fn = 6);
}

module body() {
    difference() {
        shell();
        for (i = [0 : n - 1])
            translate([cx(i), width / 2, base]) cylinder(d = hd(i), h = depth + 1, $fn = 48);
        if (style == "chamfered")
            for (i = [0 : n - 1])
                translate([cx(i), width / 2, height - 0.8]) cylinder(d1 = hd(i), d2 = hd(i) + 1.6, h = 0.81, $fn = 48);
        if (style == "ribbed") ribs();
        if (style == "honeycomb") honeycomb();
        for (i = [0 : n - 1])
            marker_pos(i) translate([0, 0, -0.01]) cylinder(d = marker_d, h = marker_depth + 0.01, $fn = 32);
    }
}

module markers() {
    for (i = [0 : n - 1]) marker_pos(i) cylinder(d = marker_d, h = marker_depth, $fn = 32);
}

if (part == "body") body();
else if (part == "markers") markers();
