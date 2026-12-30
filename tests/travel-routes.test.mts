import assert from 'node:assert/strict';
import test from 'node:test';
import { entrySchema, travelRouteSchema } from '../lib/model.ts';
import { travelRouteGeometry } from '../lib/travel-routes.ts';

test('great-circle routes split at the antimeridian and leave gaps for missing stops', () => {
  const route = travelRouteGeometry([[177, -17], [-149, -17], undefined, [0, 10], [20, 20]]);
  assert.equal(route.coordinates.length, 3);
  const [west, east, separate] = route.coordinates;
  assert.equal(west.at(-1)?.[0], 180);
  assert.equal(east[0][0], -180);
  assert.equal(west.at(-1)?.[1], east[0][1]);
  assert.deepEqual(separate[0], [0, 10]);
  assert.ok(route.coordinates.every(line => line.every((point, i) => i === 0 || Math.abs(point[0] - line[i - 1][0]) <= 180)));
  assert.ok(travelRouteGeometry([[0, 0], [180, 0]]).coordinates.flat().every(point => point.every(Number.isFinite)));
});

test('travel route metadata stays on private settings and rejects duplicate stops', () => {
  const route = { id: '80f663d9-360f-4e23-a71a-dd02f91fcc17', name: 'Fixture trip', stops: ['first', 'second'], targetAge: 29 };
  assert.ok(travelRouteSchema.safeParse(route).success);
  assert.ok(!travelRouteSchema.safeParse({ ...route, stops: ['first', 'first'] }).success);
  const data = { title: 'Fixture settings', status: 'unconfirmed', travel_routes: [route], theme: 'dark' };
  assert.ok(entrySchema.safeParse({ id: 'settings', kind: 'settings', data }).success);
  assert.ok(!entrySchema.safeParse({ id: 'public-item', kind: 'journal', data }).success);
});
