import type { Game } from '../game.js';
import { MACHINES } from '../data/catalog.js';
import { button, image } from './panels.js';

export class WorkshopPurchase {
  private readonly dialog = document.createElement('dialog');
  private quote?: { id: number; price: number; openedBy?: MouseEvent };
  get openQuote(){return this.dialog.open;}

  constructor(parent: HTMLElement, private readonly game: Game) {
    this.dialog.className = 'panel workshop-purchase';
    this.dialog.setAttribute('aria-labelledby', 'purchase-title');
    this.dialog.setAttribute('aria-describedby', 'purchase-details');
    parent.append(this.dialog);
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.cancel();
    });
    this.dialog.addEventListener('click', event => {
      event.stopPropagation();
      const control = (event.target as Element).closest<HTMLButtonElement>('button');
      if (control?.dataset.action === 'cancel-machine') this.cancel();
      if (control?.dataset.action === 'confirm-machine' && !control.disabled) this.confirm(event);
    });
  }

  open(id: number, openedBy?: MouseEvent) {
    const farm = this.game.farm;
    if (this.quote || this.game.panel !== 'tech' || !farm.canEquip(id)) return;
    const price = farm.machinePrice(id);
    this.quote = { id, price, openedBy };
    this.dialog.innerHTML = `<header><h2 id="purchase-title">购买设备</h2></header>
      <div class="panel-body"><div class="item-hero" id="purchase-details">${image(this.game, 'machine', id)}
        <div><h3>${MACHINES[id].name}</h3><p>消耗 <strong>${price} 星元</strong></p></div>
      </div><p class="purchase-balance"></p><p class="purchase-status" role="status" hidden></p>
      <div class="actions">${button('取消', 'cancel-machine')}${button('确认购买', 'confirm-machine', 'primary')}</div></div>`;
    this.update();
    this.dialog.showModal();
    this.dialog.querySelector<HTMLButtonElement>('[data-action="cancel-machine"]')!.focus();
  }

  cancel(): boolean {
    if (!this.quote) return false;
    const id = this.quote.id;
    this.quote = undefined;
    this.dialog.close();
    const opener = this.dialog.parentElement?.querySelector<HTMLButtonElement>(`[data-action="buy-machine-${id}"]`);
    if (opener && !opener.disabled) opener.focus({ preventScroll: true });
    return true;
  }

  private unavailable(id: number, price: number): string {
    const farm = this.game.farm;
    if (farm.machineCount(id) >= MACHINES[id].limit) return '已达到购买上限。';
    if (farm.machinePrice(id) !== price) return '价格已更新，请返回工坊重新选择。';
    return farm.machineUnlockHint(id) || (farm.state.starCredits < price ? '星元不足。' : '');
  }

  update() {
    if (!this.quote) return;
    const { id, price } = this.quote;
    const balance = this.dialog.querySelector<HTMLElement>('.purchase-balance')!;
    const text = '现有 ' + this.game.farm.state.starCredits + ' 星元';
    if (balance.textContent !== text) balance.textContent = text;
    const reason = this.unavailable(id, price);
    const status = this.dialog.querySelector<HTMLElement>('.purchase-status')!;
    if (status.textContent !== reason) status.textContent = reason;
    status.hidden = !reason;
    this.dialog.querySelector<HTMLButtonElement>('[data-action="confirm-machine"]')!.disabled = !!reason;
  }

  private confirm(event: MouseEvent) {
    if (!this.quote || this.game.panel !== 'tech') return;
    const { id, price, openedBy } = this.quote;
    // A second tap on a shop card can land on the button that just appeared above it.
    if (openedBy?.detail && event.detail && event.timeStamp - openedBy.timeStamp < 450
      && Math.hypot(event.clientX - openedBy.clientX, event.clientY - openedBy.clientY) < 12) return;
    if (this.unavailable(id, price) || !this.game.farm.equip(id)) {
      this.update();
      return;
    }
    this.cancel();
    this.game.sound.play('purchase');
    this.game.save();
    this.game.tell(MACHINES[id].name + '已购入。');
  }
}
