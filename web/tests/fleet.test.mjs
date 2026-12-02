import test from 'node:test';
import assert from 'node:assert/strict';
import { Farm } from '../.test-build/model/farm.js';
import { newState } from '../.test-build/model/types.js';
import { Fleet } from '../.test-build/automation/fleet.js';
import { seedDockPoint, bed } from '../.test-build/automation/geometry.js';

const epoch = 1_800_000_000;
function fixture(beds = 36) {
  const state = Object.assign(newState(epoch), {
    cash:1_000_000, starCredits:1_000_000, lifetimeCashIncome:3500, harvestCount:65,
    hasChasedBird:true, hasClearedPests:true
  });
  const farm = new Farm(state);
  for (let i = 0; i < beds; i++) assert.ok(farm.till(i));
  return farm;
}
function until(fleet, predicate, seconds = 300, manual = -1) {
  for (let n = 0; n < seconds * 30 && !predicate(); n++) {
    fleet.tick(1 / 30, epoch + Math.floor(fleet.time), manual);
  }
  assert.ok(predicate(), 'condition not met in ' + seconds + ' simulated seconds');
}
function seederFarm(count = 4, beds = 36) {
  const farm = fixture(beds);
  assert.ok(farm.equip(2));
  for (let n = 0; n < count; n++) assert.ok(farm.equip(6));
  return farm;
}
function serials(lots) {
  return lots.flatMap(l => Array.from({length:l.quantity}, (_, i) => l.firstOrder + i));
}

test('four aircraft share mixed seed lots in berth order and sow every bag in strict FIFO order', () => {
  const farm = seederFarm();
  const kinds = [0, 3, 1, 4];
  for (const id of kinds) {
    farm.state.seeds[id] = 4;
    assert.ok(farm.depositSeeds(id, false, 4));
  }
  const fleet = new Fleet(farm);
  until(fleet, () => farm.seederCargoCount === 16, 4);
  farm.state.seederFlights.forEach((f, i) => assert.deepEqual(serials(f.cargo), [1,5,9,13].map(n => n+i)));
  const observed = [];
  const plant = farm.plantSeeder.bind(farm);
  farm.plantSeeder = (number, plot, now) => {
    const bag = farm.state.seederFlights[number].cargo[0], order = bag.firstOrder, crop = bag.cropId;
    const ok = plant(number, plot, now);
    if (ok) observed.push([order, crop]);
    return ok;
  };
  until(fleet, () => observed.length === 16);
  assert.deepEqual(observed, Array.from({length:16}, (_,i) => [i+1,kinds[Math.floor(i/4)]]));
  assert.equal(farm.warehouseSeedCount + farm.seederCargoCount, 0);
  assert.ok(farm.hasMachineWorked(6));
});

test('manual sow catches a loaded flight, returns the original serials and resumes after disk reload', () => {
  let farm = seederFarm(2);
  farm.state.premiumSeeds[2] = 6;
  assert.ok(farm.depositSeeds(2, true, 6));
  let fleet = new Fleet(farm);
  until(fleet, () => farm.state.seederFlights.every(f => f.targetPlot >= 0));
  const first = farm.state.seederFlights[0], originalTarget = first.targetPlot;
  assert.ok(farm.sow(originalTarget, 0, epoch, false));
  assert.ok(first.returning);
  fleet.tick(.1, epoch);
  const position = [first.groundX, first.groundY, first.height], cargo = serials(first.cargo);
  farm = new Farm(JSON.parse(JSON.stringify(farm.state)));
  fleet = new Fleet(farm);
  const restored = fleet.drones.find(d => d.model === 6 && d.number === 0);
  assert.deepEqual([restored.x,restored.y,restored.height],position);
  assert.deepEqual(serials(farm.state.seederFlights[0].cargo),cargo);
  until(fleet, () => farm.warehouseSeedCount === 3);
  assert.deepEqual(serials(farm.state.seedWarehouse),[1,3,5]);
  until(fleet, () => farm.state.lastSownOrder === 6);
  assert.equal(farm.state.plots.filter(p => p.cropId === 2 && p.premium).length,6);
  assert.equal(farm.state.plots[originalTarget].cropId,0);
});

test('fifth seeder uses its actual expanded berth; pause returns all freight, with no lost bags', () => {
  const farm = seederFarm(4,23);
  assert.equal(farm.equip(6),false);
  assert.ok(farm.till(23));
  assert.equal(farm.machinePrice(6),1000);
  assert.ok(farm.equip(6));
  const fleet = new Fleet(farm);
  const fifth = fleet.drones.find(d=>d.model===6 && d.number===4);
  assert.deepEqual(fifth.home,seedDockPoint(4));
  farm.state.seeds[1] = 10;
  assert.ok(farm.depositSeeds(1,false,10));
  until(fleet,()=>farm.seederCargoCount===10);
  farm.setAutoSow(false);
  until(fleet,()=>farm.seederCargoCount===0 && fleet.drones.filter(d=>d.model===6).every(d=>d.phase==='parked'));
  assert.deepEqual(serials(farm.state.seedWarehouse),Array.from({length:10},(_,i)=>i+1));
  assert.equal(farm.state.lastSownOrder,0);
});

test('all five non-seeding jobs claim real eligible plots and settle only at the end of work', () => {
  const farm = fixture();
  for (const id of [2,0,3,4,5]) assert.ok(farm.equip(id));
  const plots = farm.state.plots;
  for(let i=0;i<5;i++) { plots[i].cropId=4; plots[i].planted=epoch; }
  plots[0].careAlert='bird'; plots[1].careAlert='pest'; plots[2].careAlert='water';
  plots[4].planted=epoch-301; farm.state.fertilizer=1;
  const fleet=new Fleet(farm);
  const sounds=[];
  fleet.onSound=name=>sounds.push(name);
  until(fleet,()=>farm.completedAutomationKinds===5,60);
  assert.deepEqual(new Set(sounds),new Set(['bird','pest','water','fertilize','pick','harvest-reward']));
  assert.ok(sounds.indexOf('harvest-reward')>sounds.indexOf('pick'));
  assert.equal(plots[0].careAlert,'none'); assert.equal(plots[1].careAlert,'none');
  assert.ok(plots[2].watered); assert.equal(farm.state.fertilizer,0);
  assert.equal(farm.state.stock[4],18);
  assert.equal(plots.filter(p=>p.fertilized).length,1);
  assert.equal(farm.automationComplete,false);
});

test('manual harvesting wins a reserved target and the last fertilizer cannot be spent twice', () => {
  const farm=fixture();
  assert.ok(farm.equip(2)); assert.ok(farm.equip(5)); assert.ok(farm.equip(5));
  assert.ok(farm.sow(0,0,epoch)); assert.ok(farm.sow(1,0,epoch-50));
  farm.state.fertilizer=1;
  const fleet=new Fleet(farm);
  until(fleet,()=>fleet.drones.some(d=>d.model===5&&d.plot===0));
  assert.ok(farm.feed(0,epoch+Math.floor(fleet.time)));
  until(fleet,()=>fleet.drones.filter(d=>d.model===5).every(d=>d.plot===-1));
  for(let i=0;i<60;i++)fleet.tick(.1,epoch,1);
  assert.equal(farm.state.fertilizer,0);
  assert.equal(farm.state.stock[0],0);
  assert.equal(farm.harvest(1,epoch),4);
  assert.equal(farm.hasMachineWorked(2),false); assert.equal(farm.hasMachineWorked(5),false);
});

test('a carrier turns to a nearer newly opened plot before touchdown', () => {
  const farm = seederFarm(1,8);
  assert.ok(farm.depositSeeds(0,false,1));
  const fleet = new Fleet(farm);
  const flight = farm.state.seederFlights[0];
  until(fleet,()=>flight.targetPlot>=0);
  const original = flight.targetPlot;
  const d = fleet.drones.find(d=>d.model===6);
  const distance = i => Math.hypot(d.x-bed(i).x,d.y-bed(i).y);
  let nearest = -1;
  for(let i=8;i<36;i++) if(nearest<0||distance(i)<distance(nearest))nearest=i;
  assert.ok(distance(nearest)<distance(original));
  assert.ok(farm.till(nearest)); fleet.tick(.05,epoch);
  assert.equal(flight.targetPlot,nearest);
});
