/**
 * 작은 트윈·타임라인 (게임 시간 기준, 배속 지원). 모든 연출은 Promise로 이어 붙인다.
 * cancelAll()은 진행 중 트윈을 버리고 기다리던 Promise를 즉시 해제(resolve)한다 → 다시 하기 때 안전.
 */

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  /** 쫀득한 탄성 (0→1, 넘쳤다 돌아옴) */
  outElastic: (t) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3.2)) + 1;
  },
};

export class Tweens {
  constructor() {
    this.list = [];
    this.now = 0;
  }

  /** { dur, delay, ease, from, to, update(v, t), done } → Promise */
  to(o) {
    return new Promise((resolve) => {
      this.list.push({
        start: this.now + (o.delay || 0),
        dur: Math.max(1e-4, o.dur ?? 0.3),
        ease: o.ease || ease.outCubic,
        update: o.update,
        resolve,
        tag: o.tag,
        begun: false,
        onStart: o.onStart,
      });
    });
  }

  wait(sec) {
    return this.to({ dur: sec, update: null });
  }

  /** tag가 같은 진행 중 트윈 취소(Promise는 해제) */
  cancel(tag) {
    this.list = this.list.filter((tw) => {
      if (tw.tag === tag) {
        tw.resolve();
        return false;
      }
      return true;
    });
  }

  cancelAll() {
    const l = this.list;
    this.list = [];
    for (const tw of l) tw.resolve();
  }

  update(dt) {
    this.now += dt;
    const keep = [];
    const finished = [];
    const snap = this.list;
    this.list = [];
    for (const tw of snap) {
      if (this.now < tw.start) {
        keep.push(tw);
        continue;
      }
      if (!tw.begun) {
        tw.begun = true;
        if (tw.onStart) tw.onStart();
      }
      const t = Math.min(1, (this.now - tw.start) / tw.dur);
      if (tw.update) tw.update(tw.ease(t), t);
      if (t >= 1) finished.push(tw);
      else keep.push(tw);
    }
    // update 콜백 안에서 새로 추가된 트윈(this.list)은 다음 프레임부터
    this.list = keep.concat(this.list);
    for (const tw of finished) tw.resolve();
  }
}
