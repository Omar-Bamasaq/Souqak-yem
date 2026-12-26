import { developmentOrigin } from '../src/api/config.ts';

const profiles = {
  'secure-orders': [5101, 27111],
  'seller-access': [5102, 27112],
  'store-orders': [5103, 27113],
  account: [5104, 27114],
  commerce: [5105, 27115],
  marketplace: [5106, 27116],
  brokerage: [5107, 27117],
};

export function localTestProfile(profile, run) {
  if (profile && !Object.hasOwn(profiles, profile)) throw new Error('Unknown local test profile.');
  const [apiPort, mongoPort] = profile ? profiles[profile] : [5000, 27103];
  const origin = `http://127.0.0.1:${apiPort}`;
  const mongo = `mongodb://127.0.0.1:${mongoPort}/souqak_nat_004b?directConnection=true`;
  if (run && !/^[a-f0-9]{32}$/.test(run)) throw new Error('Invalid local test run.');
  const folder = profile ? '../.expo/nat-ui-tests/' + profile + '/' : '../.expo/nat-003/';
  const local = new URL(folder + (profile && run ? run + '/' : ''), import.meta.url);
  const transport = (input, options) => {
    const request = new URL(input);
    if (request.origin !== developmentOrigin) throw new Error('Expected a local Native request.');
    return fetch(origin + request.pathname + request.search, { ...options, redirect: 'error' });
  };
  return { apiPort, mongoPort, origin, mongo, local, transport };
}

export function currentLocalTestProfile() {
  return localTestProfile(process.env.SOUQAK_LOCAL_TEST_PROFILE, process.env.SOUQAK_LOCAL_TEST_RUN);
}
