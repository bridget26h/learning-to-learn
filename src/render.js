const COLOR_CODES = {
    red: '#d7263d',
    blue: '#1f6fd1',
    green: '#1b9e4b',
    yellow: '#e8b100'
};

// each pattern needs a different ID
let patternCounter = 0;

// draw the shape using SVG
function shapeTag(shape, fill, color) {
    const style = 'fill="' + fill + '" stroke="' + color +
        '" stroke-width="5" stroke-linejoin="round"';

    if (shape === 'circle') {
        return '<circle cx="50" cy="50" r="38" ' + style + ' />';
    }

    if (shape === 'square') {
        return '<rect x="14" y="14" width="72" height="72" ' + style + ' />';
    }

    if (shape === 'triangle') {
        return '<polygon points="50,10 91,86 9,86" ' + style + ' />';
    }

    if (shape === 'diamond') {
        return '<polygon points="50,7 93,50 50,93 7,50" ' + style + ' />';
    }
}

// turn object into SVG image
export function drawObject(object, size) {
    const color = COLOR_CODES[object.color];

    patternCounter++;
    const patternId = 'pattern' + patternCounter;

    let fill = '';
    let patternDefinition = '';

    if (object.pattern === 'solid') {
        fill = color;

    } else if (object.pattern === 'outline') {
        fill = 'white';

    } else if (object.pattern === 'striped') {
        // repeat diagonal stripes inside the shape
        patternDefinition =
            '<pattern id="' + patternId + '" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
            '<rect width="11" height="11" fill="white" />' +
            '<rect width="5.5" height="11" fill="' + color + '" />' +
            '</pattern>';

        fill = 'url(#' + patternId + ')';

    } else if (object.pattern === 'dotted') {
        // repeat small dots inside the shape
        patternDefinition =
            '<pattern id="' + patternId + '" width="12" height="12" patternUnits="userSpaceOnUse">' +
            '<rect width="12" height="12" fill="white" />' +
            '<circle cx="6" cy="6" r="3.2" fill="' + color + '" />' +
            '</pattern>';

        fill = 'url(#' + patternId + ')';
    }

    return (
        '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '">' +
        '<defs>' + patternDefinition + '</defs>' +
        shapeTag(object.shape, fill, color) +
        '</svg>'
    );
}
