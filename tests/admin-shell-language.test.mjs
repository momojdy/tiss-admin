import test from 'node:test';
import assert from 'node:assert/strict';
import {WANTISS_LANGUAGES,wantissLocale} from '../src/features/admin/lib/locales.ts';
import {adminCopyKeys,translateAdmin} from '../src/features/admin/lib/adminLanguageCopy.ts';
test('all admin shell contexts have five translations',()=>{for(const key of adminCopyKeys)for(const {code,label} of WANTISS_LANGUAGES){assert.ok(translateAdmin(key,code));assert.equal(wantissLocale(label),code);}});
test('shell navigation meaning changes by selected locale',()=>{assert.equal(translateAdmin('nav.people','fr'),'Utilisateurs');assert.equal(translateAdmin('nav.operations','ht'),'Operasyon');assert.equal(translateAdmin('nav.content','zh-Hans'),'内容');assert.equal(translateAdmin('language.title','es'),'Idioma de la aplicación');});
