const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { classify, clean, summary, scan, merge, render, names, skillCount, placementPrompt, parsePlacements, addLinks, dropDeadLinks } = require('./sync.js');
const { spawnSync } = require('child_process');

const curated = () => [
  { id: 'automation', groups: [['Run', [['loop', 'd', {}], ['gone-skill', 'd', {}]]]] },
  { id: 'coding', groups: [['Stacks', [['three-*', 'd', { fam: 1, pre: 'three-', sub: ['a', 'b'] }]]]] },
  { id: 'memory', groups: [['Tasks', [['beads:beads', 'd', { pre: 'beads:', sub: ['ready', 'old'] }]]]] },
  { id: 'video', groups: [['Direct', [['only-gone', 'd', {}]]]] },
  { id: 'repos', conn: 1, groups: [['Plugin sources', [['stale', 'd', {}]]], ['Connectors', [['serena', 'd', {}]]]] },
];
const state = (names, plugins = [['fresh', 'src', { sub: ['x 1'] }]]) => ({ found: new Map(names.map(n => [n, { desc: 'A helper.' }])), plugins });

test('classify puts narrow topics ahead of broad ones', () => {
  assert.equal(classify('ig-thing', 'Write an Instagram video script'), 'marketing');
  assert.equal(classify('cutter', 'Trim video with ffmpeg'), 'video');
  assert.equal(classify('nothing-matches', 'Does a mystery'), 'automation');
});

test('descriptions are stripped of markup and shortened', () => {
  assert.equal(clean('"<img src=x onerror=alert(1)> hi"'), 'img src=x onerror=alert(1) hi');
  assert.equal(summary('This is the first sentence. Second sentence.'), 'This is the first sentence.');
  assert.equal(summary('Stop. That last message did not land.'), 'Stop. That last message did not land.');
  assert.ok(summary('x'.repeat(300)).length <= 110);
});

test('merge removes uninstalled skills and keeps built-in ones', () => {
  const G = merge(curated(), ['loop'], state(['three-a', 'beads:beads', 'beads:ready']));
  const list = names(G);
  assert.ok(list.includes('loop'));
  assert.ok(!list.includes('gone-skill'));
  assert.ok(!list.includes('beads:old'));
  assert.deepEqual(G.find(g => g.id === 'coding').groups[0][1][0][2].sub, ['a']);
  assert.equal(G.find(g => g.id === 'video').groups.length, 0, 'an emptied group is dropped');
});

test('merge shows an unplaced skill under Needs sorting in the keyword gate', () => {
  const s = state(['three-a', 'beads:beads', 'cutter']);
  s.found.set('cutter', { desc: 'Trim video.', s: 'OM' });
  const G = merge(curated(), ['loop'], s);
  const group = G.find(g => g.id === 'video').groups.find(([t]) => t === 'Needs sorting');
  assert.deepEqual(group[1], [['cutter', 'Trim video.', { s: 'OM' }]]);
});

test('merge files a placed skill in its chosen gate and group with its short line', () => {
  const s = state(['cutter']);
  s.found.set('cutter', { desc: 'Trim video.', s: 'OM' });
  const G = merge(curated(), [], s, { cutter: { gate: 'coding', group: 'Stacks', line: 'Cuts clips.' } });
  assert.deepEqual(G.find(g => g.id === 'coding').groups.find(([t]) => t === 'Stacks')[1], [['cutter', 'Cuts clips.', { s: 'OM' }]]);
  assert.ok(!G.some(g => g.groups.some(([t]) => t === 'Needs sorting')));
});

test('a placement naming a missing or connected gate falls back to Needs sorting', () => {
  for (const gate of ['nowhere', 'repos']) {
    const G = merge(curated(), [], state(['cutter']), { cutter: { gate, group: 'Connectors', line: 'x' } });
    assert.ok(G.find(g => g.id === 'automation').groups.some(([t]) => t === 'Needs sorting'));
  }
});

test('a skill that used up its tries stays in Needs sorting', () => {
  const G = merge(curated(), [], state(['cutter']), { cutter: { tries: 3 } });
  assert.ok(G.find(g => g.id === 'automation').groups.some(([t]) => t === 'Needs sorting'));
});

test('parsePlacements keeps only known skills, gates and groups, and cleans the line', () => {
  const reply = `Here you go: ${JSON.stringify([
    { name: 'good', gate: 'coding', group: 'Stacks', line: '<b>Clean</b> me' },
    { name: 'stranger', gate: 'coding', group: 'Stacks', line: 'x' },
    { name: 'bad-gate', gate: 'nowhere', group: 'Stacks', line: 'x' },
    { name: 'bad-group', gate: 'coding', group: 'Invented', line: 'x' },
    { name: 'conn', gate: 'repos', group: 'Connectors', line: 'x' },
    { name: 'no-line', gate: 'coding', group: 'Stacks', line: '' },
  ])}`;
  const out = parsePlacements(reply, ['good', 'bad-gate', 'bad-group', 'conn', 'no-line'], curated());
  assert.deepEqual(out, { good: { gate: 'coding', group: 'Stacks', line: 'bClean/b me' } });
  assert.throws(() => parsePlacements('I cannot help with that', ['good'], curated()));
});

test('the placement prompt offers real gates only and marks skill text as untrusted', () => {
  const p = placementPrompt(curated().map(g => ({ ...g, name: g.id, line: 'x' })), [{ name: 'a', description: 'b' }]);
  assert.match(p, /- coding .*"Stacks"/);
  assert.doesNotMatch(p, /- repos/);
  assert.match(p, /untrusted/);
});

test('a family with no members left disappears', () => {
  const G = merge(curated(), ['loop'], state(['beads:beads']));
  assert.ok(!G.find(g => g.id === 'coding').groups.length);
});

test('plugin sources are replaced but connectors are left alone', () => {
  const G = merge(curated(), [], state([]));
  const conn = G.find(g => g.conn);
  assert.deepEqual(conn.groups[0][1], [['fresh', 'src', { sub: ['x 1'] }]]);
  assert.equal(conn.groups[1][1][0][0], 'serena');
});

test('output is identical for identical input, so no empty commits happen', () => {
  const a = render(merge(curated(), ['loop'], state(['beads:beads'])));
  const b = render(merge(curated(), ['loop'], state(['beads:beads'])));
  assert.equal(a, b);
  assert.ok(a.startsWith('const G=') && a.endsWith(';\n'));
});

test('skillCount counts families by members and cards with their sub-commands', () => {
  assert.equal(skillCount(curated()), 2 + 2 + 3 + 1);
});

test('scan reads user skills, synced skills, plugins and domain folders', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
  const write = (p, t) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f; };
  const md = (n, d) => `---\nname: ${n}\ndescription: ${d}\n---\nbody`;
  const acct = '.account/claude';
  const plug = path.join(root, 'cache/p1');
  write(`${acct}/settings.json`, JSON.stringify({ enabledPlugins: { 'p1@m': true, 'off@m': false } }));
  write(`${acct}/plugins/installed_plugins.json`, JSON.stringify({ plugins: { 'p1@m': [{ installPath: plug, version: '1.0.0' }], 'off@m': [{ installPath: path.join(root, 'cache/off'), version: 'abcdef123456' }] } }));
  write(`${acct}/plugins/known_marketplaces.json`, JSON.stringify({ m: { source: { repo: 'o/m' } } }));
  write(`${acct}/skills/mine/SKILL.md`, md('mine', 'This one belongs to me here. More.'));
  write(`${acct}/skills/synced/acc/pdf/SKILL.md`, md('pdf', 'PDFs.'));
  write('cache/p1/.claude-plugin/plugin.json', JSON.stringify({ skills: './custom/', commands: './cmds/' }));
  write('cache/p1/custom/group/deep/SKILL.md', md('deep', 'Nested.'));
  write('cache/p1/cmds/go.md', '---\ndescription: Go now.\n---\n');
  write('cache/off/skills/hidden/SKILL.md', md('hidden', 'Off.'));
  write('Marketing Content/.claude/skills/ad/SKILL.md', md('ad', 'Ads.'));
  const { found, plugins } = scan(root);
  assert.deepEqual([...found.keys()].sort(), ['ad', 'anthropic-skills:pdf', 'mine', 'p1:deep', 'p1:go']);
  assert.equal(found.get('mine').desc, 'This one belongs to me here.');
  assert.equal(found.get('ad').s, 'MK');
  assert.deepEqual(plugins[0][2].sub, ['p1 1.0.0', 'off (off)']);
  fs.rmSync(root, { recursive: true });
});

test('plugin skills get GitHub links from their marketplace manifest, and bad repo names get none', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'));
  const write = (p, t) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  const md = n => `---\nname: ${n}\ndescription: Does ${n}.\n---\n`;
  const acct = '.account/claude';
  const cache = p => path.join(root, 'cache', p);
  write(`${acct}/settings.json`, JSON.stringify({ enabledPlugins: { 'p1@m': true, 'ext@m': true, 'bad@evil': true } }));
  write(`${acct}/plugins/installed_plugins.json`, JSON.stringify({ plugins: { 'p1@m': [{ installPath: cache('p1') }], 'ext@m': [{ installPath: cache('ext') }], 'bad@evil': [{ installPath: cache('bad') }] } }));
  write(`${acct}/plugins/known_marketplaces.json`, JSON.stringify({
    m: { source: { source: 'github', repo: 'o/m' }, installLocation: path.join(root, 'mk') },
    evil: { source: { source: 'github', repo: 'x/y"><script>' }, installLocation: path.join(root, 'ev') },
  }));
  write('mk/.claude-plugin/marketplace.json', JSON.stringify({ plugins: [{ name: 'p1', source: './plugins/p1' }, { name: 'ext', source: { source: 'url', url: 'https://github.com/a/b.git', sha: 'a'.repeat(40) } }] }));
  write('ev/.claude-plugin/marketplace.json', JSON.stringify({ plugins: [{ name: 'bad', source: './' }] }));
  write('cache/p1/skills/my skill/SKILL.md', md('deep'));
  write('cache/p1/commands/go.md', '---\ndescription: Go now.\n---\n');
  write('cache/ext/skills/e/SKILL.md', md('e'));
  write('cache/bad/skills/b/SKILL.md', md('b'));
  const { found } = scan(root);
  assert.equal(found.get('p1:deep').u, 'https://github.com/o/m/tree/HEAD/plugins/p1/skills/my%20skill');
  assert.equal(found.get('p1:go').u, 'https://github.com/o/m/blob/HEAD/plugins/p1/commands/go.md');
  assert.equal(found.get('ext:e').u, `https://github.com/a/b/tree/${'a'.repeat(40)}/skills/e`);
  assert.equal(found.get('bad:b').u, undefined);
  const G = merge([{ id: 'memory', groups: [['T', [['p1:deep', 'd', { pre: 'p1:', sub: ['go', 'none'] }]]]] }], ['p1:none'], { found: new Map([...found].filter(([n]) => n.startsWith('p1:'))), plugins: [] });
  assert.deepEqual(G[0].groups[0][1][0][2], { pre: 'p1:', sub: ['go', 'none'], su: [found.get('p1:go').u, 0], u: found.get('p1:deep').u });
  fs.rmSync(root, { recursive: true });
});

test('a git lookup that cannot run stops the scan instead of dropping links', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nogit-'));
  const write = (p, t) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  const acct = '.account/claude';
  write(`${acct}/settings.json`, '{}');
  write(`${acct}/plugins/installed_plugins.json`, '{"plugins":{}}');
  write(`${acct}/plugins/known_marketplaces.json`, '{}');
  const PATH = process.env.PATH;
  try {
    process.env.PATH = '';
    assert.throws(() => scan(root), /nothing published/);
  } finally {
    process.env.PATH = PATH;
    fs.rmSync(root, { recursive: true });
  }
});

test('hand links fill only skills that have no link, and only with GitHub URLs', () => {
  const found = new Map([['a', {}], ['b', { u: 'https://github.com/o/r/tree/HEAD/b' }], ['c', {}]]);
  addLinks(found, { a: 'https://github.com/x/y/tree/HEAD/a', b: 'https://github.com/x/y/tree/HEAD/b2', c: 'javascript:alert(1)', missing: 'https://github.com/x/y' });
  assert.equal(found.get('a').u, 'https://github.com/x/y/tree/HEAD/a');
  assert.equal(found.get('b').u, 'https://github.com/o/r/tree/HEAD/b');
  assert.equal(found.get('c').u, undefined);
  assert.ok(!found.has('missing'));
});

test('dead links are dropped, checked in full once a day, and not refetched until then', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const make = () => [{ id: 'x', groups: [['T', [['a', 'd', { u: 'U1' }], ['b', 'd', { pre: 'b:', sub: ['p', 'q'], su: ['U2', 'U3'], u: 'U4' }]]]] }];
  const asked = [];
  const gone = u => { asked.push(u); return Promise.resolve(u === 'U2' || u === 'U4'); };
  let G = make();
  const first = await dropDeadLinks(G, new Set(['U1', 'U2', 'U3', 'U4']), { date: '2000-01-01' }, gone);
  assert.deepEqual(asked.sort(), ['U1', 'U2', 'U3', 'U4'], 'a new day checks every link');
  assert.deepEqual(first.dead.sort(), ['U2', 'U4']);
  assert.deepEqual(G[0].groups[0][1][1][2], { pre: 'b:', sub: ['p', 'q'], su: [0, 'U3'] });
  assert.equal(first.state.date, today);
  asked.length = 0;
  G = make();
  const second = await dropDeadLinks(G, new Set(['U1', 'U3']), first.state, gone);
  assert.deepEqual(asked, [], 'known-dead and already-published links are not refetched the same day');
  assert.deepEqual(second.dead, []);
  assert.equal(G[0].groups[0][1][1][2].u, undefined, 'a known-dead link is still left out');
});

test('a workspace folder that is a GitHub clone links only the skills it tracks', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'domain-'));
  const write = (p, t) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  const acct = '.account/claude';
  write(`${acct}/settings.json`, '{}');
  write(`${acct}/plugins/installed_plugins.json`, '{"plugins":{}}');
  write(`${acct}/plugins/known_marketplaces.json`, '{}');
  write('OpenMontage/.claude/skills/kept/SKILL.md', '---\nname: kept\ndescription: Kept.\n---\n');
  write('OpenMontage/.claude/skills/local/SKILL.md', '---\nname: local\ndescription: Local.\n---\n');
  write('Marketing Content/.claude/skills/ad/SKILL.md', '---\nname: ad\ndescription: Ads.\n---\n');
  const git = (...a) => assert.equal(spawnSync('git', ['-C', path.join(root, 'OpenMontage'), ...a]).status, 0);
  git('init', '-q');
  git('remote', 'add', 'origin', 'https://github.com/o/OpenMontage.git');
  git('add', '.claude/skills/kept/SKILL.md');
  const { found } = scan(root);
  assert.equal(found.get('kept').u, 'https://github.com/o/OpenMontage/tree/HEAD/.claude/skills/kept');
  assert.equal(found.get('local').u, undefined, 'an untracked local skill gets no link');
  assert.equal(found.get('ad').u, undefined, 'a folder that is not a git repo gets no link');
  fs.rmSync(root, { recursive: true, force: true });
});
