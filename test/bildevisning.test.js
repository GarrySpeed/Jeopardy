const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normaliserBildeutsnitt, visBildeutsnitt, bildekilde, bildeOpphav } = require('../bildevisning');

test('viser ordinære og valgte Commons-bilder, men ikke andre eksterne bildekilder', () => {
  assert.equal(bildekilde('media/opplastet/bruker/foto.jpg'), '/media/opplastet/bruker/foto.jpg');
  assert.equal(bildekilde('https://thumb.wikimedia.org/foto.jpg'), 'https://thumb.wikimedia.org/foto.jpg');
  assert.equal(bildekilde('https://upload.wikimedia.org/foto.jpg'), 'https://upload.wikimedia.org/foto.jpg');
  assert.equal(bildekilde('https://thumb.wikimedia.org.example.org/foto.jpg'), '');
  assert.equal(bildekilde('https://bruker@upload.wikimedia.org/foto.jpg'), '');
});

test('begrenser panorering til bildekanten og nullstiller utsnittet ved 100 % zoom', () => {
  const bilde = { style: {} };
  const utsnitt = { zoom: 200, x: 123, y: -50 };
  assert.deepEqual(normaliserBildeutsnitt(utsnitt), { zoom: 200, x: 100, y: -50 });
  visBildeutsnitt(bilde, utsnitt);
  assert.equal(bilde.style.transform, 'translate(50%, -25%) scale(2)');
  assert.equal(bildeOpphav('Foto · CC BY 4.0', utsnitt), 'Foto · CC BY 4.0 · Beskåret visning');
  visBildeutsnitt(bilde, { zoom: 100, x: 100, y: -50 });
  assert.equal(bilde.style.transform, '');
  assert.deepEqual(normaliserBildeutsnitt({ zoom: '999', x: 10, y: 10 }), { zoom: 100, x: 0, y: 0 });
});
