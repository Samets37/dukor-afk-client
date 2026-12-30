const test = require('node:test');
const assert = require('node:assert/strict');
const { plainText, prepareDialogView, buildDialogNbt, readDialogRegistry, resolveDialogDefinition } = require('../src/core/dialog-utils.cjs');

test('flattens dialog title and rich text body', () => {
  assert.equal(plainText({ text: 'Giriş ', extra: [{ text: 'yap' }] }), 'Giriş yap');
  const view = prepareDialogView({ title: { text: 'Hesap doğrulama' }, body: [{ type: 'minecraft:plain_message', contents: { text: 'Parolanı gir.' } }] });
  assert.equal(view.title, 'Hesap doğrulama');
  assert.equal(view.body, 'Parolanı gir.');
});

test('normalizes text field and a dynamic command action', () => {
  const view = prepareDialogView({ title: 'Giriş', inputs: [{ type: 'minecraft:text', key: 'password', label: { text: 'Parola' }, max_length: 64 }], actions: [{ label: 'Giriş yap', action: { type: 'minecraft:dynamic/run_command', template: '/login $(password)' } }] });
  assert.equal(view.inputs[0].type, 'text');
  assert.equal(view.inputs[0].key, 'password');
  assert.equal(view.actions[0].supported, true);
});

test('builds correctly typed NBT values for form data', () => {
  const compound = buildDialogNbt({}, [{key:'remember',type:'boolean'},{key:'pin',type:'number_range',min:0,max:10},{key:'password',type:'text',maxLength:20}], {remember:true,pin:7,password:'sample'});
  assert.equal(compound.type,'compound');
  assert.equal(compound.value.remember.type,'byte');
  assert.equal(compound.value.remember.value,1);
  assert.equal(compound.value.pin.type,'int');
  assert.equal(compound.value.pin.value,7);
  assert.equal(compound.value.password.type,'string');
  assert.equal(compound.value.password.value,'sample');
});

test('disables unsupported action and field types', () => {
  assert.equal(prepareDialogView({actions:[{label:'Unsupported',action:{type:'minecraft:open_url',url:'https://example.com'}}]}).actions[0].supported,false);
  assert.equal(prepareDialogView({inputs:[{key:'x',type:'minecraft:item'}],actions:[{label:'Submit',action:{type:'minecraft:run_command',command:'/login'}}]}).actions[0].supported,false);
});

test('reads minecraft:dialog registry entries and ignores unrelated registries', () => {
  const entries = readDialogRegistry({
    id: 'minecraft:dialog',
    entries: [
      { key: 'minecraft:example', value: { type: 'compound', value: { title: { type: 'string', value: 'Example' } } } },
      { key: 'trueduels:register', value: { type: 'compound', value: { title: { type: 'string', value: 'Kayıt ol' } } } }
    ]
  });
  assert.equal(entries.length, 2);
  assert.equal(entries[1].key, 'trueduels:register');
  assert.equal(entries[1].index, 1);
  assert.equal(readDialogRegistry({ id: 'minecraft:dimension_type', entries: [] }), null);
});

test('resolves play-state Dialog registryEntryHolder indices as zero-based references', () => {
  const first = { type: 'compound', value: { title: { type: 'string', value: 'İlk kayıt formu' } } };
  const second = { type: 'compound', value: { title: { type: 'string', value: 'İkinci kayıt formu' } } };
  const registry = [
    { index: 0, key: 'teqsmp:register', value: first },
    { index: 1, key: 'trueduels:register', value: second }
  ];
  assert.deepEqual(resolveDialogDefinition({ dialog: { dialog: 0 } }, registry), first);
  assert.deepEqual(resolveDialogDefinition({ dialog: { dialog: 1 } }, registry), second);
});

test('resolves a namespaced Dialog registry key from a protocol holder', () => {
  const value = { type: 'compound', value: { title: { type: 'string', value: 'Kayıt ol' } } };
  const registry = [{ index: 0, key: 'teqsmp:register', value }];
  assert.deepEqual(resolveDialogDefinition({ dialog: { dialog: 'teqsmp:register' } }, registry), value);
});

test('resolves inline Dialog NBT and inline object definitions', () => {
  const tag = { type: 'compound', value: { title: { type: 'string', value: 'Inline' } } };
  assert.deepEqual(resolveDialogDefinition({ dialog: tag }), tag);
  const plain = { type: 'minecraft:multi_action', title: { text: 'Inline object' }, inputs: [] };
  assert.deepEqual(resolveDialogDefinition({ dialog: plain }), plain);
});

test('reports unresolved Dialog registry references instead of rendering an empty form', () => {
  assert.throws(
    () => resolveDialogDefinition({ dialog: { dialogId: 4 } }, []),
    /kayıtlı Dialog/
  );
});
