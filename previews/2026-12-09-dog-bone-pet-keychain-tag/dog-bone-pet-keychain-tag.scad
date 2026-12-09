// AI-written OpenSCAD, checked by code only (one solid, on the bed, walls, overhang estimate). Not slicer-tested, not printed, not reviewed by a person yet. Price, buyer and cost are estimates, not market data.
// Parameters
tag_length = 60;
tag_width = 25;
tag_thickness = 4;
hole_diameter = 5;
paw_raised = 1;
$fn = 48;

module dog_bone() {
    union() {
        // Main body hull between ends
        hull() {
            translate([-tag_length/2 + tag_width/2, 0, 0])
                cylinder(h=tag_thickness, d=tag_width, center=true);
            translate([tag_length/2 - tag_width/2, 0, 0])
                cylinder(h=tag_thickness, d=tag_width, center=true);
        }
    }
}

module paw_print() {
    union() {
        // Main pad
        translate([0, -2, tag_thickness/2 + paw_raised/2])
            cylinder(h=paw_raised, d=6, center=true);
        // Toes
        translate([-3.5, 3, tag_thickness/2 + paw_raised/2])
            cylinder(h=paw_raised, d=2.5, center=true);
        translate([-1.2, 4.5, tag_thickness/2 + paw_raised/2])
            cylinder(h=paw_raised, d=2.5, center=true);
        translate([1.2, 4.5, tag_thickness/2 + paw_raised/2])
            cylinder(h=paw_raised, d=2.5, center=true);
        translate([3.5, 3, tag_thickness/2 + paw_raised/2])
            cylinder(h=paw_raised, d=2.5, center=true);
    }
}

// Render final object on z=0
translate([0, 0, tag_thickness/2])
difference() {
    union() {
        dog_bone();
        paw_print();
    }
    // Keychain hole near one end
    translate([-tag_length/2 + tag_width/2, 0, 0])
        cylinder(h=tag_thickness + 2, d=hole_diameter, center=true);
}
