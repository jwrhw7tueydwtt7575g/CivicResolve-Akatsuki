// Hermes-safe CommonJS implementation for expo-router@55 (which expects CJS named exports
// from query-string@7), while root overrides pin query-string@10.0.1 to eliminate
// vulnerable decode-uri-component. Linear-time percent decoding avoids CWE-400/405/407 DoS.
function strictEncode(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase(),
  );
}

// Single-pass linear-time UTF-8 percent decoder (falls back to literal on invalid sequences).
function safeDecode(value) {
  if (typeof value !== "string") return "";
  const input = value.replace(/\+/g, " ");
  try {
    return decodeURIComponent(input);
  } catch {
    return input.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
  }
}

function extract(input) {
  const idx = input.indexOf("?");
  return idx === -1 ? "" : input.slice(idx + 1).split("#")[0];
}

function parse(query) {
  const ret = Object.create(null);
  if (typeof query !== "string") return ret;
  const trimmed = query.trim().replace(/^[?#&]/, "");
  if (!trimmed) return ret;
  for (const part of trimmed.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const rawKey = eq === -1 ? part : part.slice(0, eq);
    const rawVal = eq === -1 ? null : part.slice(eq + 1);
    const key = safeDecode(rawKey);
    const val = rawVal === null ? null : safeDecode(rawVal);
    if (ret[key] === undefined) ret[key] = val;
    else if (Array.isArray(ret[key])) ret[key].push(val);
    else ret[key] = [ret[key], val];
  }
  return ret;
}

function stringify(obj, options = {}) {
  if (!obj) return "";
  const enc = options.encode === false ? String : (v) => strictEncode(String(v));
  const keys = Object.keys(obj);
  if (options.sort !== false) keys.sort();
  const parts = [];
  for (const key of keys) {
    const val = obj[key];
    if (val === undefined) continue;
    if (val === null) {
      if (options.skipNull) continue;
      parts.push(enc(key));
      continue;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item === undefined) continue;
        if (item === null) {
          if (!options.skipNull) parts.push(enc(key));
        } else {
          parts.push(enc(key) + "=" + enc(item));
        }
      }
    } else if (options.skipEmptyString && val === "") {
      continue;
    } else {
      parts.push(enc(key) + "=" + enc(val));
    }
  }
  return parts.join("&");
}

function parseUrl(input, options) {
  const [withoutHash, hash] = input.split("#");
  const idx = withoutHash.indexOf("?");
  const url = idx === -1 ? withoutHash : withoutHash.slice(0, idx);
  const query = parse(extract(withoutHash), options);
  return { url, query, ...(hash !== undefined ? { fragmentIdentifier: hash } : {}) };
}

function stringifyUrl(object, options) {
  const [base, hash] = object.url.split("#");
  const q = stringify({ ...parse(extract(base)), ...object.query }, options);
  return (
    (base.split("?")[0] || "") +
    (q ? "?" + q : "") +
    (hash !== undefined ? "#" + hash : "")
  );
}

function pick(url, filter, options) {
  const parsed = parseUrl(url, options);
  const out = {};
  for (const [k, v] of Object.entries(parsed.query)) {
    if (Array.isArray(filter) ? filter.includes(k) : filter(k, v)) out[k] = v;
  }
  return stringifyUrl({ ...parsed, query: out }, options);
}

function exclude(url, filter, options) {
  const predicate = Array.isArray(filter)
    ? (k) => !filter.includes(k)
    : (k, v) => !filter(k, v);
  return pick(url, predicate, options);
}

module.exports = { extract, parse, stringify, parseUrl, stringifyUrl, pick, exclude };
