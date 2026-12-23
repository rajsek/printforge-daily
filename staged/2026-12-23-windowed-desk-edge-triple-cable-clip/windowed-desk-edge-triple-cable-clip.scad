// Desk-edge clamp with cable slots. The 2D profile is extruded, so it prints standing on its profile with no overhangs.
// Styles: plain, rounded (outer corners rounded), ribbed (grip ribs on the outside of both arms), windowed (hex windows through the arms).
// Written for OpenSCAD 2021.01 (what MakerWorld runs): no newer-only features.
// @params-begin (generated from schema.json by `npm run customizer`, do not edit by hand)

/* [Fit to your desk] */
// Desk top thickness (mm)
desk_thickness = 18; // [12:0.5:50]
// How far the arms reach over the desk (mm)
clamp_depth = 25; // [20:1:50]
// Extra gap added to the desk thickness (mm)
clearance_desk = 0.4; // [0.2:0.05:0.8]

/* [Clip] */
// Clip width (mm)
width = 24; // [12:1:40]
// Arm and back plate thickness (mm)
arm_thickness = 3.2; // [2.4:0.2:5]

/* [Cables] */
// Cable diameter (mm)
cable_diameter = 5; // [3:0.5:10]
// Number of cable slots
cable_count = 3; // [1:1:4]
// Extra room added to each cable slot (mm)
clearance_cable = 0.4; // [0.2:0.05:0.8]

/* [Look] */
// Decorative style
style = "windowed"; // [plain, rounded, ribbed, windowed]

/* [Hidden] */
part = "body";
// @params-end

t = arm_thickness;
wall = 2.4;            // mm around cable slots
snap = 0.8;            // slot opening as a fraction of the cable diameter
round_r = 1.0;         // corner radius for the rounded style
rib_r = 0.6;           // grip rib radius
rib_pitch = 4;         // grip rib spacing

g = desk_thickness + clearance_desk;
cd = cable_diameter + clearance_cable;
cell = cd + wall;
needed = cable_count * cell + wall;
span = g + 2 * t;
extra = max(0, needed - span);
blk_d = cd + 2 * wall;

module base_profile() {
    union() {
        translate([0, -t - extra]) square([t, span + extra]);
        translate([0, g]) square([clamp_depth, t]);
        translate([0, -t]) square([clamp_depth, t]);
        difference() {
            translate([-blk_d, -t - extra]) square([blk_d + 0.01, span + extra]);
            for (i = [0 : cable_count - 1]) {
                cy = -t - extra + wall + cd / 2 + i * cell;
                translate([-blk_d / 2, cy]) circle(d = cd, $fn = 48);
                translate([-blk_d - 1, cy - cable_diameter * snap / 2]) square([blk_d / 2 + 1, cable_diameter * snap]);
            }
        }
    }
}

module profile() {
    if (style == "rounded") offset(r = round_r, $fn = 24) offset(delta = -round_r) base_profile();
    else if (style == "ribbed") {
        base_profile();
        for (x = [t + 3 : rib_pitch : clamp_depth - 3]) {
            translate([x, g + t]) circle(r = rib_r, $fn = 16);
            translate([x, -t]) circle(r = rib_r, $fn = 16);
        }
    } else base_profile();
}

module windows() {
    // hex windows through both arms, away from the back plate, leaving at least 2 mm of material around each
    dh = min(width - 6, 8);
    pitch = dh + 2.4;
    x_start = t + 3 + dh / 2;
    cnt = max(0, floor((clamp_depth - 2.5 - dh / 2 - x_start) / pitch) + 1);
    for (k = [0 : cnt - 1])
        translate([x_start + k * pitch, -t - 1, width / 2]) rotate([-90, 0, 0]) cylinder(d = dh, h = span + 2, $fn = 6);
}

module body() {
    difference() {
        linear_extrude(height = width) profile();
        if (style == "windowed") windows();
    }
}

if (part == "body") body();
