/* 고른 종류를 주사위, 보관함, 굴리는 상자에 입힘 */
import {paintBins} from './bins.js';
import {setReflectedFloor} from './dice-material.js';
import {setDiceStyle} from './dice-mesh.js';
import {CLOTHS, DICE_STYLES, choiceOf} from './palette.js';
import {save, state} from './state.js';
import {setCloth} from './table.js';

const applyDice = () => {
  const style = choiceOf(DICE_STYLES, state.diceStyle);
  setDiceStyle(style);
  paintBins(style);
};
const applyCloth = () => {
  const cloth = choiceOf(CLOTHS, state.cloth);
  setCloth(cloth);
  setReflectedFloor(cloth.floor); // 반짝이는 주사위에 비침
  document.documentElement.style.setProperty('--felt', cloth.floor);
};
export const applyLook = () => {
  applyDice();
  applyCloth();
};
export const chooseDice = id => {
  if (id === state.diceStyle) return;
  state.diceStyle = id;
  applyDice();
  save();
};
export const chooseCloth = id => {
  if (id === state.cloth) return;
  state.cloth = id;
  applyCloth();
  save();
};
