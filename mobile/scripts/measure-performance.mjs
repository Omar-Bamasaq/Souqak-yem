import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const label = process.argv[2];
assert.match(label ?? '', /^[a-z0-9-]+$/, 'Provide the build label from build-performance.mjs.');
const runs = Number(process.argv[3] ?? 5);
assert.ok(Number.isInteger(runs) && runs > 0);
const app = 'com.souqak.yem.perf';
const apk = path.join(mobile, '.perf-build', label + '.apk');
const output = path.join(mobile, '.expo', 'nat005-perf', label);
const selected = process.env.ANDROID_SERIAL;
const devices = execFileSync('adb', ['devices'], { encoding: 'utf8' }).split(/\r?\n/)
  .filter((line) => /\tdevice$/.test(line)).map((line) => line.split('\t')[0]);
const device = selected ?? (devices.length === 1 ? devices[0] : undefined);
assert.ok(device && devices.includes(device) && !/[:.]|emulator/i.test(device), 'Select one USB Android device.');
const adb = (...args) => execFileSync('adb', ['-s', device, ...args], { timeout: 90_000, maxBuffer: 32 * 1024 * 1024 });
const shell = (cmd) => adb('shell', cmd).toString();
const value = (output, pattern) => {
  const result = output.match(pattern);
  assert.ok(result, 'Missing measurement: ' + pattern);
  return Number(result[1]);
};
const median = (values) => {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

await mkdir(output, { recursive: true });
const size = (await stat(apk)).size;
const health = await fetch('http://127.0.0.1:5000/api/health/liveness');
assert.ok(health.ok, 'Start the isolated API with --market-fixtures.');
const fixture = await fetch('http://127.0.0.1:5000/api/ads?limit=1&placementPriority=true');
assert.ok(fixture.ok && (await fixture.json()).total === 360, 'Expected exactly 360 synthetic ads.');
const title = shell('getprop ro.product.model').trim();
const display = shell('wm size');
assert.match(display, /1080x2340/, 'The swipe coordinates are fixed for the Galaxy M31 display.');
if (!process.argv.includes('--skip-install')) {
  execFileSync('adb', ['-s', device, 'install', '--no-streaming', '-r', apk], { timeout: 300_000 });
}
adb('reverse', 'tcp:5000', 'tcp:5000');
const launcher = shell(`cmd package resolve-activity --brief ${app}`).trim().split(/\r?\n/).at(-1);
assert.ok(launcher.startsWith(app + '/'));
const oldMode = shell('cmd uimode night').trim().split(' ').at(-1);
const reports = [];
const trace = process.env.SOUQAK_PERF_TRACE === '1';

try {
  shell('cmd uimode night yes');
  shell(`am force-stop ${app}; am start -W -n ${launcher}`);
  await wait(5000);
  shell('input swipe 540 1750 540 560 450');
  await wait(1500);
  for (let i = 1; i <= runs; i++) {
    shell(`am force-stop ${app}`);
    const runMarker = `${label}-${Date.now()}-${i}`;
    const startup = shell(`log -t SOUQAK_BENCH ${runMarker}; am start -W -n ${launcher}`);
    const launchLog = adb('logcat', '-d', '-v', 'monotonic', '-s', 'SOUQAK_BENCH:I').toString()
      .split(/\r?\n/).find((line) => line.endsWith(' ' + runMarker)) ?? '';
    const launchAt = value(launchLog, /^\s*(\d+\.\d+)/);
    const firstFrameMs = value(startup, /TotalTime:\s+(\d+)/);
    await wait(4500);
    const pid = shell(`pidof ${app}`).trim();
    assert.match(pid, /^\d+$/);
    shell(`dumpsys gfxinfo ${app} reset`);
    let traceStarted = false;
    if (trace) {
      const start = spawnSync('adb', ['-s', device, 'shell', 'atrace --async_start -b 4096 gfx view sched freq am'],
        { encoding: 'utf8', timeout: 30_000 });
      traceStarted = start.status === 0 && !/unable to start|error writing/i.test((start.stdout ?? '') + (start.stderr ?? ''));
      if (!traceStarted) console.warn('Android did not enable all trace options; retaining counters only.');
    }
    try {
      shell(Array.from({ length: 10 }, () => 'input swipe 540 1750 540 560 450; sleep 0.25').join('; '));
    } finally {
      if (trace) {
        const raw = adb('exec-out', 'atrace', '-z', '--async_stop');
        if (traceStarted) await writeFile(path.join(output, `trace-${i}.atrace`), raw);
      }
    }
    const frameStats = shell(`dumpsys gfxinfo ${app} framestats`);
    const memory = shell(`dumpsys meminfo ${app}`);
    await writeFile(path.join(output, `frames-${i}.txt`), frameStats);
    await writeFile(path.join(output, `memory-${i}.txt`), memory);
    if (i === 1) await writeFile(path.join(output, 'scroll.png'), adb('exec-out', 'screencap', '-p'));

    const readMarks = () => adb('logcat', '-d', '-v', 'monotonic', '--pid=' + pid, 'ReactNativeJS:I', '*:S')
      .toString().split(/\r?\n/).filter((line) => line.includes('SOUQAK_PERF'));
    let marks = readMarks();
    for (let checks = 0; checks < 17 && !marks.some((line) => line.includes('PERF renders')); checks++) {
      await wait(1000);
      marks = readMarks();
    }
    await writeFile(path.join(output, `startup-${i}.txt`), startup + '\n' + marks.join('\n'));
    assert.ok(marks.some((line) => line.includes('"hermes":true,"dev":false')), 'Expected a Hermes release runtime.');
    const sinceLaunch = (name) => {
      const line = marks.find((entry) => entry.includes('SOUQAK_PERF ' + name)) ?? '';
      return Math.round((value(line, /^\s*(\d+(?:\.\d+)?)/) - launchAt) * 1000);
    };
    const renders = marks.find((line) => line.includes('PERF renders '))?.split('PERF renders ')[1];
    const report = {
      firstFrameMs, homeMs: sinceLaunch('home'), adsReadyMs: sinceLaunch('ads-ready'),
      frames: value(frameStats, /Total frames rendered:\s+(\d+)/),
      jankPercent: value(frameStats, /Janky frames:\s+\d+\s+\(([\d.]+)%\)/),
      frameP95Ms: value(frameStats, /95th percentile:\s+(\d+)ms/),
      pssKiB: value(memory, /TOTAL PSS:\s+(\d+)/),
      rssKiB: value(memory, /TOTAL RSS:\s+(\d+)/),
    };
    assert.ok(report.frames > 0 && report.homeMs > 0 && report.adsReadyMs > 0);
    const diagnostics = Object.fromEntries([
      'Slow UI thread', 'Slow issue draw commands', 'Slow bitmap uploads', 'Frame deadline missed',
    ].flatMap((name) => {
      const counter = frameStats.match(new RegExp(`Number ${name}:\\s+(\\d+)`));
      return counter ? [[name, Number(counter[1])]] : [];
    }));
    const thermal = shell('dumpsys thermalservice').match(/^\s*Thermal Status:\s*(\d+)/m);
    reports.push({ ...report, diagnostics, traceStarted, thermalStatus: thermal ? Number(thermal[1]) : null,
      renders: renders ? JSON.parse(renders) : {} });
    console.log(label, i, JSON.stringify(reports.at(-1)));
  }
} finally {
  if (['yes', 'no', 'auto', 'custom'].includes(oldMode)) shell('cmd uimode night ' + oldMode);
}
const fields = Object.keys(reports[0]).filter((key) => typeof reports[0][key] === 'number' && key !== 'thermalStatus');
const medians = Object.fromEntries(fields.map((key) => [key, median(reports.map((run) => run[key]))]));
const summary = { device: title, apkBytes: size, runs: reports, medians };
await writeFile(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(medians));
