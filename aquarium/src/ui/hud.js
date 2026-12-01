// 操作と設定: 3d-gallery 共通の Stage UI(docs/design/stage-ui.md)に、水槽の項目を渡す。
// 右下に「餌やり」、左下の歯車に 水槽(淡水/海水)・時間帯・画質。値と文言は data/tanks.json の ui。
import { createStageUI } from '../../../common/stage-ui.js';

export function createHud({ tanks, tank, controls, onFeed, onTime, onQuality, onTank }) {
  const U = tanks.ui;
  const TIER = { low: '低', medium: '中', high: '高' };
  const ui = createStageUI({
    title: tank.title, en: U.en, accent: U.accent, back: '../',
    intro: { ...U.intro, seconds: U.introSeconds }, idleSeconds: U.idleSeconds,
    actions: [{ id: 'feed', label: '餌やり', icon: 'food', primary: true, title: '餌やり (F)', onClick: () => feed() }],
    sections: [
      { en: 'Scene', items: [
        { id: 'tank', label: '水槽', en: 'Tank', options: tanks.tanks.map((t) => t.label), value: tanks.tanks.indexOf(tank), onChange: (i) => onTank(tanks.tanks[i].id) },
        { id: 'time', label: '時間帯', en: 'Light', options: U.times.map((t) => t.label), value: 0, onChange: (i) => onTime(U.times[i].id) },
      ] },
      { en: 'Display', items: [
        { id: 'quality', label: '画質', en: 'Quality', options: U.qualities.map((q) => q.label), value: 0, onChange: (i) => onQuality(U.qualities[i].id) },
      ] },
    ],
  });
  controls.addEventListener('start', () => ui.dragStart());
  controls.addEventListener('end', () => ui.dragEnd());

  const feedBtn = ui.action('feed');
  const feed = () => {
    onFeed();
    feedBtn.classList.remove('pulse');
    void feedBtn.offsetWidth;
    feedBtn.classList.add('pulse');
  };

  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'f' || e.key === 'F') feed();
    if (e.key === '1') onTime('morning');
    if (e.key === '2') onTime('day');
    if (e.key === '3') onTime('night');
  });

  return {
    ui,
    setTank(id) { ui.set('tank', tanks.tanks.findIndex((t) => t.id === id)); },
    setTime(name) { ui.set('time', U.times.findIndex((t) => t.id === name)); },
    setQuality(mode, tier) {
      ui.set('quality', U.qualities.findIndex((q) => q.id === mode));
      ui.note('quality', mode === 'auto' && TIER[tier] ? '今は ' + TIER[tier] : '');
    },
  };
}
