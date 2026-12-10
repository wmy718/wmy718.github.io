const {marked} = require('marked');
const modulePattern = /<!-- editable-module:([^>]+) -->([\s\S]*?)<!-- \/editable-module -->/g;
function compose(body, entry) {
 if (!entry || typeof entry.markdown !== 'string') return body;
 const blocks = new Map([...body.matchAll(modulePattern)].map(match => [match[1], match[0]]));
 const pieces = entry.markdown.split(/^\{\{([^{}\r\n]+)\}\}[ \t]*\r?$/gm);
 const rendered = pieces.map((piece,i) => i%2 ? blocks.get(piece) || '' : marked.parse(piece)).join('');
 return rendered || body;
}
module.exports = {compose};
