// Draws ispin-3d.html in Edge and saves the frames for the website and the phone:
//   node tools/render-ispin.mjs          everything
//   node tools/render-ispin.mjs santa    one outfit (robot for ispin alone)
import { createServer } from 'http';
import { spawn } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const here = import.meta.dirname;
const server = createServer((req, res) => {
  if (req.method !== 'POST') return res.setHeader('Content-Type', 'text/html').end(readFileSync(join(here, 'ispin-3d.html')));
  const parts = [];
  req.on('data', (d) => parts.push(d)).on('end', () => {
    const body = Buffer.concat(parts);
    res.end();
    if (req.url.startsWith('/save')) {
      const name = `ispin${req.url.length > 6 ? `_${req.url.slice(6)}` : ''}.webp`;
      for (const to of ['../src/assets/', '../../mobile/assets/']) writeFileSync(join(here, to, name), body);
      return console.log(name, body.length, 'bytes');
    }
    if (req.url.includes('error')) console.error(body.toString());
    edge.kill();
    process.exit(req.url.includes('error') ? 1 : 0);
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--user-data-dir=${join(tmpdir(), 'ispin-edge')}`, '--no-first-run', `http://127.0.0.1:${server.address().port}/${process.argv[2] ? `?only=${process.argv[2]}` : ''}`], { stdio: 'ignore' });
