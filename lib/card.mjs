import { deflateSync } from 'node:zlib';

const WIDTH = 1200;
const HEIGHT = 630;

// Original bitmap lettering. Each pair of hex digits is one five-pixel row.
const letters = {
  A:'0e11111f111111', B:'1e11111e11111e', C:'0f10101010100f', D:'1e11111111111e',
  E:'1f10101e10101f', F:'1f10101e101010', G:'0f10101711110f', H:'1111111f111111',
  I:'1f04040404041f', J:'0702020212120c', K:'11121418141211', L:'1010101010101f',
  M:'111b1515111111', N:'11191915131311', O:'0e11111111110e', P:'1e11111e101010',
  Q:'0e11111115120d', R:'1e11111e141211', S:'0f10100e01011e', T:'1f040404040404',
  U:'1111111111110e', V:'11111111110a04', W:'1111111515150a', X:'11110a040a1111',
  Y:'11110a04040404', Z:'1f01020408101f',
  a:'00000e010f110f', b:'1010161911111e', c:'00000f1010100f', d:'01010d1311110f',
  e:'00000e111f100e', f:'0609081e080808', g:'00000f11110f010e', h:'10101619111111',
  i:'04000c0404040e', j:'020006020202120c', k:'10101214181412', l:'0c04040404040e',
  m:'00001a15151515', n:'00001619111111', o:'00000e1111110e', p:'00001e11111e1010',
  q:'00000f11110f0101', r:'00001619101010', s:'00000f100e011e', t:'08081e08080906',
  u:'0000111111130d', v:'00001111110a04', w:'0000111115150a', x:'0000110a040a11',
  y:'00001111110f010e', z:'00001f0204081f',
  0:'0e11131519110e', 1:'040c040404040e', 2:'0e11010204081f', 3:'1e01010601011e',
  4:'02060a121f0202', 5:'1f10101e01011e', 6:'0e10101e11110e', 7:'1f010204080808',
  8:'0e11110e11110e', 9:'0e11110f01010e',
  '!':'04040404040004', '"':'0a0a0a00000000', '#':'0a1f0a0a1f0a00', '$':'040f140e051e04',
  '%':'191a0204080b13', '&':'0c12140c15120d', "'":'04040800000000', '(':'02040808080402',
  ')':'08040202020408', '*':'00150e1f0e1500', '+':'0004041f040400', ',':'0000000000040408',
  '-':'0000001f000000', '.':'00000000000004', '/':'01010204081010', ':':'00000400000400',
  ';':'0000040000040408', '<':'02040810080402', '=':'00001f001f0000', '>':'08040201020408',
  '?':'0e110102040004', '@':'0e11171517100e', '[':'0e08080808080e', '\\':'10100804020101',
  ']':'0e02020202020e', '^':'040a1100000000', '_':'0000000000001f', '`':'08040200000000',
  '{':'03040408040403', '|':'04040404040404', '}':'18040402040418', '~':'00000916000000',
  ' ':'', '…':'00000000000015', '‘':'02040400000000', '’':'04040200000000',
  '“':'0a141400000000', '”':'0a0a0500000000', '–':'0000000e000000', '—':'0000001f000000',
  '·':'00000004000000',
};

const glyphs = new Map(Object.entries(letters).map(([letter, pattern]) => [
  letter, (pattern.match(/../g) || []).map(row => Number.parseInt(row, 16)),
]));

function printable(value) {
  return Array.from(String(value), ch => {
    if (glyphs.has(ch)) return ch;
    if (ch === '\t') return '\\t';
    if (ch === '\n') return '\\n';
    if (ch === '\r') return '\\r';
    return '\\u{' + ch.codePointAt(0).toString(16).toUpperCase() + '}';
  }).join('');
}

function wrapText(source, width, lineLimit) {
  let rest = source;
  const lines = [];
  while (rest.length && lines.length < lineLimit) {
    if (rest.length <= width) { lines.push(rest); break; }
    if (lines.length === lineLimit - 1) {
      lines.push(rest.slice(0, width - 1).trimEnd() + '…');
      break;
    }
    const space = rest.lastIndexOf(' ', width);
    const cut = space > width / 2 ? space : width;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return lines;
}

function shorten(text, width) {
  if (text.length <= width) return text;
  const head = Math.floor((width - 1) / 2);
  return text.slice(0, head) + '…' + text.slice(-(width - head - 1));
}

const colors = {
  paper:[255,244,204], pale:[255,249,227], ink:[51,40,42], shadow:[196,138,113],
  coral:[239,115,91], darkCoral:[152,63,55], blush:[255,184,158], butter:[245,202,109],
  gold:[238,162,72], rose:[220,115,105], mint:[122,178,156], pine:[53,98,87],
};

function canvas() {
  const pixels = Buffer.allocUnsafe(WIDTH * HEIGHT * 3);
  function rect(x, y, w, h, color) {
    const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(WIDTH, Math.floor(x + w));
    const y0 = Math.max(0, Math.floor(y)), y1 = Math.min(HEIGHT, Math.floor(y + h));
    for (let row = y0; row < y1; row++) {
      let at = (row * WIDTH + x0) * 3;
      for (let col = x0; col < x1; col++) {
        pixels[at++] = color[0];
        pixels[at++] = color[1];
        pixels[at++] = color[2];
      }
    }
  }

  function text(value, x, y, scale, color, tracking = scale) {
    let cursor = x;
    for (const ch of value) {
      const rows = glyphs.get(ch);
      for (let row = 0; row < rows.length; row++) {
        for (let col = 0; col < 5; col++) {
          if (rows[row] & (16 >> col)) rect(cursor + col * scale, y + row * scale, scale, scale, color);
        }
      }
      cursor += scale * 5 + tracking;
    }
  }
  return {pixels, rect, text};
}

function drawCake({rect}, originX, originY) {
  const unit = 4;
  const {ink, coral, blush, darkCoral, mint, pine, gold, butter, pale, rose, shadow} = colors;
  const box = (x,y,w,h,color) => rect(originX + x * unit, originY + y * unit, w * unit, h * unit, color);
  function oval(x, y, rx, ry, color) {
    for (let j = -ry; j <= ry; j++) {
      const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2)));
      box(x - half,y + j,half * 2 + 1,1,color);
    }
  }
  function star(x,y,color) {
    box(x+2,y,1,5,color);
    box(x,y+2,5,1,color);
  }
  for (const [x,y,c] of [[6,12,coral],[69,4,mint],[81,29,gold],[0,42,mint],[59,9,gold]]) star(x,y,c);
  for (const [x,y,c] of [[15,3,mint],[2,27,gold],[76,16,coral],[65,56,coral],[10,46,coral]]) {
    box(x,y,2,1,c); box(x+1,y+1,2,1,c);
  }
  // Pedestal and plate, with a hard offset print shadow.
  oval(42,64,30,3,shadow);
  box(33,56,16,6,ink); box(35,56,12,6,mint); box(35,57,3,4,pale);
  oval(41,63,14,3,ink); oval(41,62,12,2,mint);
  oval(41,54,34,5,ink); oval(41,53,33,4,mint); oval(41,52,29,3,pale);
  // Layers are elliptical so the sponge reads as a round cake at a glance.
  box(15,29,53,22,ink); oval(41,51,26,4,ink);
  box(17,29,49,22,butter); oval(41,50,24,3,butter);
  box(17,41,49,2,gold); oval(41,42,24,3,rose);
  box(17,42,49,1,rose); oval(41,43,24,1,blush);
  for (const [x,y] of [[21,37],[29,48],[53,47],[61,38],[46,39],[36,36]]) box(x,y,2,1,gold);
  oval(41,30,26,6,darkCoral); box(15,29,53,3,darkCoral);
  for (const [x,w,d] of [[16,5,3],[21,5,8],[27,6,5],[33,7,4],[40,6,8],[47,6,5],[54,7,3],[61,5,7]]) {
    box(x,30,w,d,darkCoral); box(x,29,w,d,blush);
    box(x+1,29,w-2,d+1,blush);
  }
  oval(41,28,26,5,ink); oval(41,28,25,4,blush); oval(40,27,21,3,pale);
  for (const [x,y,c] of [[21,27,coral],[32,29,mint],[55,27,gold],[46,30,coral],[58,28,rose],[24,29,gold]]) box(x,y,2,1,c);
  for (const [x,base,body] of [[27,27,mint],[41,25,coral],[53,28,gold]]) {
    box(x-1,base-12,5,13,ink); box(x,base-11,3,11,body);
    for (const y of [base-10,base-6,base-2]) { box(x,y,2,1,pale); box(x+1,y-1,2,1,pale); }
    box(x+1,base-14,1,3,ink); box(x,base-20,3,5,gold); box(x-1,base-18,5,3,coral);
    box(x+1,base-23,1,6,gold); box(x+1,base-19,2,4,butter);
  }
}

const crcTable = Uint32Array.from({length:256}, (_, i) => {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc >>> 0;
});

function uint32(value) {
  const word = Buffer.alloc(4);
  word.writeUInt32BE(value >>> 0);
  return word;
}

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name, 'ascii'), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return Buffer.concat([uint32(data.length), body, uint32(crc ^ 0xffffffff)]);
}

function encodePng(pixels) {
  const stride = WIDTH * 3;
  const scanlines = Buffer.alloc((stride + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    pixels.copy(scanlines, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.concat([uint32(WIDTH), uint32(HEIGHT), Buffer.from([8,2,0,0,0])]);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR',header),
    chunk('IDAT',deflateSync(scanlines)), chunk('IEND',Buffer.alloc(0))]);
}

export function renderCard({repository, path, line, comment, anniversaryLabel, committedDate, commit}) {
  const surface = canvas();
  const {rect,text} = surface;
  const {paper,pale,ink,coral,darkCoral,mint,pine} = colors;
  rect(0,0,WIDTH,HEIGHT,paper);
  // An inset frame with cropped corners and two-color stationery along the spine.
  rect(20,16,WIDTH - 40,3,ink); rect(20,611,WIDTH - 40,3,ink);
  rect(16,20,3,590,ink); rect(1181,20,3,590,ink);
  for (let y = 25; y < 606; y += 28) {
    rect(23,y,6,12,coral); rect(23,y+14,6,10,mint);
  }
  text('TEMPORARY FOREVER',60,47,4,ink,3);
  text('GIT BIRTHDAY POST',864,53,2,darkCoral,3);
  rect(61,95,1074,2,ink);

  const heading = printable(anniversaryLabel).toUpperCase();
  const headingLines = wrapText(heading, 12, 2);
  const maxLen = Math.max(1, ...headingLines.map(s => s.length));
  const scale = Math.min(12, Math.floor(684 / (maxLen * 6)));
  const firstY = headingLines.length === 1 ? 210 : 151;
  for (const [i,part] of headingLines.entries()) {
    text(part,65,firstY+i*101+4,scale,colors.blush);
    text(part,61,firstY+i*101,scale,ink);
  }
  drawCake(surface, 796, 106);

  rect(65,391,1070,116,ink); rect(61,386,1070,116,ink);
  rect(64,389,1064,110,pale); rect(64,389,8,110,coral);
  const quote = '“' + printable(comment) + '”';
  const quoteLines = wrapText(quote, 56, 3);
  const quoteStart = 444 - Math.floor(((quoteLines.length - 1) * 31 + 23) / 2);
  for (const [i,part] of quoteLines.entries()) text(part,91,quoteStart+i*31,3,ink);

  const location = shorten(printable(path), 76) + ':' + printable(line);
  text(shorten(location,84),61,532,2,ink);
  text('REPO  ' + shorten(printable(repository), 37),61,570,2,pine);
  const stamp = printable(committedDate) + '  /  ' + printable(String(commit).slice(0,7));
  const date = 'LAST TOUCHED  ' + stamp;
  text(date,1131-date.length*12,570,2,pine);
  return encodePng(surface.pixels);
}
