// Tests for input hardening.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';
import { parseXml, XmlParseError } from '../src/core/xml.js';

test('documents that declare XML entities are refused (billion laughs, external entities)', () => {
  const bomb = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><lolz>&lol2;</lolz>';
  assert.throws(() => parseXml(bomb), (e) => e instanceof XmlParseError && /declares XML entities/.test(e.message));
  const xxe = '<!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><r>&x;</r>';
  assert.throws(() => parseXml(xxe), XmlParseError);
});

test('normal documents still parse, including text that mentions DOCTYPE or ENTITY', () => {
  assert.equal(parseXml('<?xml version="1.0"?><!-- <!ENTITY x> --><Invoice><a>&lt;!ENTITY</a></Invoice>').documentElement.localName, 'Invoice');
  assert.equal(parseXml('<r><![CDATA[<!DOCTYPE x [<!ENTITY y "z">]>]]></r>').documentElement.localName, 'r');
  assert.equal(parseXml('<!DOCTYPE r><r/>').documentElement.localName, 'r');
});
