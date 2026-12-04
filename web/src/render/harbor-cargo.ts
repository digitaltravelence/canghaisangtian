import {context, surface, type Assets} from '../resources/assets.js';
import type {Point} from '../character/player.js';
import {clamp,ellipse} from './drawing.js';

// Canvas-space outline of the original pink, blue and lidded crates.
// The coral tips sit in front of the salvager's boots.
const crates = new Path2D(
  'M671 391 L671 353 Q672 349 679 348 L681 346 Q675 344 678 338 Q679 336 683 337 '+
  'Q681 331 685 331 L690 332 Q687 326 691 328 L695 332 Q694 324 700 325 L703 328 '+
  'Q705 319 711 322 L715 326 Q715 319 721 322 Q719 315 725 315 Q733 314 732 323 '+
  'L736 320 L738 311 L741 308 Q742 300 750 298 L758 297 L761 299 L779 294 '+
  'Q783 293 788 295 L814 300 Q821 300 821 310 L823 312 L823 340 L798 365 '+
  'L797 375 L781 381 L760 377 L760 384 Q759 388 752 388 L714 400 '+
  'Q709 406 701 401 L677 394 Q672 394 671 391 Z'
);
const salvagerFeet = {x:703, y:345};
const filterCatchId = 3;

export class HarborCargo {
  private readonly foreground = surface(156,150);
  private readonly salvager:HTMLImageElement;

  constructor(assets:Assets, harbor:HTMLCanvasElement) {
    this.salvager = assets.image('harbor-salvager');
    const g = context(this.foreground);
    g.translate(-669,-255);
    g.save();
    g.clip(crates);
    g.drawImage(harbor,0,0);
    g.restore();
    // Use the same desalination unit the player can salvage at sea.
    ellipse(g,783,301,12,3,'rgba(66,46,36,.32)');
    g.drawImage(assets.catch(filterCatchId),762,260,42,42);
  }

  draw(g:CanvasRenderingContext2D, player:Point, drawPlayer:()=>void):void {
    // The line of crate fronts recedes to the right. Sort both it and the
    // salvager against the walkable paving on either side of the stack.
    const crateDepth = 403 - Math.min(31,Math.abs(clamp(player.x,671,823)-710)*.32);
    if(player.y<salvagerFeet.y)drawPlayer();
    const height = 108, width = height*this.salvager.naturalWidth/this.salvager.naturalHeight;
    ellipse(g,salvagerFeet.x,salvagerFeet.y,16,4,'rgba(74,61,29,.25)');
    g.drawImage(this.salvager,salvagerFeet.x-width/2,salvagerFeet.y-height,width,height);
    if(player.y>=salvagerFeet.y && player.y<crateDepth)drawPlayer();
    g.drawImage(this.foreground,669,255);
    if(player.y>=crateDepth)drawPlayer();
  }
}
