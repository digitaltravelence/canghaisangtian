// Interior of the painted enamel stove, in the 1280 × 720 room artwork.
const firebox = new Path2D(
  'M643.8 325.8 L643.8 309.4 C643.8 302.1 654.7 295.6 665.1 295.6 ' +
  'C675.4 295.6 687.3 301.5 687.3 308.4 L687.3 325.6 Q667 328 643.8 325.8 Z'
);

// A split log in local coordinates. The cut end faces the room.
const bark = new Path2D('M0 -2.6 L7 -3.1 17 -2.4 19 -1.3 18 1.4 8 2.2 0 2.8 Z');
const splitFace = new Path2D('M0 -2.3 L7 -2.9 17 -2.2 13 -1.2 3 -.6 Z');
const char = new Path2D('M2 1.4 L7 .4 10 .7 15 -.5 M8 -.9 L12 -.5 17 -1.2');
const coals = new Path2D(
  'M643 326 L646 324.3 649 324 652 322.9 655 324.3 658.5 323.8 660.6 324.5 ' +
  '664 322.9 666.3 323.5 668.3 322.8 672 324.2 675.5 323.8 680 324.6 683 323.4 688 325.4 V328 H643 Z'
);
const embers = new Path2D(
  'M647 325.4 L649 325 650.5 325.4 M654 324.7 L656 325.2 658.6 324.8 ' +
  'M661.5 325.8 L664.2 324.9 665.8 325.1 M672.2 325.8 L674 325.1 M679 325.6 L681.3 324.9'
);
function log(g: CanvasRenderingContext2D, x: number, y: number, angle: number, flip: number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(flip, 1);
  g.fillStyle = '#4a271e';
  g.fill(bark);
  g.fillStyle = '#b8592a';
  g.fill(splitFace);
  g.strokeStyle = '#2b1b19';
  g.lineWidth = .8;
  g.stroke(char);
  g.beginPath();
  g.ellipse(0, .05, 2, 2.65, 0, 0, Math.PI * 2);
  g.fillStyle = '#8b4a2a';
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-1.1, -1.6);
  g.lineTo(.6, -.7);
  g.lineTo(-.3, .6);
  g.stroke();
  g.restore();
}

function flame(g: CanvasRenderingContext2D, x: number, y: number, width: number,
               height: number, lean: number, curl: number) {
  const tip = x + lean;
  g.beginPath();
  g.moveTo(x - width, y);
  g.bezierCurveTo(x - width * 1.45, y - height * .34, x + curl, y - height * .47, x + curl * .8, y - height * .62);
  g.quadraticCurveTo(x + curl * .65, y - height * .8, tip, y - height);
  g.bezierCurveTo(tip - lean * .8, y - height * .68, x + curl + width * 1.3, y - height * .43, x + width, y - height * .22);
  g.quadraticCurveTo(x + width * .95, y + 1, x, y + 1);
  g.fill();
}

const tongues = [
  // Root position, width and height; adjacent tongues breathe out of phase.
  [653.1, 323.5, 4.2, 12.2], [662.1, 321.6, 5.9, 19.8],
  [667.4, 321.5, 3.8, 11.4], [675.9, 323.1, 5, 15.6],
] as const;

export function drawHearth(g: CanvasRenderingContext2D, t: number): void {
  g.save();
  g.clip(firebox);
  const glow = g.createRadialGradient(665, 323, 2, 665, 323, 30);
  glow.addColorStop(0, '#e5792c');
  glow.addColorStop(.52, '#994316');
  glow.addColorStop(.83, '#562a17');
  glow.addColorStop(1, '#382116');
  g.fillStyle = glow;
  g.fillRect(643, 295, 45, 33);

  // Keep the enlarged roots behind the coals and leave room for the tips under the arch.
  g.save();
  g.translate(665.5, 316.5);
  g.scale(1.4, 1.4);
  g.translate(-665.5, -316.5);
  const orange = g.createLinearGradient(0, 298, 0, 323);
  orange.addColorStop(0, 'rgba(255,116,21,.48)');
  orange.addColorStop(.50, '#ff8b23');
  orange.addColorStop(.82, '#ffc359');
  orange.addColorStop(1, '#ffdc76');
  for (const [i, [x, y, width, h]] of tongues.entries()) {
    const beat = t * (3.4 + i * .17) + i * 2.2;
    const height = h * (1 + .15 * Math.sin(beat) + .08 * Math.sin(beat * 1.83));
    const lean = 3.5 * Math.sin(t * 2.3 + i * .85) + 2.2 * Math.sin(beat);
    const curl = 2.6 * Math.sin(beat - .9);
    g.fillStyle = orange;
    flame(g, x, y, width, height, lean, curl);
    g.fillStyle = '#ffe38a';
    flame(g, x, y, width * .60, height * .65, lean * .44, curl * .6);
  }
  g.restore();

  // Each spark has a pause between flights so the small stove stays quiet.
  for (let i = 0; i < 3; i++) {
    const cycle = (t / (2.3 + i * .36) + i * .37) % 1;
    if (cycle >= .59) continue;
    const age = cycle / .59;
    const x = 655 + i * 9 + age * (2.1 * Math.sin(t * 2.9 + i) + i - 1);
    const y = 319 - age * (17 + i * 2.5);
    g.globalAlpha = .88 * Math.sin(Math.PI * age);
    g.fillStyle = '#ffe28a';
    g.beginPath();
    g.ellipse(x, y, .57, 1.02, .28, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  g.fillStyle = '#663622';
  g.fill(coals);
  g.lineWidth = .82;
  g.strokeStyle = '#f68540';
  g.stroke(embers);
  log(g, 651.2, 323.6, -.26, 1);
  log(g, 679.1, 323.4, .10, -1);
  g.lineWidth = 1.05;
  g.strokeStyle = '#ffab47';
  g.beginPath();
  g.moveTo(654, 322.8); g.lineTo(656.7, 321.7); g.lineTo(658, 321.9);
  g.moveTo(671.2, 321.8); g.lineTo(673.3, 322.1);
  g.stroke();
  g.restore();
}
