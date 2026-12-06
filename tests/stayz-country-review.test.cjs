const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../src/features/admin/screens/stayz/StayzCountryReview.tsx'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function reviewHarness({ canVerify = true, writeError = null, awaitingReview = false, published = false, coverMeasured } = {}) {
  const values = [], effects = [], queued = [], calls = [];
  let cursor = 0, saved = false;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in values)) values[i] = initial;
      return [values[i], next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }];
    },
    useRef(initial) {
      const i = cursor++;
      return values[i] ??= { current: initial };
    },
    useEffect(run, deps) {
      const i = cursor++, old = effects[i];
      if (!old || deps.some((value, j) => value !== old.deps[j])) {
        queued.push(() => { old?.cleanup(); effects[i] = { deps, cleanup: run() }; });
      }
    },
  };
  const rpc = (name, args) => {
    calls.push({ name, args });
    if (name === 'wantiss_stayz_country_review_v1') {
      return { abortSignal: async () => ({ data: {
        markets: [{ id: 'market', code: 'HT', name: 'Haiti' }],
        properties: [{ id: 'listing', name: 'Property', location: 'Fixture address', latitude: 18, longitude: -72,
          published, moderation_status: awaitingReview ? 'in_review' : 'published', location_version: 'version', verification_id: saved ? 'review' : null,
          country_code: saved ? 'HT' : null, source_eligible: saved, cover_measured: coverMeasured }],
      }, error: null }) };
    }
    if (!writeError) saved = args.p_market !== null;
    return Promise.resolve({ error: writeError });
  };
  const element = (type, props) => ({ type, props });
  const modules = {
    react, 'react/jsx-runtime': { jsx: element, jsxs: element }, 'react-native': { View: 'View', Image: 'Image' },
    '../../lib/supabase': { supabase: { rpc } }, '../../state/access': { hasServerPermission: () => canVerify }, '../../ui/Card': { Section: 'Section' },
    '../../ui/Controls': { OutlineBtn: 'Button', Row: 'Row', SelectMenu: 'SelectMenu' },
    '../../ui/Lists': { ListRows: 'ListRows' }, '../../ui/Txt': { Txt: 'Text' },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(name => modules[name], module, module.exports);
  const render = () => {
    cursor = 0;
    const view = module.exports.StayzCountryReview();
    queued.splice(0).forEach(effect => effect());
    return view;
  };
  return { calls, render, async load() { render(); await new Promise(setImmediate); return render(); } };
}

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  return node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : [];
}
const button = (view, label) => nodes(view).find(node => node.type === 'Button' && node.props.children === label);
const picker = view => nodes(view).find(node => node.type === 'SelectMenu');
const row = view => nodes(view).find(node => node.type === 'ListRows').props.rows[0];

test('staff can verify a physical country and reopen the saved property', async () => {
  const review = reviewHarness();
  const first = await review.load();
  assert.equal(row(first).right, 'Country unverified');
  row(first).onPress();
  assert.equal(button(review.render(), 'Verify country').props.disabled, true);
  picker(review.render()).props.onChange('Haiti (HT)');
  await button(review.render(), 'Verify country').props.onPress();
  assert.deepEqual(review.calls[1], {
    name: 'wantiss_stayz_verify_country_v1',
    args: { p_listing: 'listing', p_version: 'version', p_previous: null, p_market: 'market' },
  });
  assert.equal(row(await review.load()).right, 'HT');
});

test('view-only staff see status without verification controls', async () => {
  const review = reviewHarness({ canVerify: false });
  row(await review.load()).onPress();
  assert.equal(picker(review.render()), undefined);
  assert.equal(button(review.render(), 'Verify country'), undefined);
});

test('a conflicting verification is shown as a reload requirement', async () => {
  const review = reviewHarness({ writeError: { code: '40001' } });
  row(await review.load()).onPress();
  picker(review.render()).props.onChange('Haiti (HT)');
  await button(review.render(), 'Verify country').props.onPress();
  assert.ok(nodes(review.render()).some(node => node.props.children === 'This property changed. Reload before reviewing it again.'));
});

test('Admin confirms source approval and withdrawal through the same versioned decision', async () => {
  for (const publish of [true, false]) {
    const review = reviewHarness({ awaitingReview: publish, published: !publish });
    row(await review.load()).onPress();
    const first = button(review.render(), publish ? 'Approve property' : 'Withdraw property');
    first.props.onPress();
    assert.equal(review.calls.length, 1);
    await button(review.render(), publish ? 'Confirm publication' : 'Confirm withdrawal').props.onPress();
    assert.deepEqual(review.calls[1], {
      name: 'wantiss_stayz_review_decision_v1',
      args: { p_listing: 'listing', p_version: 'version', p_publish: publish },
    });
  }
});

test('Admin labels cover measurement separately from property publication', async () => {
  for (const [measured, label] of [[true, 'Home cover measured'], [false, 'Home cover awaiting measurement']]) {
    const review = reviewHarness({ coverMeasured: measured, awaitingReview: true });
    row(await review.load()).onPress();
    assert.ok(nodes(review.render()).some(node => node.props.children === label));
    assert.ok(button(review.render(), 'Approve property'));
  }
});
