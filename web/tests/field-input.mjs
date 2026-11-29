import assert from 'node:assert/strict';

const expand = "[aria-label=开垦新田]";
export const toolTipVisible = "(!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('再次点击'))";

export async function checkFieldInput({cmd, evaluate, until, mouse, tap, control, rect, ground, state, screen}) {
  const tile = index => ground(179 + 84 * index, 334);
  const quote = async (index, price) => {
    await tap(await tile(index));
    await until("!!document.querySelector('[aria-label=开垦新田]')", 'open quote for field index ' + index);
    const text = await evaluate("document.querySelector('[aria-label=开垦新田]').innerText");
    assert.match(text, price);
    assert.match(text, /取消/);
    assert.equal(await evaluate("!!document.querySelector('.drawer')"), false);
    assert.equal(await evaluate("document.querySelector('#bar').hidden"), true);
    assert.equal(await evaluate("document.querySelector('#toast').hidden"), true, 'only the field quote is visible');
  };
  const cancel = async () => {
    await tap(await rect(expand + ' .actions [data-action=close]'));
    await until("!document.querySelector('[aria-label=开垦新田]')", 'cancel returns to farm');
  };
  const checkDefaultCursor = async () => {
    await mouse('mouseMoved', await tile(1));
    await until("getComputedStyle(document.querySelector('#world')).cursor==='default'", 'restore default cursor');
  };

  // Start with bare hands. A free plot still needs confirmation on a touch screen.
  const first = await tile(0);
  await cmd('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:5});
  await cmd('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[first]});
  await cmd('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  await until("!!document.querySelector('[aria-label=开垦新田]')", 'touch opens field quote');
  assert.match(await evaluate("document.querySelector('[aria-label=开垦新田]').innerText"), /免费/);
  await cmd('Emulation.setTouchEmulationEnabled', {enabled:false});
  await cancel();
  assert.equal(await evaluate("document.querySelector('#cash').innerText"), '现钱 40');
  assert.equal(await evaluate(state + '?.plots.some(p=>p.opened) ?? false'), false);
  await quote(0, /免费/);
  await control('till');
  await tap(await tile(0));
  await until("!!document.querySelector('.drawer [data-action=seed-0]')", 'opened empty land offers seeds');
  await quote(2, /免费/); // Replace the open seed drawer with the quote.
  await control('till');

  await control('tool-shovel');
  await until(toolTipVisible, 'first manual tool selection explains cancellation');
  await screen('first-tool-tip');
  await mouse('mouseMoved', await tile(1));
  await until("getComputedStyle(document.querySelector('#world')).cursor.startsWith('url(')", 'show equipped shovel');
  await control('tool-shovel');
  await checkDefaultCursor();
  await control('open-help');
  assert.match(await evaluate("document.querySelector('[aria-label=田间小记]').innerText"), /再次点击.*道具.*取消/);
  await control('close');

  await control('tool-water');
  await until("!!document.querySelector('#bar [data-action=tool-water].selected')", 'watering can equipped');
  assert.equal(await evaluate(toolTipVisible), false);
  for (const index of [4, 5, 6]) {
    await quote(index, /免费/);
    await control('till');
  }
  await quote(1, /120 现钱/);
  assert.equal(await evaluate("document.querySelector('[data-action=till]').disabled"), true);
  await screen('wasteland-quote');
  await cancel();
  assert.equal(await evaluate(state + '.plots.filter(p=>p.opened).length'), 5);
  assert.equal(await evaluate(state + '.cash'), 40);

  await control('open-seeds');
  await control('seed-0');
  await control('open-seeds'); // Tapping the active seed bag releases the seed cursor.
  await checkDefaultCursor();
  await control('open-seeds');
  await control('seed-0');
  await quote(1, /120 现钱/);
  await cancel();
  assert.equal(await evaluate(state + '.seeds[0]'), 5);
  const last = await tile(3);
  await mouse('mousePressed', first, {button:'left',buttons:1,clickCount:1});
  await mouse('mouseMoved', await tile(2), {button:'left',buttons:1});
  await mouse('mouseReleased', last, {button:'left',buttons:0,clickCount:1});
  await until(state + '?.seeds[0]===3', 'drag plants two open plots across wasteland');
  assert.deepEqual(await evaluate(state + '.plots.slice(0,4).map(p=>[p.opened,p.cropId])'),
    [[true,0],[false,-1],[true,0],[false,-1]]);
  assert.equal(await evaluate("!!document.querySelector('[aria-label=开垦新田], .drawer')"), false);
  console.log('PASS field input: touch and mouse quotes, cancel, free plots, insufficient funds, seed drag, tool toggle and help.');
}
