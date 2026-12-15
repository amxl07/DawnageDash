import assert from 'node:assert/strict';
import test from 'node:test';

import { showsClientAppMoved } from '../client/src/lib/client-app.ts';

const appUrl = 'https://app.example.com';

test('a client is sent to the new web app', () => {
  assert.equal(showsClientAppMoved({ appUrl, role: 'client', location: '/' }), true);
  assert.equal(showsClientAppMoved({ appUrl, role: 'client', location: '/check-ins' }), true);
});

test('coaches and admins, including while viewing as a client, keep the dashboard', () => {
  assert.equal(showsClientAppMoved({ appUrl, role: 'coach', location: '/' }), false);
  assert.equal(showsClientAppMoved({ appUrl, role: 'admin', location: '/' }), false);
});

test('nothing changes until the app URL is configured, and the privacy page stays readable', () => {
  assert.equal(showsClientAppMoved({ appUrl: undefined, role: 'client', location: '/' }), false);
  assert.equal(showsClientAppMoved({ appUrl, role: 'client', location: '/privacy' }), false);
  assert.equal(showsClientAppMoved({ appUrl, role: undefined, location: '/' }), false);
});
