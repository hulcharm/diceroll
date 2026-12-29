/* 고를 수 있는 주사위와 굴리는 상자의 색. id는 저장에 쓰이므로 바꾸지 않음 */
export const DICE_COLORS = [
  {id: 'ivory', body: '#f4e7d2', ink: '#5e1420'},
  {id: 'white', body: '#f8f8f5', ink: '#1f2430'},
  {id: 'sky', body: '#b4d9ea', ink: '#14365a'},
  {id: 'jade', body: '#a3d6b9', ink: '#0f3d2a'},
  {id: 'amber', body: '#f2bd4b', ink: '#4a2405'},
  {id: 'rose', body: '#f3b6bf', ink: '#6b1330'},
  {id: 'lavender', body: '#cdc0ee', ink: '#321d68'},
  {id: 'black', body: '#26262c', ink: '#ecc765'},
];
export const FELT_COLORS = [ // side와 rim은 상자 벽의 옆면과 윗면
  {id: 'burgundy', floor: '#7d2230', side: '#57141f', rim: '#5e1824'},
  {id: 'green', floor: '#1f6144', side: '#123f2c', rim: '#164a34'},
  {id: 'navy', floor: '#28467a', side: '#182e55', rim: '#1d3660'},
  {id: 'gray', floor: '#5b6068', side: '#3a3e44', rim: '#44484f'},
  {id: 'purple', floor: '#56376f', side: '#38224b', rim: '#422959'},
  {id: 'sand', floor: '#c2aa7f', side: '#8b7450', rim: '#9c845d'},
];
export const colorOf = (colors, id) => colors.find(color => color.id === id) || colors[0];
