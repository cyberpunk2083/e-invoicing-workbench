// Entry point: wires embedded data, rule sets and views into the application shell.
import css from './ui/styles.css';
import structure from '../data/ubl-structure.json' with { type: 'json' };
import ciiStructure from '../data/cii-structure.json' with { type: 'json' };
import { RULESETS, SAMPLES, BUILD_INFO } from './generated/bundle-data.js';
import { RuleSetRegistry } from './validation/engine.js';
import { App } from './ui/app.js';

import dashboard from './ui/views/dashboard.js';
import viewer from './ui/views/viewer.js';
import validator from './ui/views/validator.js';
import batch from './ui/views/batch.js';
import generator from './ui/views/generator.js';
import explorer from './ui/views/explorer.js';
import compare from './ui/views/compare.js';
import schematron from './ui/views/schematron.js';
import rules from './ui/views/rules.js';
import ublref from './ui/views/ublref.js';
import mapping from './ui/views/mapping.js';
import codelists from './ui/views/codelists.js';
import vat from './ui/views/vat.js';
import settings from './ui/views/settings.js';

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const registry = new RuleSetRegistry();
for (const r of RULESETS) {
  // Peppol rules only apply to documents that claim Peppol BIS (or a Peppol-based CIUS) in BT-24.
  const appliesTo = r.id.startsWith('peppol') ? (customization) => /peppol\.eu|urn:peppol:/i.test(customization) : null;
  registry.add({ ...r, builtin: true, appliesTo });
}

const app = new App({
  views: [dashboard, viewer, validator, batch, generator, explorer, compare, schematron, rules, ublref, mapping, codelists, vat, settings],
  registry, structure, ciiStructure, samples: SAMPLES, buildInfo: BUILD_INFO,
});
window.eiw = app; // handy for debugging from the console
app.start(document.getElementById('app'));
