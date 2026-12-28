/* 화면 위쪽에 뜨는 것: 굴린 결과를 적은 종이와, 기록되지 않는 알림 */
import {showScore} from './score.js';
import {$, app} from './util.js';

export const status = {
  idleText: () => '', // 아무 일도 없을 때 보일 말
};
let flashTimer = 0, resultWasShown = false;

export const isResultShown = () => $('result').classList.contains('down');
const slideResult = shown => $('result').classList.toggle('down', shown);
export const hideResult = () => slideResult(false);

export const showAlert = text => {
  hideResult();
  $('alert').hidden = !text;
  $('alert-text').textContent = text;
};
export const showResult = (record, number) => {
  showAlert('');
  const count = record.dice.length;
  showScore($('result-dice'), record, {number, size: count <= 6 ? 41 : count <= 12 ? 36 : 31});
  slideResult(true);
};

/* 메뉴가 열려 있어도 잠깐 보이는 알림. 가려진 결과는 끝나면 되돌림 */
export const flashAlert = text => {
  resultWasShown = isResultShown() || resultWasShown && app.classList.contains('flashing');
  showAlert(text);
  app.classList.add('flashing');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    app.classList.remove('flashing');
    if ($('alert-text').textContent !== text) return;
    showAlert(resultWasShown ? '' : status.idleText());
    if (resultWasShown) slideResult(true);
  }, text.length > 30 ? 5500 : 2800);
};
