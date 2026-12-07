// Desk-edge clamp with cable slots. The 2D profile is extruded, so it prints flat with no overhangs.
desk_thickness = 25;   // mm
clamp_depth = 30;      // mm, how far the arms reach over the desk
width = 20;            // mm, extrusion length
cable_diameter = 6;    // mm
cable_count = 2;
t = 3;                 // mm arm and plate thickness
wall = 2.4;            // mm around cable slots
clearance_desk = 0.4;
clearance_cable = 0.4;
snap = 0.8;            // slot opening as a fraction of the cable diameter
part = "body";

g = desk_thickness + clearance_desk;
cd = cable_diameter + clearance_cable;
cell = cd + wall;
needed = cable_count * cell + wall;
span = g + 2 * t;
extra = max(0, needed - span);
blk_d = cd + 2 * wall;

module profile() {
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

if (part == "body") linear_extrude(height = width) profile();
