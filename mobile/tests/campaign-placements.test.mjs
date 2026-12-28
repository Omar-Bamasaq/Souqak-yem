import assert from 'node:assert/strict';
import test from 'node:test';
import { ADMIN_CAMPAIGN_PLACEMENTS } from '../../backend/src/config/adminCampaigns.js';
import { campaignPlacements } from '../src/api/administrative-campaigns.ts';

test('Native in-app campaign placement keys match the enabled client surfaces in the server contract', () => {
  const expected = ADMIN_CAMPAIGN_PLACEMENTS
    .filter(({ channel, client, surface }) => channel !== 'web' && client !== 'web' && surface !== 'push')
    .map(({ key }) => key);
  assert.deepEqual([...campaignPlacements].sort(), expected.sort());
});
