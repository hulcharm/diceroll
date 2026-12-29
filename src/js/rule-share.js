/* 규칙을 텍스트로 주고받음. 첫 줄은 [이름], 그 아래는 규칙 내용 */
const HEADER = /^\s*[[［]\s*(.*?)\s*[\]］]\s*$/;

export const textOfRule = ({name, text}) => `[${name}]\n${text}`;

/* 받은 텍스트에서 첫 규칙을 읽음. [이름]이 없으면 name은 null이고 전체가 내용. count는 들어 있는 규칙 수 */
export const ruleFromText = received => {
  const lines = received.replace(/\r\n?/g, '\n').split('\n'), headers = lines.flatMap((line, i) => HEADER.test(line) ? [i] : []);
  if (!headers.length) return {name: null, text: received.trim(), count: 1};
  const [first, second = lines.length] = headers;
  return {name: lines[first].match(HEADER)[1], text: lines.slice(first + 1, second).join('\n').trim(), count: headers.length};
};

let lastCopied = ''; // 클립보드를 읽지 못하는 곳에서도 앱 안에서는 붙여넣을 수 있게 함

export const copyText = async text => {
  lastCopied = text;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
/* {text, isFromApp}. 읽을 수 없으면 text가 비어 있고, 사용자가 거절했으면 null */
export const readCopiedText = async () => {
  const askedAt = performance.now();
  try {
    return {text: await navigator.clipboard.readText()};
  } catch {
    if (performance.now() - askedAt > 250) return null; // 막힌 곳에서는 묻지 않고 바로 실패함
    return {text: lastCopied, isFromApp: true};
  }
};
