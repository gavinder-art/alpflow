// Exact find/replace edits for agent prompts and greetings.
const MIN_FIND_CHARS = 12;
const MAX_EDITS = 15;

const nfc = (s) => String(s ?? '').normalize('NFC');

function indexesOf(haystack, needle) {
  const out = [];
  if (!needle) return out;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    out.push(i);
    i = haystack.indexOf(needle, i + 1);
  }
  return out;
}

function applyEdits(text, edits, { minFind = MIN_FIND_CHARS } = {}) {
  const source = nfc(text);
  const errors = [];
  if (!Array.isArray(edits) || edits.length === 0) return { ok: true, text: source, errors, applied: 0 };
  if (edits.length > MAX_EDITS) {
    return { ok: false, text: source, errors: [{ index: -1, code: 'too_many_edits', message: `At most ${MAX_EDITS} edits per change.` }], applied: 0 };
  }

  const ranges = [];
  edits.forEach((edit, index) => {
    const find = nfc(edit?.find);
    const replace = nfc(edit?.replace);
    const required = Math.min(minFind, source.length);
    if (!find) {
      errors.push({ index, code: 'empty_find', message: `Edit ${index + 1}: the text to replace is empty.` });
      return;
    }
    if (find.length < required) {
      errors.push({ index, code: 'find_too_short', message: `Edit ${index + 1}: the text to replace is too short to be safe ("${find}"). Quote a longer exact phrase.` });
      return;
    }
    if (find === replace) {
      errors.push({ index, code: 'no_op', message: `Edit ${index + 1}: the replacement is identical to the original.` });
      return;
    }
    const hits = indexesOf(source, find);
    if (hits.length === 0) {
      errors.push({ index, code: 'not_found', message: `Edit ${index + 1}: this text was not found exactly: "${find.slice(0, 120)}"` });
      return;
    }
    if (hits.length > 1) {
      errors.push({ index, code: 'not_unique', message: `Edit ${index + 1}: this text appears ${hits.length} times; quote a longer phrase so it matches one place: "${find.slice(0, 120)}"` });
      return;
    }
    ranges.push({ index, start: hits[0], end: hits[0] + find.length, replace });
  });

  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start < ranges[i - 1].end) {
      errors.push({ index: ranges[i].index, code: 'overlap', message: `Edits ${ranges[i - 1].index + 1} and ${ranges[i].index + 1} overlap. Merge them into one edit.` });
    }
  }
  if (errors.length) return { ok: false, text: source, errors, applied: 0 };

  let out = source;
  for (let i = ranges.length - 1; i >= 0; i--) {
    const r = ranges[i];
    out = out.slice(0, r.start) + r.replace + out.slice(r.end);
  }
  return { ok: true, text: out, errors, applied: ranges.length };
}

function headingsUnchanged(before, after) {
  const h = (t) => String(t || '').split('\n').filter(l => /^##(?!#)\s/.test(l)).map(l => l.trim());
  const a = h(before);
  const b = h(after);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function changedShare(before, edits) {
  const len = Math.max(1, nfc(before).length);
  const touched = (edits || []).reduce((sum, e) => sum + Math.max(nfc(e?.find).length, nfc(e?.replace).length), 0);
  return Math.min(1, touched / len);
}

function describeEdits(edits, max = 6) {
  return (edits || []).slice(0, max).map(e => ({
    before: nfc(e.find).slice(0, 300),
    after: nfc(e.replace).slice(0, 300)
  }));
}

module.exports = {
  MIN_FIND_CHARS,
  MAX_EDITS,
  applyEdits,
  headingsUnchanged,
  changedShare,
  describeEdits
};
