function runPreflight(rawContent) {
  const LIMITS = { description: 1024, body: 65536, name: 64 };
  const content = typeof rawContent === 'string' ? rawContent.replace(/\r\n?/g, '\n') : '';
  const checks = [];
  const add = (id, severity, message, line) => {
    const c = { id, severity, message };
    if (typeof line === 'number') c.line = line;
    checks.push(c);
  };
  const cpLen = (s) => Array.from(s || '').length;
  const lines = content.split('\n');

  const HIDDEN = {
    0x200b: 'ZERO WIDTH SPACE', 0x200c: 'ZERO WIDTH NON-JOINER', 0x200d: 'ZERO WIDTH JOINER',
    0x2060: 'WORD JOINER', 0xfeff: 'ZERO WIDTH NO-BREAK SPACE / BOM', 0x00ad: 'SOFT HYPHEN',
    0x180e: 'MONGOLIAN VOWEL SEPARATOR', 0x200e: 'LEFT-TO-RIGHT MARK', 0x200f: 'RIGHT-TO-LEFT MARK',
    0x202a: 'LEFT-TO-RIGHT EMBEDDING', 0x202b: 'RIGHT-TO-LEFT EMBEDDING', 0x202c: 'POP DIRECTIONAL FORMATTING',
    0x202d: 'LEFT-TO-RIGHT OVERRIDE', 0x202e: 'RIGHT-TO-LEFT OVERRIDE', 0x2066: 'LEFT-TO-RIGHT ISOLATE',
    0x2067: 'RIGHT-TO-LEFT ISOLATE', 0x2068: 'FIRST STRONG ISOLATE', 0x2069: 'POP DIRECTIONAL ISOLATE'
  };
  const hiddenFound = [];
  lines.forEach((ln, i) => {
    for (const ch of ln) {
      const cp = ch.codePointAt(0);
      if (HIDDEN[cp] || (cp >= 0xe0000 && cp <= 0xe007f)) {
        hiddenFound.push({ line: i + 1, code: 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'), name: HIDDEN[cp] || 'TAG CHARACTER' });
      }
    }
  });
  const clean = content.replace(/^\uFEFF/, '');
  const cleanLines = clean.split('\n');

  let frontmatterOk = false;
  let fmEnd = -1;
  const fields = {};
  let name = '';
  let description = '';
  let body = '';
  let bodyStartLine = 1;

  if (!content.trim()) {
    add('content-present', 'blocked', 'No SKILL.md content was provided.');
  } else if (cleanLines[0].trim() !== '---') {
    add('frontmatter-present', 'blocked', 'SKILL.md must start with a YAML frontmatter block opened by "---" on line 1.', 1);
    body = clean;
  } else {
    for (let i = 1; i < cleanLines.length; i++) {
      if (cleanLines[i].trim() === '---') { fmEnd = i; break; }
    }
    if (fmEnd === -1) {
      add('frontmatter-present', 'blocked', 'Frontmatter is opened with "---" but never closed with a second "---" line.', 1);
    } else {
      const fmLines = cleanLines.slice(1, fmEnd);
      const yamlErrors = [];
      const seen = {};
      let current = null;
      let blockMode = null;
      for (let j = 0; j < fmLines.length; j++) {
        const line = fmLines[j];
        const lineNo = j + 2;
        if (/^\t/.test(line) || /^ *\t/.test(line)) { yamlErrors.push({ line: lineNo, msg: 'Tab used for indentation (YAML only allows spaces).' }); continue; }
        if (!line.trim() || /^\s*#/.test(line)) { if (blockMode && current) fields[current].push(''); continue; }
        if (/^\s/.test(line)) {
          if (!current) { yamlErrors.push({ line: lineNo, msg: 'Indented line with no parent key.' }); continue; }
          fields[current].push(line.trim());
          continue;
        }
        const m = line.match(/^([A-Za-z0-9_.-]+)\s*:(?:\s+(.*)|\s*)$/);
        if (!m) { yamlErrors.push({ line: lineNo, msg: 'Line is not a valid "key: value" YAML entry: ' + line.slice(0, 80) }); current = null; continue; }
        const key = m[1];
        let val = (m[2] || '').trim();
        if (seen[key]) yamlErrors.push({ line: lineNo, msg: 'Duplicate key "' + key + '".' });
        seen[key] = true;
        current = key;
        blockMode = null;
        if (/^[|>][+-]?\d*$/.test(val)) { blockMode = val[0]; fields[key] = []; fields[key].mode = blockMode; continue; }
        if (val.startsWith('"')) {
          if (!/^"(?:[^"\\]|\\.)*"\s*(#.*)?$/.test(val)) yamlErrors.push({ line: lineNo, msg: 'Unclosed or malformed double-quoted value for "' + key + '".' });
          else { try { val = JSON.parse(val.replace(/\s*#.*$/, '')); } catch (e) { val = val.replace(/^"|"\s*$/g, ''); } }
          fields[key] = [val]; fields[key].quoted = true; continue;
        }
        if (val.startsWith("'")) {
          if (!/^'(?:[^']|'')*'\s*(#.*)?$/.test(val)) yamlErrors.push({ line: lineNo, msg: 'Unclosed or malformed single-quoted value for "' + key + '".' });
          else val = val.replace(/\s*#.*$/, '').slice(1, -1).replace(/''/g, "'");
          fields[key] = [val]; fields[key].quoted = true; continue;
        }
        if (/^[@`%]/.test(val)) yamlErrors.push({ line: lineNo, msg: 'Value for "' + key + '" starts with a reserved YAML character ("' + val[0] + '"); wrap it in quotes.' });
        if (/:\s/.test(val) && !/^[\[{]/.test(val)) yamlErrors.push({ line: lineNo, msg: 'Unquoted value for "' + key + '" contains ": " which breaks YAML parsing; wrap the value in quotes.' });
        if (/\s#/.test(val)) val = val.replace(/\s+#.*$/, '');
        fields[key] = val === '' ? [] : [val];
      }
      const valueOf = (key) => {
        const v = fields[key];
        if (!v) return undefined;
        if (v.mode === '|') return v.join('\n').trim();
        return v.filter((x) => x !== '').join(' ').trim();
      };
      if (yamlErrors.length) {
        yamlErrors.slice(0, 10).forEach((e) => add('frontmatter-yaml', 'blocked', 'Invalid YAML frontmatter: ' + e.msg, e.line));
      } else {
        frontmatterOk = true;
        add('frontmatter-present', 'passed', 'YAML frontmatter is present and parses.', 1);
      }
      name = valueOf('name') || '';
      description = valueOf('description') || '';
      Object.keys(fields).forEach((k) => { fields[k] = valueOf(k); });
      body = cleanLines.slice(fmEnd + 1).join('\n');
      bodyStartLine = fmEnd + 2;
    }
  }

  const lineOfKey = (key) => { const idx = cleanLines.findIndex((l, i) => i > 0 && (fmEnd === -1 || i < fmEnd) && new RegExp('^' + key + '\\s*:').test(l)); return idx >= 0 ? idx + 1 : undefined; };

  if (content.trim() && fmEnd !== -1) {
    if (!name) add('name-required', 'blocked', 'Frontmatter is missing a non-empty "name" field.', lineOfKey('name'));
    else {
      add('name-required', 'passed', '"name" is present.', lineOfKey('name'));
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) add('name-format', 'blocked', '"name" must use only lowercase letters, numbers and single hyphens (got "' + name.slice(0, 80) + '").', lineOfKey('name'));
      else add('name-format', 'passed', '"name" uses lowercase letters, numbers and hyphens.', lineOfKey('name'));
      if (cpLen(name) > LIMITS.name) add('name-length', 'warning', '"name" is ' + cpLen(name) + ' characters; keep it to ' + LIMITS.name + ' or fewer.', lineOfKey('name'));
    }
    if (!description) add('description-required', 'blocked', 'Frontmatter is missing a non-empty "description" field.', lineOfKey('description'));
    else {
      add('description-required', 'passed', '"description" is present.', lineOfKey('description'));
      const dl = cpLen(description);
      if (dl > LIMITS.description) add('description-length', 'blocked', '"description" is ' + dl + ' characters; the limit is ' + LIMITS.description + '.', lineOfKey('description'));
      else add('description-length', 'passed', '"description" is ' + dl + ' / ' + LIMITS.description + ' characters.', lineOfKey('description'));
    }
  }

  if (content.trim()) {
    const bl = cpLen(body);
    if (bl > LIMITS.body) add('body-length', 'blocked', 'Markdown body is ' + bl + ' characters; the limit is ' + LIMITS.body + '.', bodyStartLine);
    else if (fmEnd !== -1) add('body-length', 'passed', 'Markdown body is ' + bl + ' / ' + LIMITS.body + ' characters.', bodyStartLine);
    if (fmEnd !== -1) {
      if (!body.replace(/[\s\u200b\u200c\u200d\u2060\ufeff]/g, '')) add('body-present', 'blocked', 'There are no instructions below the frontmatter.', bodyStartLine);
      else add('body-present', 'passed', 'Instructions are present below the frontmatter.', bodyStartLine);
    }
  }

  if (hiddenFound.length) {
    const sample = hiddenFound.slice(0, 5).map((h) => h.code + ' ' + h.name + ' (line ' + h.line + ')').join('; ');
    add('hidden-unicode', 'warning', 'Found ' + hiddenFound.length + ' hidden Unicode character(s): ' + sample + (hiddenFound.length > 5 ? '; ...' : '') + '.', hiddenFound[0].line);
  } else if (content.trim()) {
    add('hidden-unicode', 'passed', 'No zero-width or bidi control characters found.');
  }

  const links = [];
  const linkRe = /https?:\/\/[^\s)<>\]"'`]+/g;
  lines.forEach((ln, i) => { let m; while ((m = linkRe.exec(ln))) links.push({ url: m[0].replace(/[.,;:!?]+$/, ''), line: i + 1 }); });
  if (links.length) {
    const uniq = [...new Set(links.map((l) => l.url))];
    add('external-links', 'warning', 'Contains ' + uniq.length + ' external link(s); Skill Sync will ask for confirmation before syncing: ' + uniq.slice(0, 5).join(', ') + (uniq.length > 5 ? ', ...' : '') + '.', links[0].line);
  } else if (content.trim()) {
    add('external-links', 'passed', 'No external links found.');
  }

  const scriptRe = /(?:^|[\s`(\["'])((?:\.{0,2}\/)?(?:[\w.-]+\/)*[\w.-]+\.(?:py|sh|bash|zsh|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd|php|go))(?=$|[\s`)\]"',;:])/i;
  const cmdRe = /(?:^|[\s`$])(?:python3?|node|bash|sh|zsh|deno|bun|ruby|perl|pwsh|powershell)\s+(?:-\S+\s+)*(?:\.{0,2}\/)?[\w.-]*(?:\/[\w.-]+)*\.(?:py|sh|bash|js|mjs|cjs|ts|rb|pl|ps1)\b/;
  const scriptHits = [];
  lines.forEach((ln, i) => {
    if (/https?:\/\//.test(ln) && !cmdRe.test(ln)) return;
    const m1 = ln.match(scriptRe);
    const m2 = ln.match(cmdRe);
    if (m1 || m2) scriptHits.push({ line: i + 1, ref: (m1 ? m1[1] : m2[0]).trim() });
  });
  if (scriptHits.length) {
    add('local-scripts', 'warning', 'References local scripts (' + [...new Set(scriptHits.map((s) => s.ref))].slice(0, 5).join(', ') + '). n8n never executes scripts from a skill, even when all files sync; move this logic into an n8n workflow.', scriptHits[0].line);
  } else if (content.trim()) {
    add('local-scripts', 'passed', 'No local script references found.');
  }

  const status = checks.some((c) => c.severity === 'blocked') ? 'Blocked' : checks.some((c) => c.severity === 'warning') ? 'Warning' : 'Passed';
  return {
    preflightStatus: status,
    checks,
    frontmatter: { valid: frontmatterOk, name, description, fields },
    stats: {
      totalChars: cpLen(content),
      nameChars: cpLen(name),
      descriptionChars: cpLen(description),
      bodyChars: cpLen(body),
      limits: LIMITS,
      hiddenUnicodeCount: hiddenFound.length,
      externalLinkCount: [...new Set(links.map((l) => l.url))].length,
      scriptReferenceCount: scriptHits.length
    }
  };
}
