/* 고른 색을 주사위, 보관함, 굴리는 상자에 입힘 */
import {paintBins} from './bins.js';
import {setDiceColor} from './dice-mesh.js';
import {DICE_COLORS, FELT_COLORS, colorOf} from './palette.js';
import {save, state} from './state.js';
import {setFeltColor} from './table.js';

const applyDice = () => {
  const color = colorOf(DICE_COLORS, state.diceColor);
  setDiceColor(color);
  paintBins(color);
};
const applyFelt = () => {
  const color = colorOf(FELT_COLORS, state.feltColor);
  setFeltColor(color);
  document.documentElement.style.setProperty('--felt', color.floor);
};
export const applyLook = () => {
  applyDice();
  applyFelt();
};
export const chooseDiceColor = id => {
  if (id === state.diceColor) return;
  state.diceColor = id;
  applyDice();
  save();
};
export const chooseFeltColor = id => {
  if (id === state.feltColor) return;
  state.feltColor = id;
  applyFelt();
  save();
};
