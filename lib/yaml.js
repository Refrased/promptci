'use strict';
/**
 * A small, zero-dependency YAML subset parser.
 *
 * Supported:
 *   - block mappings (key: value) nested by indentation (spaces only)
 *   - block sequences (- item), including sequences of mappings
 *   - scalars: plain, 'single-quoted', "double-quoted" (with \n \t \" \\ escapes)
 *   - numbers (int/float, incl. negative), true/false, null / ~
 *   - block scalars: | (literal) and > (folded), with optional - / + chomping
 *   - flow sequences [a, b] and flow mappings {a: 1, b: 2} (one line)
 *   - comments (# ...) and blank lines
 *
 * NOT supported (documented honestly in README):
 *   - anchors/aliases (&a / *a), merge keys (<<), tags (!!str)
 *   - multi-line plain scalars, complex keys (? key), multiple documents (---)
 *   - tabs for indentation
 */

class YamlError extends Error {
  constructor(message, line) {
    super(line ? `YAML error on line ${line}: ${message}` : `YAML error: ${message}`);
    this.name = 'YamlError';
    this.line = line;
  }
}

function stripComment(text) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inSingle) {
      if (c === "'") inSingle = false;
    } else if (inDouble) {
      if (c === '\\') i++;
      else if (c === '"') inDouble = false;
    } else if (c === "'") inSingle = true;
    else if (c === '"') inDouble = true;
    else if (c === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i).replace(/\s+$/, '');
    }
  }
  return text.replace(/\s+$/, '');
}

function parseDoubleQuoted(s, line) {
  let out = '';
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const n = s[++i];
      if (n === 'n') out += '\n';
      else if (n === 't') out += '\t';
      else if (n === 'r') out += '\r';
      else if (n === '"') out += '"';
      else if (n === '\\') out += '\\';
      else if (n === '/') out += '/';
      else if (n === 'u') {
        out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16));
        i += 4;
      } else if (n === undefined) throw new YamlError('unterminated escape in double-quoted string', line);
      else out += n;
    } else if (c === '"') {
      if (s.slice(i + 1).trim() !== '') throw new YamlError('trailing characters after quoted string', line);
      return out;
    } else out += c;
  }
  throw new YamlError('unterminated double-quoted string', line);
}

function splitFlow(inner, line) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (inSingle) { cur += c; if (c === "'") inSingle = false; continue; }
    if (inDouble) { cur += c; if (c === '\\') cur += inner[++i] ?? ''; else if (c === '"') inDouble = false; continue; }
    if (c === "'") inSingle = true;
    else if (c === '"') inDouble = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '' || parts.length) parts.push(cur.trim());
  return parts.filter((p) => p !== '');
}

function parseScalar(raw, line) {
  const s = raw.trim();
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True') return true;
  if (s === 'false' || s === 'False') return false;
  if (s.startsWith('"')) return parseDoubleQuoted(s, line);
  if (s.startsWith("'")) {
    if (!s.endsWith("'") || s.length < 2) throw new YamlError('unterminated single-quoted string', line);
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith('[')) {
    if (!s.endsWith(']')) throw new YamlError('unterminated flow sequence', line);
    const inner = s.slice(1, -1).trim();
    if (inner === '') return [];
    return splitFlow(inner, line).map((p) => parseScalar(p, line));
  }
  if (s.startsWith('{')) {
    if (!s.endsWith('}')) throw new YamlError('unterminated flow mapping', line);
    const inner = s.slice(1, -1).trim();
    const obj = {};
    if (inner === '') return obj;
    for (const part of splitFlow(inner, line)) {
      const idx = findKeyColon(part);
      if (idx === -1) throw new YamlError(`expected "key: value" in flow mapping, got "${part}"`, line);
      obj[parseKey(part.slice(0, idx), line)] = parseScalar(part.slice(idx + 1), line);
    }
    return obj;
  }
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return Number(s);
  if (/^[&*!]/.test(s)) throw new YamlError(`anchors, aliases and tags are not supported ("${s}")`, line);
  return s;
}

function parseKey(raw, line) {
  const s = raw.trim();
  if (s.startsWith('"')) return parseDoubleQuoted(s, line);
  if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s === '') throw new YamlError('empty key', line);
  return s;
}

/** Index of the ": " (or trailing ":") separating key from value, outside quotes/flow. */
function findKeyColon(s) {
  let inSingle = false;
  let inDouble = false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inSingle) { if (c === "'") inSingle = false; continue; }
    if (inDouble) { if (c === '\\') i++; else if (c === '"') inDouble = false; continue; }
    if (c === "'") inSingle = true;
    else if (c === '"') inDouble = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ':' && depth === 0 && (i === s.length - 1 || s[i + 1] === ' ')) return i;
  }
  return -1;
}

function parseYaml(text) {
  if (typeof text !== 'string') throw new YamlError('input must be a string');
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');

  // Pre-process into significant lines, keeping raw lines for block scalars.
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    if (/^\t/.test(raw) || /^ +\t/.test(raw)) throw new YamlError('tabs are not allowed for indentation', i + 1);
    const indent = raw.length - raw.replace(/^ +/, '').length;
    const content = stripComment(raw.slice(indent));
    if (content === '') continue;
    if (content === '---') {
      if (lines.length) throw new YamlError('multiple documents (---) are not supported', i + 1);
      continue;
    }
    if (content === '...') break;
    lines.push({ indent, content, line: i + 1, rawIndex: i });
  }
  if (!lines.length) return null;

  let pos = 0;

  function parseBlockScalar(header, parentIndent, lineNo, rawIndex) {
    const folded = header.startsWith('>');
    const chomp = header.includes('-') ? 'strip' : header.includes('+') ? 'keep' : 'clip';
    const collected = [];
    let blockIndent = null;
    let j = rawIndex + 1;
    for (; j < rawLines.length; j++) {
      const raw = rawLines[j];
      if (raw.trim() === '') { collected.push(''); continue; }
      const indent = raw.length - raw.replace(/^ +/, '').length;
      if (blockIndent === null) {
        if (indent <= parentIndent) break;
        blockIndent = indent;
      }
      if (indent < blockIndent) break;
      collected.push(raw.slice(blockIndent));
    }
    // Advance the significant-line cursor past consumed raw lines.
    while (pos < lines.length && lines[pos].rawIndex < j) pos++;
    while (collected.length && collected[collected.length - 1] === '') collected.pop();
    let body = folded
      ? collected.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ')
      : collected.join('\n');
    if (chomp === 'clip' && body !== '') body += '\n';
    if (chomp === 'keep' && body !== '') body += '\n';
    void lineNo;
    return body;
  }

  function parseNode(minIndent) {
    if (pos >= lines.length) return null;
    const first = lines[pos];
    if (first.indent < minIndent) return null;
    if (first.content === '-' || first.content.startsWith('- ')) return parseSequence(first.indent);
    if (findKeyColon(first.content) !== -1) return parseMapping(first.indent);
    // Lone scalar document / value.
    pos++;
    return parseScalar(first.content, first.line);
  }

  function parseMapping(indent) {
    const obj = {};
    while (pos < lines.length) {
      const cur = lines[pos];
      if (cur.indent !== indent) break;
      if (cur.content === '-' || cur.content.startsWith('- ')) break;
      const idx = findKeyColon(cur.content);
      if (idx === -1) throw new YamlError(`expected "key: value", got "${cur.content}"`, cur.line);
      const key = parseKey(cur.content.slice(0, idx), cur.line);
      const rest = cur.content.slice(idx + 1).trim();
      pos++;
      if (/^[|>][+-]?$/.test(rest)) {
        obj[key] = parseBlockScalar(rest, indent, cur.line, cur.rawIndex);
      } else if (rest !== '') {
        obj[key] = parseScalar(rest, cur.line);
      } else if (pos < lines.length && lines[pos].indent > indent) {
        obj[key] = parseNode(lines[pos].indent);
      } else if (
        pos < lines.length &&
        lines[pos].indent === indent &&
        (lines[pos].content === '-' || lines[pos].content.startsWith('- '))
      ) {
        // YAML allows sequences at the same indent as their parent key.
        obj[key] = parseSequence(indent);
      } else {
        obj[key] = null;
      }
    }
    return obj;
  }

  function parseSequence(indent) {
    const arr = [];
    while (pos < lines.length) {
      const cur = lines[pos];
      if (cur.indent !== indent) break;
      if (!(cur.content === '-' || cur.content.startsWith('- '))) break;
      const rest = cur.content === '-' ? '' : cur.content.slice(2).trim();
      const restIndent = indent + 2;
      if (rest === '') {
        pos++;
        if (pos < lines.length && lines[pos].indent > indent) arr.push(parseNode(lines[pos].indent));
        else arr.push(null);
      } else if (/^[|>][+-]?$/.test(rest)) {
        pos++;
        arr.push(parseBlockScalar(rest, indent, cur.line, cur.rawIndex));
      } else if (findKeyColon(rest) !== -1 && !rest.startsWith('{') && !rest.startsWith('[')) {
        // Mapping that starts on the "- key: value" line. Rewrite the current
        // line as a virtual mapping line at restIndent and parse a mapping.
        lines[pos] = { indent: restIndent, content: rest, line: cur.line, rawIndex: cur.rawIndex };
        arr.push(parseMapping(restIndent));
      } else {
        pos++;
        arr.push(parseScalar(rest, cur.line));
      }
    }
    return arr;
  }

  const result = parseNode(lines[0].indent);
  if (pos < lines.length) {
    throw new YamlError(`unexpected content "${lines[pos].content}" (check indentation)`, lines[pos].line);
  }
  return result;
}

module.exports = { parseYaml, YamlError };
