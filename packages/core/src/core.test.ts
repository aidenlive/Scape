import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, parseTime, semitonesToRatio, ratioToSemitones, needsPlaybackRendition } from './audio.ts';
import { computePeaks, resamplePeaks } from './waveform.ts';
import { titleFromFilename, songKey, nextVersionLabel, fuzzyScore, wouldCycle, newFolder } from './library.ts';
import { mergeSettings, DEFAULT_SETTINGS } from './settings.ts';
import { can } from './permissions.ts';

test('time formatting round-trips', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(83.9), '1:23');
  assert.equal(formatTime(3723), '1:02:03');
  assert.equal(formatTime(12.34, { tenths: true }), '0:12.3');
  assert.equal(parseTime('1:23'), 83);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('abc'), null);
});

test('pitch math', () => {
  assert.ok(Math.abs(semitonesToRatio(12) - 2) < 1e-9);
  assert.ok(Math.abs(ratioToSemitones(semitonesToRatio(-3.5)) + 3.5) < 1e-9);
});

test('rendition decisions', () => {
  assert.equal(needsPlaybackRendition('flac', 'flac'), false);
  assert.equal(needsPlaybackRendition('pcm_s16be', 'aiff'), true);
  assert.equal(needsPlaybackRendition('alac', 'mov,mp4,m4a'), true);
  assert.equal(needsPlaybackRendition('mp3', 'mp3'), false);
});

test('peaks', () => {
  const n = 48000;
  const ch = new Float32Array(n);
  for (let i = 0; i < n; i++) ch[i] = Math.sin(i / 10) * (i / n) * 0.5;
  const p = computePeaks([ch], 100);
  assert.equal(p.length, 200);
  assert.ok(Math.max(...p) <= 1 && Math.max(...p) > 0.9, 'normalised');
  const r = resamplePeaks(p, 10);
  assert.equal(r.length, 10);
  assert.ok(r[9] > r[0]);
});

test('filename heuristics', () => {
  assert.equal(titleFromFilename('night_drive_v3.wav'), 'night drive');
  assert.equal(titleFromFilename('Night Drive (v12).flac'), 'Night Drive');
  assert.equal(songKey('Night Drive - final mix.wav'), songKey('night_drive.aif'));
  assert.equal(nextVersionLabel([{ label: 'v1' }, { label: 'v4 louder' }]), 'v5');
});

test('fuzzy search', () => {
  assert.ok(fuzzyScore('nd', 'night drive') > 0);
  assert.ok(fuzzyScore('night', 'night drive') > fuzzyScore('drive', 'night drive'));
  assert.equal(fuzzyScore('zzz', 'night drive'), -1);
});

test('folder cycles', () => {
  const a = newFolder('u', 'a');
  const b = { ...newFolder('u', 'b'), parentId: a.id };
  assert.equal(wouldCycle([a, b], a.id, b.id), true);
  assert.equal(wouldCycle([a, b], b.id, null), false);
});

test('settings merge keeps defaults', () => {
  const s = mergeSettings({ playback: { skipSeconds: 10 } } as never);
  assert.equal(s.playback.skipSeconds, 10);
  assert.equal(s.playback.gapless, DEFAULT_SETTINGS.playback.gapless);
});

test('permissions', () => {
  assert.ok(can('editor', 'upload'));
  assert.ok(!can('viewer', 'download'));
  assert.ok(!can('commenter', 'share'));
});
