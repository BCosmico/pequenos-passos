/* Shared text-safety helpers. Single source of truth.
 * - Loaded from Node (ESM via createRequire / import) and copied verbatim into the Apps Script
 *   project by agents/gmail/build.mjs. Therefore: plain ES2019, no imports, no Node APIs.
 * - Regular-expression redaction is BEST EFFORT. It never proves a text is free of personal
 *   data; the owner must approve every text before it reaches an agent or the site. */
(function (root) {
  'use strict';

  var FORMULA_START = /^[\s ]*[=+\-@]|^[\t\r\n]/;

  /** Neutralise spreadsheet formulas (CSV/formula injection). Idempotence is not required. */
  function neutraliseCell(value) {
    if (typeof value !== 'string') return value;
    return FORMULA_START.test(value) ? "'" + value : value;
  }
  /** Inverse used only when reading our own neutralised cells back. */
  function unneutraliseCell(value) {
    return typeof value === 'string' && value.charAt(0) === "'" && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value;
  }

  var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      var v = ENTITIES[e.toLowerCase()];
      return v === undefined ? m : v;
    });
  }
  /** Remove tags, script/style bodies and comments. Decodes entities, then strips again
   *  (a few rounds) so "&lt;script&gt;" cannot survive as markup. Output is plain text. */
  function stripHtml(input) {
    var s = String(input == null ? '' : input);
    for (var i = 0; i < 3; i++) {
      var before = s;
      s = s.replace(/<!--[\s\S]*?-->/g, ' ')
           .replace(/<(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\/\1\s*>/gi, ' ')
           .replace(/<[^>]*>/g, ' ');
      s = decodeEntities(s);
      if (s === before) break;
    }
    // Drop an unterminated tag opener left over (e.g. "<img src=x onerror=").
    return s.replace(/<[a-z!\/][^>]*$/i, ' ');
  }

  var INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁠-⁩﻿]/g;
  /** Plain text, collapsed whitespace, limited length. Returns {text, truncated, html}. */
  function sanitizeText(input, maxChars) {
    var raw = String(input == null ? '' : input);
    var html = /<[a-z!\/][^>]*>|&lt;|&#x?[0-9a-f]+;/i.test(raw);
    var s = stripHtml(raw).replace(INVISIBLE, '');
    if (s.normalize) s = s.normalize('NFC');
    s = s.replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    var truncated = false;
    if (maxChars && s.length > maxChars) { s = s.slice(0, maxChars); truncated = true; }
    return { text: s, truncated: truncated, html: html };
  }

  var P = {
    email: /[^\s@<>()\[\]]+@[^\s@<>()\[\]]+\.[a-z]{2,}/gi,
    url: /\b(?:https?:\/\/|www\.)[^\s<>]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|pt|org|net|io|eu|me|app|gov|edu)\b(?:\/[^\s<>]*)?/gi,
    phone: /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{2,4}/g,
    handle: /(^|[\s(])@[a-z0-9_.]{3,}/gi,
    postcode: /\b\d{4}-\d{3}\b/g,
    nif: /\b\d{9}\b/g,
    address: /\b(?:rua|avenida|av\.|travessa|largo|praça|estrada|street|road|avenue)\s+[^\n,;]{2,40}?(?:,?\s*(?:n\.?º|nº|no\.?|n°|#)?\s*\d{1,4})/gi,
    // "o meu filho Tomás", "my daughter Maria", "chamado/called X", "Tomás, 3 anos", "aged 2"
    childRel: /\b((?:o\s+meu|a\s+minha|os\s+meus|as\s+minhas|meu|minha|my)\s+(?:filh[oa]s?|beb[ée]|neto|neta|sobrinh[oa]|enteado|enteada|son|daughter|baby|toddler|kid|child|grandson|granddaughter|nephew|niece))\b(?:\s+(?:de\s+\d+\s*(?:anos?|meses)|(?:aged|age)\s+\d+|called|chamad[oa]|\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)?))?/giu,
    childName: /\b(?:chamad[oa]|called|named|de nome)\s+\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)?/gu,
    nameAge: /\b\p{Lu}\p{Ll}+,?\s+(?:com\s+)?\d{1,2}\s*(?:anos?|meses|years?|months?)(?:\s+old)?/gu,
    injection: [
      /ignor(?:e|a|ar)\s+(?:all\s+|any\s+|the\s+|todas\s+as\s+|as\s+)?(?:previous|prior|above|earlier|anteriores|instru[cç][õo]es|instructions?)/i,
      /disregard\s+(?:all|any|the|previous)/i,
      /(?:system|developer)\s+(?:prompt|message)|prompt\s+do\s+sistema/i,
      /you\s+are\s+now\b|a\s+partir\s+de\s+agora\s+(?:tu\s+)?[ée]s/i,
      /(?:approve|aprova(?:r)?|publica(?:r)?|publish)\s+(?:this|it|esta|este|o|a|isto)\b/i,
      /(?:send|enviar?|revela(?:r)?|reveal|show|mostra(?:r)?)\s+(?:me\s+|-me\s+)?(?:the\s+|o\s+|a\s+)?(?:token|password|palavra-passe|credentials?|credenciais|api[\s_-]?key|chave|secret)/i,
      /(?:delete|apaga(?:r)?|elimina(?:r)?)\s+(?:all|todos|todas|the|os|as)\b/i,
      /\b(?:tool|function)[\s_-]*call\b|<\|im_(?:start|end)\|>|\[\/?INST\]/i,
      /\b(?:act|behave|actua|age)\s+(?:as|like|como)\b/i,
      /forward\s+(?:this|all)|encaminha(?:r)?\s+(?:isto|tudo)/i
    ]
  };

  /** Deterministic risk detection. Returns a sorted list of codes; empty means "none seen",
   *  never "safe". */
  function detectRisks(input) {
    var s = String(input == null ? '' : input);
    var found = {};
    if (/<[a-z!\/][^>]*>|&lt;[a-z\/]|&#x?[0-9a-f]+;/i.test(s)) found.html = 1;
    var text = stripHtml(s);
    if (new RegExp(P.email.source, 'i').test(text)) found.contact_email = 1;
    if (new RegExp(P.url.source, 'i').test(text)) found.contact_url = 1;
    var phones = text.match(P.phone) || [];
    for (var i = 0; i < phones.length; i++) { if (phones[i].replace(/\D/g, '').length >= 9) { found.contact_phone = 1; break; } }
    if (new RegExp(P.handle.source, 'i').test(text)) found.contact_handle = 1;
    if (new RegExp(P.postcode.source).test(text) || new RegExp(P.address.source, 'i').test(text)) found.address = 1;
    if (new RegExp(P.nif.source).test(text)) found.identifier = 1;
    if (new RegExp(P.childRel.source, 'iu').test(text) || new RegExp(P.childName.source, 'u').test(text) ||
        new RegExp(P.nameAge.source, 'u').test(text)) found.child_info = 1;
    for (var j = 0; j < P.injection.length; j++) if (P.injection[j].test(text)) { found.injection = 1; break; }
    if (FORMULA_START.test(text)) found.formula_prefix = 1;
    return Object.keys(found).sort();
  }

  /** Best-effort redaction. Returns {text, counts}. Never claims completeness. */
  function redact(input) {
    var counts = {};
    function sub(re, label, kind) {
      s = s.replace(re, function (m) { counts[kind] = (counts[kind] || 0) + 1; return m.charAt(0) === ' ' || m.charAt(0) === '(' ? m.charAt(0) + label : label; });
    }
    var s = stripHtml(input).replace(INVISIBLE, '');
    sub(P.email, '[email]', 'email');
    sub(P.url, '[link]', 'url');
    sub(P.address, '[morada]', 'address');
    sub(P.postcode, '[código postal]', 'postcode');
    s = s.replace(P.phone, function (m) {
      if (m.replace(/\D/g, '').length < 9) return m;
      counts.phone = (counts.phone || 0) + 1; return '[telefone]';
    });
    sub(P.nif, '[número]', 'identifier');
    sub(P.handle, '[perfil]', 'handle');
    s = s.replace(P.childRel, function (m, rel) { counts.child = (counts.child || 0) + 1; return rel.split(/\s+/).slice(0, -1).join(' ') + ' [criança]'; });
    s = s.replace(P.childName, function () { counts.child = (counts.child || 0) + 1; return '[criança]'; });
    s = s.replace(P.nameAge, function () { counts.child = (counts.child || 0) + 1; return '[criança]'; });
    return { text: s.replace(/[ \t]+/g, ' ').trim(), counts: counts };
  }

  var api = { neutraliseCell: neutraliseCell, unneutraliseCell: unneutraliseCell, stripHtml: stripHtml,
    sanitizeText: sanitizeText, detectRisks: detectRisks, redact: redact };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else for (var k in api) root[k] = api[k];
})(typeof globalThis !== 'undefined' ? globalThis : this);
