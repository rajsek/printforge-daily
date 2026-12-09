// AI-written OpenSCAD, checked by code only (one solid, on the bed, walls, overhang estimate). Not slicer-tested, not printed, not reviewed by a person yet. Price, buyer and cost are estimates, not market data.
/* Hexagonal Desk Pen Cup */

/* Dimensions */
outer_radius = 40; // distance from center to flat edge
height = 80;       // total height of the cup
wall_thickness = 3; // wall thickness

module hex_prism(r, h) {
    // approximate hexagon using cylinder with 6 facets
    cylinder(r=r, h=h, $fn=6);
}

module pen_cup() {
    difference() {
        // Outer hexagonal shape
        hex_prism(r=outer_radius, h=height);
        
        // Inner hollow cutout leaving a solid bottom
        translate([0, 0, wall_thickness])
            hex_prism(r=outer_radius - wall_thickness, h=height);
    }
}

// Render centered on Z=0
pen_cup();
