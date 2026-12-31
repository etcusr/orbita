const test=require('node:test');
const assert=require('node:assert/strict');
const Keys=require('../src/keys');
test('the number row and keypad always play the same eight slots',()=>{
  for (const prefix of ['Digit','Numpad']) for(let i=1;i<=8;i++) for(let mode=0;mode<3;mode++) {
    assert.equal(Keys.number({code:prefix+i},mode),i-1);
    assert.equal(Keys.number({code:prefix+i,shiftKey:true,key:'!'},mode),i-1);
  }
  for(const key of ['0','9','Tab','ArrowDown']) assert.equal(Keys.number({key}),-1);
});
test('Russian and Latin letter labels share physical keys, with a fallback for missing codes',()=>{
  for(let i=0;i<8;i++){
    const code='Key'+Keys.layouts[1][i];
    assert.equal(Keys.number({code},0),-1);
    for(let mode=1;mode<=2;mode++) {
      const key=Keys.layouts[mode][i].toLowerCase();
      assert.equal(Keys.number({code,key},mode),i);
      assert.equal(Keys.number({key},mode),i);
    }
  }
});
test('browser and input method shortcuts are left alone',()=>{
  for (const mod of ['altKey','ctrlKey','metaKey','isComposing']) {
    assert.equal(Keys.number({code:'Digit5',[mod]:true}),-1);
    assert.equal(Keys.number({code:'KeyA',[mod]:true},1),-1);
  }
});
