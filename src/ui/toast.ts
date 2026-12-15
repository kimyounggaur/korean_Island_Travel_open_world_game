/** 화면 위쪽 알림(#toast). 몇 초 뒤 저절로 사라진다. */
export class Toaster {
  private left = 0;

  constructor(private readonly el: HTMLElement) {}

  /** 지금 알림이 떠 있나 */
  get busy(): boolean {
    return this.left > 0;
  }

  /** 다른 알림이 떠 있지 않을 때만 보여 준다. 보여 줬으면 true */
  showIfIdle(msg: string, sec = 3.2): boolean {
    if (this.busy) return false;
    this.show(msg, sec);
    return true;
  }

  show(msg: string, sec = 3.2): void {
    this.el.textContent = msg;
    this.el.classList.add('on');
    this.left = sec;
  }

  /** 떠 있는 알림을 바로 거둔다 */
  clear(): void {
    this.left = 0;
    this.el.classList.remove('on');
  }

  /** 매 프레임 dt초를 알려 준다 */
  tick(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0) this.el.classList.remove('on');
  }
}
