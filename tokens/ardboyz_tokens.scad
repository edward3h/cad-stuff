// Token set for icons/ardboyz_logo.svg, built on token_generator.scad.
//
// Render/export the whole sheet:
//   openscad --enable=textmetrics -o all_tokens.stl ardboyz_tokens.scad
//
// Render/export a single token by index (0-based, see TOKENS below):
//   openscad --enable=textmetrics -o token_0.stl -D TOKEN_INDEX=0 ardboyz_tokens.scad

include <token_generator.scad>

// [center_lines, rim_text, icon_name]
TOKENS = [
    [[], "Arvard Ardboyz", "ardboyz_logo"],
];

// Set via -D TOKEN_INDEX=N on the command line to isolate a single token
// for export; leave undef to render the full grid.
TOKEN_INDEX = undef;

module token_from_def(def) {
    center_lines = def[0];
    rim_text = def[1];
    icon_name = def[2];
    color(c = "#CCCCCC") token(center_lines = center_lines, rim_text = rim_text, icon_name = icon_name,
          icon_height = 32, icon_y_frac = 0, emboss_height = 0.8, icon_emboss_height = 0.8, emboss=true);
}

if (TOKEN_INDEX != undef) {
    token_from_def(TOKENS[TOKEN_INDEX]);
} else {
    cols = 4;
    spacing = 40;
    for (i = [0:len(TOKENS)-1])
        translate([(i % cols) * spacing, -floor(i / cols) * spacing, 0])
            token_from_def(TOKENS[i]);
}
