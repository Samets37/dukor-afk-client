const test = require('node:test');
const assert = require('node:assert/strict');
const { plainText, prepareDialogView, buildDialogNbt } = require('../src/core/dialog-utils.cjs');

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
