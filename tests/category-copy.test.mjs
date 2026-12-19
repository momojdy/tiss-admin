import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync('src/features/admin/screens/general/categoryCopy.ts','utf8');
const {categoryCopy,categoryName}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
test('category display changes without changing category data',()=>{
 const node=Object.freeze({name_en:'Trousers',name_ht:'Pantalon',name_zh_hans:'长裤',name_es:' '});
 assert.equal(categoryName('ht',node),'Pantalon');
 assert.equal(categoryName('zh-Hans',node),'长裤');
 assert.equal(categoryName('es',node),'Trousers');
 assert.equal(categoryCopy('ht','Order'),'Lòd');
 assert.equal(categoryCopy('fr','Order'),'Ordre');
 assert.equal(categoryCopy('es','Order'),'Orden');
 assert.equal(categoryCopy('zh-Hans','Order'),'顺序');
});
