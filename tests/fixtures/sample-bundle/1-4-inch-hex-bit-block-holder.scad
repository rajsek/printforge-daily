// Drill / hex bit holder block. One row of holes sized for each bit.
// Parts: "body" (main block) and "markers" (small inlay discs under each hole, optional second colour).
hole_diameters = [3, 4, 5, 6, 8]; // mm, bit shank diameters
wall = 3;                          // mm between holes and around the block
depth = 25;                        // mm, hole depth
base = 7;                          // mm, solid floor under the holes
clearance = 0.3;                   // mm added to every hole
part = "body";

marker_d = 3;
marker_depth = 0.8;
n = len(hole_diameters);
function hd(i) = hole_diameters[i] + clearance;
function xs(i) = i == 0 ? wall : xs(i - 1) + hd(i - 1) + wall;
length = xs(n - 1) + hd(n - 1) + wall;
width = max(hole_diameters) + clearance + 2 * wall;
height = base + depth;
function cx(i) = xs(i) + hd(i) / 2;

module marker_pos(i) {
    translate([cx(i), 0, base / 2]) rotate([-90, 0, 0]) children();
}

module body() {
    difference() {
        cube([length, width, height]);
        for (i = [0 : n - 1])
            translate([cx(i), width / 2, base]) cylinder(d = hd(i), h = depth + 1, $fn = 48);
        for (i = [0 : n - 1])
            marker_pos(i) translate([0, 0, -0.01]) cylinder(d = marker_d, h = marker_depth + 0.01, $fn = 32);
    }
}

module markers() {
    for (i = [0 : n - 1]) marker_pos(i) cylinder(d = marker_d, h = marker_depth, $fn = 32);
}

if (part == "body") body();
else if (part == "markers") markers();
