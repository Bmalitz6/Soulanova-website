import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOULSTRENGTH_CATALOG } from '../strengthLibraryCatalog.ts';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetDirectory = join(mobile, 'assets', 'strength');
const outputDirectory = join(mobile, '.expo', 'strength-airplay');
const manifestPath = join(outputDirectory, 'manifest.json');
const slate = join(assetDirectory, 'strength-set-complete.png');
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const recipeSHA256 = sha256(fileURLToPath(import.meta.url));
const slateSHA256 = sha256(slate);
const assetMap = new Map(Array.from(
  readFileSync(join(mobile, 'strengthLibrary.ts'), 'utf8')
    .matchAll(/"(STR-\d+)": require\("\.\/assets\/strength\/([^"/]+)"\)/g),
  match => [match[1], match[2]],
));

const jobs = SOULSTRENGTH_CATALOG.map(exercise => {
  const filename = assetMap.get(exercise.id);
  assert.ok(filename, `Missing bundled strength source for ${exercise.id}`);
  const input = join(assetDirectory, filename);
  assert.equal(sha256(input), exercise.sha256, `Approved strength master changed for ${exercise.id}`);
  return { exercise, filename, input };
});
assert.equal(jobs.length, assetMap.size);

function probe(path, args = ['-show_streams']) {
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...args, '-of', 'json', path], { encoding: 'utf8' }));
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const process = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
    process.once('error', reject);
    process.once('exit', code => code === 0 ? resolve() : reject(new Error(`FFmpeg failed (${code})`)));
  });
}

function readVerifiedCache() {
  if (!existsSync(manifestPath)) return null;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (manifest.recipeSHA256 !== recipeSHA256 || manifest.slateSHA256 !== slateSHA256 || manifest.entries.length !== jobs.length) return null;
    for (const job of jobs) {
      const entry = manifest.entries.find(item => item.id === job.exercise.id);
      const output = join(outputDirectory, job.filename);
      if (!entry || entry.filename !== job.filename || entry.sourceSHA256 !== job.exercise.sha256 || !existsSync(output) || sha256(output) !== entry.sha256) return null;
    }
    return manifest;
  } catch {
    return null;
  }
}

async function prepare(job, stagingDirectory) {
  const sourceStreams = probe(job.input).streams;
  const sourceVideo = sourceStreams.find(stream => stream.codec_type === 'video');
  const sourceAudio = sourceStreams.find(stream => stream.codec_type === 'audio');
  const [numerator, denominator] = sourceVideo.avg_frame_rate.split('/').map(Number);
  const fps = numerator / denominator;
  const frames = Number(sourceVideo.nb_frames);
  assert.ok(Number.isInteger(fps) && fps > 0 && Number.isInteger(frames) && frames > 0);
  assert.equal(sourceVideo.width, job.exercise.width);
  assert.equal(sourceVideo.height, job.exercise.height);
  const { width, height } = sourceVideo;
  const videoDuration = frames / fps;
  const totalDuration = videoDuration + 1;
  const output = join(stagingDirectory, job.filename);

  // Retain every demonstration frame, then give the AirPlay receiver an
  // explicit final frame to hold while the guided rest runs on the phone.
  const filters = [
    '[0:v]setsar=1,setpts=PTS-STARTPTS[original]',
    `[1:v]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x103b38,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[slate]`,
    '[original][slate]concat=n=2:v=1:a=0[video]',
  ].join(';');
  const audioArgs = sourceAudio
    ? ['-map', '0:a:0', '-af', 'apad', '-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '160k']
    : ['-an'];
  await ffmpeg([
    '-y', '-i', job.input, '-loop', '1', '-framerate', String(fps), '-t', '1', '-i', slate,
    '-filter_complex_threads', '1', '-filter_complex', filters, '-map', '[video]', ...audioArgs,
    '-t', String(totalDuration), '-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1',
    '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-g', String(2 * fps), '-keyint_min', String(2 * fps),
    '-sc_threshold', '0', '-force_key_frames', String(videoDuration), '-bf', '0', '-maxrate', '3M', '-bufsize', '6M',
    '-threads', '2', '-movflags', '+faststart', output,
  ]);

  const streams = probe(output).streams;
  const video = streams.find(stream => stream.codec_type === 'video');
  const audio = streams.find(stream => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.profile, 'Main');
  assert.equal(video.pix_fmt, 'yuv420p');
  assert.equal(video.width, width);
  assert.equal(video.height, height);
  assert.equal(Number(video.nb_frames), frames + fps);
  assert.ok(Math.abs(Number(video.duration) - totalDuration) < 1 / fps);
  assert.equal(Boolean(audio), Boolean(sourceAudio));
  if (audio) {
    assert.equal(audio.codec_name, 'aac');
    assert.equal(audio.profile, 'LC');
    assert.equal(audio.sample_rate, sourceAudio.sample_rate);
    assert.equal(audio.channels, sourceAudio.channels);
    assert.ok(Math.abs(Number(audio.duration) - totalDuration) < 0.05);
  }
  const keyframes = probe(output, ['-select_streams', 'v:0', '-skip_frame', 'nokey', '-show_frames', '-show_entries', 'frame=best_effort_timestamp_time'])
    .frames.map(frame => Number(frame.best_effort_timestamp_time));
  const maxKeyframeGap = Math.max(...keyframes.slice(1).map((time, i) => time - keyframes[i]), totalDuration - keyframes.at(-1));
  assert.equal(keyframes[0], 0);
  assert.ok(keyframes.some(time => Math.abs(time - videoDuration) < 1 / fps));
  assert.ok(maxKeyframeGap <= 2.01);
  await ffmpeg(['-xerror', '-i', output, '-f', 'null', '-']);
  const result = {
    id: job.exercise.id, filename: job.filename, sourceSHA256: job.exercise.sha256, sha256: sha256(output),
    originalBytes: statSync(job.input).size, bytes: statSync(output).size, frames: Number(video.nb_frames),
    width, height, duration: Number(video.duration), hasAudio: Boolean(audio), maxKeyframeGap,
  };
  console.log(`Verified ${job.exercise.id} (${result.frames} frames, ${maxKeyframeGap.toFixed(2)}s maximum keyframe gap)`);
  return result;
}

mkdirSync(outputDirectory, { recursive: true });
const cached = readVerifiedCache();
if (cached) {
  console.log(`Verified ${cached.entries.length} cached AirPlay strength assets.`);
} else {
  const stagingDirectory = mkdtempSync(join(outputDirectory, 'prepare-'));
  try {
    const entries = [];
    // Limit concurrent encoders on the local signing machine.
    for (let i = 0; i < jobs.length; i += 3) {
      const results = await Promise.allSettled(jobs.slice(i, i + 3).map(job => prepare(job, stagingDirectory)));
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason;
        entries.push(result.value);
      }
    }
    for (const entry of entries) renameSync(join(stagingDirectory, entry.filename), join(outputDirectory, entry.filename));
    const manifest = { recipeSHA256, slateSHA256, entries };
    const temporaryManifest = join(stagingDirectory, 'manifest.json');
    writeFileSync(temporaryManifest, JSON.stringify(manifest, null, 2) + '\n');
    renameSync(temporaryManifest, manifestPath);
    console.log(`Prepared and decoded ${entries.length} AirPlay strength assets.`);
  } finally {
    rmSync(stagingDirectory, { recursive: true, force: true });
  }
}
