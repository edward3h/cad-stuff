include <BOSL2/std.scad>
include <text_on_OpenSCAD/text_on.scad>
use <fonts/Underdog-Regular.ttf>
use <fonts/Caliban Angelus.ttf>
use <fonts/Deathwatch Font.ttf>
use <fonts/Deathwatch Font v2.ttf>
use <fonts/First Legion.ttf>
use <fonts/ComicNeue-Bold.ttf>
use <fonts/ConcertOne-Regular.ttf>
use <fonts/UnifrakturMaguntia_Regular.16.ttf>
use <fonts/Anton-Regular.ttf>

Text = "Your name";

// Show the name in capitals.
Uppercase = false;

Base_size = "25mm"; // [25mm, 28mm, 32mm, 40mm, 60mm vertical, 60x35 oval]

Font = "Underdog"; // [Anton, Caliban Angelus, Comic Neue, ConcertOne, Deathwatch Font, Deathwatch Font v2, First Legion, Underdog, UnifrakturMaguntia]

// Arc around base. When more than 90°, notches are added to show the 90° arc. Auto picks the smallest arc that fits the text at full height.
Arc = 90; // [0:Auto, 45:45°, 90:90°,120:120°,150:150°,180:180°]

// Resizes text to best fit.
Auto_text_size = true;

// Set the text size manually. Ignored if auto text size is used. Approximately in mm, but varies with font selected.
Text_size = 2.4; // .2

/* [Adjustments] */

// Adjust the horizontal position of the text, in mm.
Adjust_horizontal = 0; // .1

// Adjust the vertical position of the text, in mm.
Adjust_vertical = 0; // .1

/* [Hidden] */

firstview = $vpr == [55, 0, 25]; //Detect that we just started OpenScad
//Camera distance
$vpd = firstview ? 55 : $vpd;
//Camera translation 
$vpt = firstview ? [2.3, 4.5, -1] : $vpt;
//Camera rotation
$vpr = firstview ? [75, 0, 70] : $vpr;

// customizer label syntax doesn't work with font style syntax
final_font = Font == "Comic Neue" ? "Comic Neue:style=Bold" : Font;

// These fonts have no accented letters, so names lose their accents.
plain_fonts = ["Caliban Angelus", "Deathwatch Font", "Deathwatch Font v2", "First Legion"];

// Caliban Angelus draws symbols on these characters, so they are kept as typed.
symbol_chars = Font == "Caliban Angelus" ? "ÀÁÂÃÄÅÈÉÊË" : "";

accents = [
  ["A", "ÀÁÂÃÄÅĀĂĄ"], ["a", "àáâãäåāăą"],
  ["C", "ÇĆČ"], ["c", "çćč"],
  ["D", "Ď"], ["d", "ď"],
  ["E", "ÈÉÊËĒĖĘĚ"], ["e", "èéêëēėęě"],
  ["G", "Ğ"], ["g", "ğ"],
  ["I", "ÌÍÎÏĪĮİ"], ["i", "ìíîïīįı"],
  ["L", "ĹĽŁ"], ["l", "ĺľł"],
  ["N", "ÑŃŇ"], ["n", "ñńň"],
  ["O", "ÒÓÔÕÖØŌŐ"], ["o", "òóôõöøōő"],
  ["R", "ŔŘ"], ["r", "ŕř"],
  ["S", "ŚŞŠ"], ["s", "śşš"],
  ["T", "ŢŤ"], ["t", "ţť"],
  ["U", "ÙÚÛÜŪŮŰŲ"], ["u", "ùúûüūůűų"],
  ["Y", "ÝŸ"], ["y", "ýÿ"],
  ["Z", "ŹŻŽ"], ["z", "źżž"],
];

function contains(s, c) = len([for (x = s) if (x == c) x]) > 0;

function plain_char(c) =
  let(matches = [for (a = accents) if (contains(a[1], c)) a[0]])
  contains(symbol_chars, c) || len(matches) == 0 ? c : matches[0];

plain_text = len([for (f = plain_fonts) if (f == Font) f]) > 0
  ? str_join([for (c = Text) plain_char(c)])
  : Text;

// Capitals for a-z and the accented letters of western European languages.
// Anything else, including ß, stays as typed.
function upper_char(c) =
  let(n = ord(c))
  (n >= 97 && n <= 122) || (n >= 224 && n <= 254 && n != 247) ? chr(n - 32)
  : n == 255 ? chr(376)
  : c;

label = Uppercase
  ? str_join([for (c = plain_text) contains(symbol_chars, c) ? c : upper_char(c)])
  : plain_text;

plate_thickness = 1.4;

text_extrusion = 0.6;

// d is short for diameter
// base sizes. Assume that dtop is always smaller than dbottom

base_sizes = object([
  ["25mm", object(height=4, dtop=23, dbottom=24.6,stretch=1)],
  ["32mm", object(height=4.1, dtop=29, dbottom=31.9,stretch=1)],
  ["40mm", object(height=4, dtop=36.1, dbottom=39.1,stretch=1)],
  ["28mm", object(height=3.4, dtop=25.8, dbottom=28.1,stretch=1)],
  ["60mm vertical", object(height=4, dtop=59.5, dbottom=59.5,stretch=1)],
  ["60x35 oval", object(height=4.1,dtop=32,dbottom=34.4,stretch=58.8/34.4)],
]);
// 60x35 - top 32 - 56.4 bottom 34.4 - 58.8
base = base_sizes[Base_size];

// tiny value to avoid overlaps
epsilon = 0.01;
$fn = 128;

base_slope_bottom = (base.dbottom - base.dtop) / 2;
base_dhalf = (base.dtop + base.dbottom) / 2;

// margin is irrelevant when text is manually sized
margin = Auto_text_size ? [0.5, 0.5] : [0, 0];
// compute auto text size and position
// approximate using a flat surface
mm_per_degree = base_dhalf * internal_pi / 360;
// height use pythagoras for the slope side
surface_height = sqrt(base_slope_bottom * base_slope_bottom + base.height * base.height);
tm1 = textmetrics(font=final_font, size=1, text=label);
echo("tm1", tm1);
height_ratios = [
  (surface_height - margin.y * 2) / tm1.ascent,

  // allow descender to drop into the bottom margin, but it can't be bigger than the margin
  surface_height / (tm1.size.y + abs(tm1.descent) + epsilon),
];

// Auto arc: the smallest arc wide enough for the text at its full height (or its manual size).
arc_options = [45, 90, 120, 150, 180];
needed_width = (Auto_text_size ? min(height_ratios) : Text_size) * tm1.size.x + margin.x * 2;
fitting_arcs = [for (a = arc_options) if (a * mm_per_degree >= needed_width) a];
arc = Arc != 0 ? Arc : len(fitting_arcs) > 0 ? fitting_arcs[0] : 180;
echo("arc", arc);

surface = [
  // width uses the diameter halfway between top and bottom
  arc * mm_per_degree,
  surface_height,
];
echo("surface", surface);

ratios = concat([(surface.x - margin.x * 2) / tm1.size.x], height_ratios);

echo("ratios", ratios);
auto_size = min(ratios);

final_size = Auto_text_size ? auto_size : Text_size;
echo("final size", final_size);
text_surface = [
  final_size * tm1.size.x,
  final_size * tm1.size.y,
];

echo("descent ", final_size * tm1.descent);

horizontal_space_mm = (surface.x - text_surface.x) / 2;
horizontal_space_degree = (horizontal_space_mm + Adjust_horizontal) / mm_per_degree;
eastwest = horizontal_space_degree + ( (180 - arc) / 2);

updown = -(tm1.ascent * final_size) / 2 + Adjust_vertical;

xscale(base.stretch)
color("lightgrey") union() {
    difference() {
      zrot((180 - arc) / 2 - 90) diff() {
          pie_slice(height=base.height, ang=arc, d1=base.dbottom + plate_thickness, d2=base.dtop + plate_thickness);
          tag("remove") translate([-epsilon, -epsilon, -epsilon]) pie_slice(height=base.height + epsilon * 2, ang=arc, d1=base.dbottom, d2=base.dtop);
        }

      if (arc > 90) {
        zrot(-90) zrot_copies([45, -45])
            up(base.height + 0.5) xrot(-90) left(0.25) linear_extrude(base.dbottom) polygon([[0, 0], [0.5, 0], [0.5, 1], [0.25, 1.25], [0, 1]]);
      }
    }
    text_on_cylinder(
      label, size=final_size, font=final_font, extrusion_height=text_extrusion, eastwest=eastwest, updown=updown,
      [0, 0, 0], h=base.height, r1=(base.dbottom + plate_thickness) / 2, r2=(base.dtop + plate_thickness) / 2
    );
  }

// Echo camera variables on console
if ($preview) {
  echo("Camera distance: ", $vpd);
  echo("Camera translation vector: ", $vpt);
  echo("Camera rotation vector: ", $vpr);
}

// debug top and bottom margins
// if (margin.y > 0) {
// #cyl(height=margin.y,d=base.dbottom+1+plate_thickness,anchor=BOTTOM);
// up(base.height-margin.y) #cyl(height=margin.y,d=base.dbottom+1+plate_thickness,anchor=BOTTOM);
// }
