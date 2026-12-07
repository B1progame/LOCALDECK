// TEST: Night Pursuit car preview: verify the actual shop button never mutates the saved account.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGarage, CARS} from '../games/chase/garage.js';
import {readFileSync} from 'node:fs';
class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.style={}; this.dataset={}; this.scrollTop=0; }
  append(...items) {this.children.push(...items);}
  setAttribute() {}
  set textContent(v) {this.children=[];this.text=v;}
  set innerHTML(v) {this.html=v;}
}
function find(n) {return [n,...n.children.flatMap(find)];}
test('Car preview buttons work for every car, including unaffordable cars, without spending money or changing ownership',()=>{
  const prior=globalThis.document; globalThis.document={createElement:t=>new Element(t)};
  try {const garage=createGarage(), container=new Element('div'), saved=JSON.stringify(garage.save), seen=[];
    garage.render(container,false,String,()=>assert.fail('Preview must not buy or select a car'),spec=>seen.push(spec.id));
    const buttons=find(container).filter(x=>x.dataset.previewCar);
    assert.equal(buttons.length,CARS.length);
    for(const button of buttons){assert.equal(button.disabled,false);button.onclick();}
    assert.deepEqual(seen,CARS.map(c=>c.id));assert.equal(JSON.stringify(garage.save),saved);
  } finally {globalThis.document=prior;}
});
test('Preview model is separate from Rapier, uses existing showroom, and is disposed when leaving',()=>{
  const main=readFileSync(new URL('../games/chase/main.js',import.meta.url),'utf8');
  const f=main.slice(main.indexOf('  function previewDealerCar(spec)'),main.indexOf('  const garage = createGarage();'));
  assert.match(f,/createCarModel/); assert.doesNotMatch(f,/makeCar\(|garage\.earn\(|garage\.keep\(|physics\./);
  assert.match(main,/if \(name !== 'panel'\) clearDealerPreview\(\)/);assert.match(main,/player\.model\.root\.visible = !cab && !previewActive/);
});
