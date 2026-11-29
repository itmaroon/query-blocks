import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const tests=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(tests,'../../..');
const { chromium }=await import(new URL('../../../playground/node_modules/playwright/index.mjs',import.meta.url).href);
const php='C:/xampp/php/php.exe';
const wp='C:/Program Files/wp-cli/wp.phar';
const wpRoot=path.resolve(root,'..');
const helper=path.join(root,'playground/site-integration/local-editor-session.php');
const fixture=path.join(tests,'taxonomy-selection-fixture.php');
const cli=(file,args=[],env={})=>execFileSync(php,[wp,'--path='+wpRoot,'eval-file',file,...args],{encoding:'utf8',cwd:root,env:{...process.env,...env}});
const hashes=JSON.parse(cli(fixture,['hashes']));
const setup=JSON.parse(cli(fixture));
const session=JSON.parse(cli(helper));
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext();
await context.addCookies(session.cookies.map(c=>({...c,domain:'develope-equip.local',path:'/',httpOnly:true,secure:true,sameSite:'Lax'})));
const page=await context.newPage();
const checks=[];
async function open(id){
  await page.goto('https://develope-equip.local/wp-admin/post.php?post='+id+'&action=edit',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.wp?.data?.select('core/block-editor')?.getBlocks()?.some(b=>b.name==='itmar/pickup-posts'),null,{timeout:60000});
}
async function state(){
  return page.evaluate(()=>{
    const pickup=wp.data.select('core/block-editor').getBlocks().find(b=>b.name==='itmar/pickup-posts');
    const tax=[];const invalid=[];
    const walk=nodes=>nodes.forEach(b=>{if(!b.isValid)invalid.push(b.name);for(const cls of (b.attributes.className||'').split(/\s+/))if(cls.startsWith('tax_'))tax.push(cls);walk(b.innerBlocks)});
    walk(pickup.innerBlocks);
    return {display:pickup.attributes.dispTaxonomies,terms:pickup.attributes.choiceTerms,tax,invalid,pickupValid:pickup.isValid};
  });
}
try{
  // A failed lookup must preserve saved selections, rather than treating it as zero taxonomies.
  const route='**/wp-json/wp/v2/types/itmar_showroom*';
  await page.route(route,r=>r.abort('failed'));
  await open(setup.fixtures.empty);
  await page.waitForTimeout(1800);
  assert.deepEqual((await state()).display,['platform','kind']);
  checks.push('lookup failure preserves selections');
  await page.unroute(route);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>{
    const p=window.wp?.data?.select('core/block-editor')?.getBlocks()?.find(b=>b.name==='itmar/pickup-posts');
    return p && p.attributes.dispTaxonomies.length===0 && p.attributes.choiceTerms.length===0;
  },null,{timeout:30000});
  await page.waitForTimeout(500);
  assert.deepEqual((await state()).tax,[]);
  checks.push('old pattern with zero registered taxonomies is cleaned');
  await page.evaluate(()=>wp.data.dispatch('core/editor').savePost());
  assert.equal(await page.evaluate(()=>wp.data.select('core/editor').didPostSaveRequestSucceed()),true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.wp?.data?.select('core/block-editor')?.getBlocks()?.some(b=>b.name==='itmar/pickup-posts'));
  await page.waitForTimeout(1400);
  const after=await state();
  assert.equal(after.pickupValid,true);
  assert.deepEqual(after.display,[]);assert.deepEqual(after.terms,[]);assert.deepEqual(after.tax,[]);assert.deepEqual(after.invalid,[]);
  checks.push('save and reload do not recreate deleted taxonomy blocks');
  await open(setup.fixtures.valid);
  await page.waitForTimeout(1800);
  const valid=await state();
  assert.deepEqual(valid.display,['category']);
  assert.equal(valid.terms[0].term.id,setup.termId);
  assert.ok(valid.tax.includes('tax_category'));
  checks.push('registered taxonomy and selected term survive');
  // Exercise changing the post type while the old selection is still present.
  await page.evaluate(()=>{
    const p=wp.data.select('core/block-editor').getBlocks().find(b=>b.name==='itmar/pickup-posts');
    wp.data.dispatch('core/block-editor').updateBlockAttributes(p.clientId,{selectedSlug:'itmar_showroom',selectedRest:'showroom'});
  });
  await page.waitForFunction(()=>wp.data.select('core/block-editor').getBlocks().find(b=>b.name==='itmar/pickup-posts').attributes.dispTaxonomies.length===0);
  await page.waitForTimeout(500);
  assert.deepEqual((await state()).tax,[]);
  checks.push('changing post type removes unavailable taxonomy selections');
  assert.deepEqual(JSON.parse(cli(fixture,['hashes'])),hashes);
  console.log(JSON.stringify({passed:true,checks,userTemplatesUnchanged:true}));
}finally{
  await browser.close();
  cli(fixture,['cleanup']);
  cli(helper,[],{ITMAR_VERIFY_TOKEN:session.token,ITMAR_VERIFY_USER:String(session.userId)});
}
