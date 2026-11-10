// Status cube for Warhammer: Age of Darkness (Horus Heresy).
// A chamfered cube with one status word on each of four sides.
//
// Requires BOSL2 and OpenSCAD with textmetrics (the 2026.x AppImage has it
// enabled; older builds need --enable=textmetrics):
//   openscad -o status_cube.stl status_cubes.scad

include <BOSL2/std.scad>

// Words, in order: front (-Y), right (+X), back (+Y), left (-X).
WORDS = ["Routed", "Pinned", "Suppressed", "Stunned"];

cube_size = 20;      // edge length, mm
chamfer = 2;         // edge/corner chamfer, mm
text_depth = 0.8;    // depth of engraving (or height of embossing), mm
text_size = 6;       // preferred cap size, mm; shrunk to fit long words
text_margin = 1;     // clear space left each side of a word on the flat face, mm
emboss = false;      // false = engraved (recessed) text, true = raised text
font = "Liberation Sans:style=Bold";

// Words run diagonally (rising left to right) across the flat part of
// the face, which lets them be larger. A w x h box rotated 45 degrees
// fits in a square of side L when (w + h) / sqrt(2) <= L.
text_angle = 45;

// Side of the flat (un-chamfered) square on each face, less the margins.
flat_side = cube_size - 2 * chamfer - 2 * text_margin;

// Shrinks the size for words too big for the diagonal of the flat square.
function fitted_size(word) =
    let (m = textmetrics(word, size = text_size, font = font),
         extent = m.size[0] + m.size[1],
         avail = flat_side * sqrt(2))
    extent > avail ? text_size * avail / extent : text_size;

// Word as 2D, centred on the origin and rotated onto the diagonal.
module word_2d(word) {
    rotate(text_angle)
        text(word, size = fitted_size(word), font = font, halign = "center", valign = "center");
}

// Word on the face whose outward normal is -Y rotated about Z by angle.
// Engraved text is cut text_depth into the face (with a small overshoot
// outside so the difference is clean); embossed text stands proud of it.
module word_on_face(word, angle) {
    h = text_depth + 0.01;
    rotate([0, 0, angle])
        translate([0, -cube_size / 2 + (emboss ? 0.01 : -0.01), 0])
            rotate([90, 0, 0])
                mirror([0, 0, emboss ? 0 : 1])
                    linear_extrude(height = h)
                        word_2d(word);
}

module status_cube() {
    // Face angles: -Y front, +X right, +Y back, -X left (outward normal
    // starts as -Y; angle rotates it anticlockwise from above).
    angles = [0, 90, 180, 270];
    if (emboss) {
        union() {
            cuboid(cube_size, chamfer = chamfer);
            for (i = [0:3]) word_on_face(WORDS[i], angles[i]);
        }
    } else {
        difference() {
            cuboid(cube_size, chamfer = chamfer);
            for (i = [0:3]) word_on_face(WORDS[i], angles[i]);
        }
    }
}

status_cube();
