/* 규칙 적는 화면을 그림으로 옮김. 규칙을 지울 때 이 그림을 찢음 */
import {paperSize} from './paper.js';
import {drawGrid, drawTextOf, GRID} from './rule-book.js';
import {drawBadge, sketchDice} from './score.js';
import {$, createCanvas, pixelRatio} from './util.js';

const INK = '#2c3c70';

/* record는 '현재 굴림 결과'에 보이던 것 */
export const paintEditorPage = record => {
  const nameField = $('rule-name'), textField = $('rule-text');
  const size = paperSize($('rule-book')), [canvas, c] = createCanvas(size.width, size.height, Math.min(2, pixelRatio()));
  const origin = $('rule-book').querySelector('.grid').getBoundingClientRect(), {fontFamily} = getComputedStyle(nameField);
  const boxOf = node => {
    const {left, top, width, height} = node.getBoundingClientRect();
    return {x: left - origin.left, y: top - origin.top, width, height};
  };
  c.fillStyle = '#fbfaf3';
  c.fillRect(0, 0, size.width, size.height);
  drawGrid(c, size, 'rgba(120,150,190,.15)');

  const name = boxOf(nameField);
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.font = `700 17px ${fontFamily}`;
  c.fillText(nameField.value, name.x + name.width / 2, name.y + name.height / 2 + 6);
  c.fillRect(name.x, name.y + name.height - 1.6, name.width, 1.6);

  const text = boxOf(textField);
  c.fillStyle = '#2a201d';
  c.textAlign = 'left';
  c.font = `400 16px ${fontFamily}`;
  wrapText(c, textField.value, text.width - 12).forEach((line, i) => c.fillText(line, text.x + 6, text.y + 18.5 + GRID * i));

  const preview = boxOf($('preview'));
  c.strokeStyle = 'rgba(44,60,112,.45)';
  c.lineWidth = 1.4;
  c.setLineDash([4, 3]);
  c.beginPath();
  c.moveTo(preview.x, preview.y + 0.7);
  c.lineTo(preview.x + preview.width, preview.y + 0.7);
  c.stroke();
  c.setLineDash([]);
  for (const node of [$('preview-title'), ...$('preview-dice').querySelectorAll('.output')]) {
    drawTextOf(node, c, origin, style => style.color);
  }
  c.fillStyle = c.strokeStyle = INK;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  const drawings = $('preview-dice').querySelectorAll('svg');
  sketchDice(record, 1).forEach((die, i) => {
    const {x, y, width} = boxOf(drawings[i]);
    drawBadge(c, die, x, y + width * 21.5 / 40 + width / 2 - 39, width);
  });
  return canvas;
};
const wrapText = (c, text, width) => text.split('\n').flatMap(line => {
  const lines = [''];
  for (const word of line.split(/(?<= )/)) {
    const last = lines.length - 1;
    if (lines[last] && c.measureText((lines[last] + word).trimEnd()).width > width) lines.push(word);
    else lines[last] += word;
  }
  return lines;
});
