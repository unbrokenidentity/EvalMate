importScripts('/rodent/rodent4.js');

let engine = null;
const queue = [];
let processing = Promise.resolve();

function sendUci(cmd) {
  engine.ccall('uci_command', null, ['string'], [cmd]);
}

RodentIV({
  locateFile: (file) => `/rodent/${file}`,
  print: (line) => self.postMessage(line),
  printErr: (err) => console.warn('[Rodent]', err),
}).then(async (instance) => {
  engine = instance;
  for (const msg of queue) {
    await handleMessage(msg);
  }
  queue.length = 0;
});

async function fetchBookIntoFs(url, fsPath) {
  if (!url) return false;
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return false;
    engine.FS.writeFile(fsPath, new Uint8Array(buf));
    return true;
  } catch {
    return false;
  }
}

function tryUnlink(path) {
  try {
    engine.FS.unlink(path);
  } catch {
    // file does not exist
  }
}

async function loadPersonality({ txtUrl, guideBookUrl, mainBookUrl }) {
  const res = await fetch(txtUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch personality (${res.status})`);
  }
  const rawTxt = await res.text();

  const lines = rawTxt
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(';')) return false;
      if (/value\s*$/i.test(trimmed)) return false;
      if (/GuideBookFile|MainBookFile/i.test(trimmed)) return false;
      return true;
    });

  tryUnlink('/guide.bin');
  tryUnlink('/main.bin');

  const [hasGuide, hasMain] = await Promise.all([
    fetchBookIntoFs(guideBookUrl, '/guide.bin'),
    fetchBookIntoFs(mainBookUrl, '/main.bin'),
  ]);

  if (hasGuide) {
    lines.push('setoption name GuideBookFile value /guide.bin');
  }
  if (hasMain) {
    lines.push('setoption name MainBookFile value /main.bin');
  }

  engine.FS.writeFile('/bot.txt', lines.join('\n') + '\n');
  sendUci('setoption name PersonalityFile value /bot.txt');
  sendUci(`setoption name UseBook value ${hasGuide || hasMain ? 'true' : 'false'}`);
}

async function handleMessage(data) {
  if (typeof data === 'string') {
    sendUci(data);
  } else if (data?.type === 'loadPersonality') {
    try {
      await loadPersonality(data);
      self.postMessage('personalityok');
    } catch (err) {
      self.postMessage(`personalityerror ${err?.message || 'load_failed'}`);
    }
  }
}

self.onmessage = (e) => {
  if (!engine) {
    queue.push(e.data);
    return;
  }
  processing = processing.then(() => handleMessage(e.data));
};