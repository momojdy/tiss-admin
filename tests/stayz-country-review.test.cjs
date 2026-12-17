const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const source = readFileSync(join(__dirname, '../src/features/admin/screens/stayz/StayzCountryReview.tsx'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function reviewHarness({ canVerify = true, writeError = null, awaitingReview = false, published = false, coverMeasured, keepStale = false } = {}) {
  const values = [], effects = [], queued = [], calls = [];
  let cursor = 0, verification = null, moderation = awaitingReview ? 'in_review' : 'published';
  let allowed = canVerify;
  let mayRead = true;
  let mountedKey;
  const session = {userId: 'synthetic-reviewer'};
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
          published, moderation_status: moderation, location_version: 'version', verification_id: verification,
          market_id: verification ? 'market' : null, country_code: verification ? 'HT' : null,
          source_eligible: published && !!verification, cover_measured: coverMeasured }],
      }, error: null }) };
    }
    if (!writeError && !keepStale) {
      if (name === 'wantiss_stayz_verify_country_v1') verification = args.p_market === null ? null : 'review-' + calls.length;
      if (name === 'wantiss_stayz_review_decision_v1') {
        published = args.p_publish;
        moderation = published ? 'published' : 'paused';
      }
    }
    const result = Promise.resolve({error: writeError});
    return Object.assign(result, {abortSignal: () => result});
  };
  const element = (type, props, key) => ({ type, props, key });
  const modules = {
    react, 'react/jsx-runtime': { jsx: element, jsxs: element }, 'react-native': { View: 'View', Image: 'Image' },
    '../../lib/supabase': { supabase: { rpc } }, '../../state/access': { session, hasServerPermission: (_key, level) => level === 'view' ? mayRead : allowed },
    '../../state/db': { useDb: () => {} }, '../../ui/Card': { Section: 'Section' },
    '../../ui/Controls': { OutlineBtn: 'Button', Row: 'Row', SelectMenu: 'SelectMenu' },
    '../../ui/Lists': { ListRows: 'ListRows' }, '../../ui/Txt': { Txt: 'Text' },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(name => modules[name], module, module.exports);
  const render = () => {
    cursor = 0;
    const root = module.exports.StayzCountryReview();
    if (root.key !== mountedKey) {
      effects.forEach(effect => effect.cleanup?.());
      values.length = 0;
      effects.length = 0;
      mountedKey = root.key;
    }
    const view = typeof root.type === 'function' ? root.type(root.props) : root;
    queued.splice(0).forEach(effect => effect());
    return view;
  };
  return {
    calls, render, session, revoke() { allowed = false; }, denyRead() { mayRead = false; },
    async load() { render(); await new Promise(setImmediate); return render(); },
  };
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
  const verified = await review.load();
  assert.equal(row(verified).right, 'HT');
  assert.ok(nodes(verified).some(node => node.props.children === 'Property country verified.'));
  button(verified, 'Clear verification').props.onPress();
  const cleared = await review.load();
  assert.deepEqual(review.calls.findLast(call => call.name === 'wantiss_stayz_verify_country_v1').args,
    {p_listing: 'listing', p_version: 'version', p_previous: 'review-2', p_market: null});
  assert.equal(row(cleared).right, 'Country unverified');
  assert.ok(nodes(cleared).some(node => node.props.children === 'Property country verification cleared.'));
});

test('view-only staff see status without verification controls', async () => {
  const review = reviewHarness({ canVerify: false });
  row(await review.load()).onPress();
  assert.equal(picker(review.render()), undefined);
  assert.equal(button(review.render(), 'Verify country'), undefined);
});

test('changing accounts or losing the read grant clears the selected property before another read', async () => {
  const review = reviewHarness();
  row(await review.load()).onPress();
  assert.ok(picker(review.render()));
  review.session.userId = 'next-reviewer';
  assert.equal(picker(review.render()), undefined);
  assert.equal(nodes(review.render()).some(node => node.props.children === 'Fixture address'), false);
  row(await review.load()).onPress();
  assert.ok(picker(review.render()));
  review.denyRead();
  const denied = review.render();
  assert.equal(picker(denied), undefined);
  assert.ok(nodes(denied).some(node => node.props.children === 'Ecosystem access is required.'));
});

test('a conflicting verification is shown as a reload requirement', async () => {
  const review = reviewHarness({ writeError: { code: '40001' } });
  row(await review.load()).onPress();
  picker(review.render()).props.onChange('Haiti (HT)');
  await button(review.render(), 'Verify country').props.onPress();
  assert.ok(nodes(review.render()).some(node => node.props.children === 'This property changed. Reload before reviewing it again.'));
});

test('Admin confirms source approval, rejection and withdrawal through the same versioned decision', async () => {
  for (const {publish, withdrawn, action, confirmation, notice} of [
    {publish: true, withdrawn: false, action: 'Approve property',
      confirmation: 'Confirm publication', notice: 'Property published in Stayz.'},
    {publish: false, withdrawn: false, action: 'Reject submission',
      confirmation: 'Confirm rejection', notice: 'Submission rejected.'},
    {publish: false, withdrawn: true, action: 'Withdraw property',
      confirmation: 'Confirm withdrawal', notice: 'Property withdrawn from Stayz.'},
  ]) {
    const review = reviewHarness({ awaitingReview: !withdrawn, published: withdrawn });
    row(await review.load()).onPress();
    const first = button(review.render(), action);
    first.props.onPress();
    assert.equal(review.calls.length, 1);
    await button(review.render(), confirmation).props.onPress();
    assert.deepEqual(review.calls[1], {
      name: 'wantiss_stayz_review_decision_v1',
      args: { p_listing: 'listing', p_version: 'version', p_publish: publish },
    });
    assert.ok(nodes(await review.load()).some(node => node.props.children === notice));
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


test('a lost Stayz decision refresh cannot report success or restart a stale confirmation', async () => {
  const review = reviewHarness({ awaitingReview: true, keepStale: true });
  row(await review.load()).onPress();
  button(review.render(), 'Approve property').props.onPress();
  const confirm = button(review.render(), 'Confirm publication').props.onPress;
  confirm();
  const uncertain = await review.load();
  assert.ok(nodes(uncertain).some(node => node.props.children ===
    'The change could not be confirmed. Reload the property to check its current status.'));
  assert.ok(!nodes(uncertain).some(node => node.props.children === 'Property published in Stayz.'));
  assert.equal(button(uncertain, 'Confirm publication'), undefined);
  confirm();
  assert.equal(review.calls.filter(call => call.name === 'wantiss_stayz_review_decision_v1').length, 1);
  uncertain.props.right.props.onPress();
  row(await review.load()).onPress();
  assert.ok(button(review.render(), 'Approve property'));
});

test('an old Stayz confirmation cannot use a replaced staff account or revoked grant', async () => {
  for (const change of [review => { review.session.userId = 'next-staff'; }, review => review.revoke()]) {
    const review = reviewHarness({ awaitingReview: true });
    row(await review.load()).onPress();
    button(review.render(), 'Approve property').props.onPress();
    const confirm = button(review.render(), 'Confirm publication').props.onPress;
    change(review);
    confirm();
    await review.load();
    assert.equal(review.calls.filter(call => call.name === 'wantiss_stayz_review_decision_v1').length, 0);
  }
});
