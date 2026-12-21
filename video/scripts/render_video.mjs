/**
 * Render 9:16 (1080x1920) MP4 directly from cases/<case>.json + selected_path.json + audio_manifest.json.
 * Automatically detects whether public/assets/scenes/<scene>.mp4 exists (prioritizing OffthreadVideo)
 * and falls back to .jpg or .png.
 *
 * Usage:
 *   node scripts/render_video.mjs \
 *     --case ../cases/bradycardia_chb.json \
 *     --path ../cases/sample_selected_path.json \
 *     --audio ../public/assets/audio/bradycardia_chb/audio_manifest.json \
 *     --out ../out/bradycardia_short.mp4
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videoDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(videoDir, '..');
const scenesDir = path.join(rootDir, 'public', 'assets', 'scenes');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      args[key] = argv[i + 1];
      i++;
    }
  }
  return args;
}

function detectSceneMedia(caseData) {
  const media = {};
  const sceneNames = new Set(
    Object.values(caseData.nodes || {})
      .map((n) => n.scene)
      .filter(Boolean)
  );
  for (const scene of sceneNames) {
    if (fs.existsSync(path.join(scenesDir, `${scene}.mp4`))) {
      media[scene] = `assets/scenes/${scene}.mp4`;
    } else if (fs.existsSync(path.join(scenesDir, `${scene}.jpg`))) {
      media[scene] = `assets/scenes/${scene}.jpg`;
    } else if (fs.existsSync(path.join(scenesDir, `${scene}.png`))) {
      media[scene] = `assets/scenes/${scene}.png`;
    }
  }
  return media;
}

const args = parseArgs(process.argv.slice(2));
const caseFile = path.resolve(videoDir, args.case || '../cases/bradycardia_chb.json');
const pathFile = path.resolve(videoDir, args.path || '../cases/sample_selected_path.json');
const audioFile = args.audio ? path.resolve(videoDir, args.audio) : null;
const outFile = path.resolve(videoDir, args.out || '../out/acls_short_9x16.mp4');

const caseData = JSON.parse(fs.readFileSync(caseFile, 'utf-8'));
const selectedPath = JSON.parse(fs.readFileSync(pathFile, 'utf-8'));
const audioManifest =
  audioFile && fs.existsSync(audioFile)
    ? JSON.parse(fs.readFileSync(audioFile, 'utf-8'))
    : null;

const sceneMedia = detectSceneMedia(caseData);
console.log('[ED-SIM Render] Detected scene media:', sceneMedia);

fs.mkdirSync(path.dirname(outFile), { recursive: true });
const propsFile = path.join(videoDir, '.render-props.json');
fs.writeFileSync(
  propsFile,
  JSON.stringify({ caseData, selectedPath, audioManifest, sceneMedia }, null, 2),
  'utf-8'
);

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(
  npxCmd,
  ['remotion', 'render', 'src/index.ts', 'AclsShortVideo', outFile, `--props=${propsFile}`],
  { cwd: videoDir, stdio: 'inherit' }
);

if (fs.existsSync(propsFile)) fs.unlinkSync(propsFile);
process.exit(result.status ?? 1);
