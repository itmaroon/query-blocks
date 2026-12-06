import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from '../../../playground/node_modules/playwright/index.mjs';
const here=fileURLToPath(new URL('./',import.meta.url)),helper=fileURLToPath(new URL('../../../playground/site-integration/local-editor-session.php',import.meta.url));
const cli=env=>execFileSync('C:/xampp/php/php.exe',['C:/Program Files/wp-cli/wp.phar','--path='+fileURLToPath(new URL('../../../../',import.meta.url)),'eval-file',helper],{encoding:'utf8',env:{...process.env,...env}});
const source=JSON.parse(await readFile(here+'output/showroom-video-source.json','utf8')),session=JSON.parse(cli());let browser,page;const r={errors:[]};
try{
 browser=await chromium.launch({channel:'chrome',headless:true});const c=await browser.newContext({viewport:{width:1440,height:1000}});await c.addCookies(session.cookies.map(v=>({...v,domain:'develope-equip.local',path:'/',httpOnly:true,secure:true,sameSite:'Lax'})));
 const p=page=await c.newPage();p.on('pageerror',e=>r.errors.push(e.message));await p.goto('https://develope-equip.local/wp-admin/site-editor.php?postId='+encodeURIComponent(source.slug)+'&postType=wp_template&canvas=edit',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForFunction(()=>wp?.data?.select('core/block-editor')?.getBlocks()?.length>0,null,{timeout:90000});await p.waitForTimeout(1500);
 const id=await p.evaluate(()=>{const walk=bs=>bs.flatMap(b=>[b,...walk(b.innerBlocks)]);const b=walk(wp.data.select('core/block-editor').getBlocks()).find(b=>b.name==='core/video'&&b.attributes.className?.includes('mobile-video'));wp.data.dispatch('core/block-editor').selectBlock(b.clientId);wp.data.dispatch('core/edit-site').openGeneralSidebar('edit-post/block');return b.clientId});
 await p.locator('.block-editor-block-inspector').waitFor({timeout:15000});
 const editPattern=p.getByRole('button',{name:'パターンを編集',exact:true});if(await editPattern.count()){await editPattern.click();await p.waitForTimeout(500);await p.evaluate(id=>wp.data.dispatch('core/block-editor').selectBlock(id),id);await p.waitForTimeout(500);}
 const inspector=p.locator('.block-editor-block-inspector');await writeFile(here+'output/video-inspector-before.html',await inspector.innerHTML());r.inspectorText=await inspector.innerText();const tab=inspector.getByRole('tab',{name:/^(スタイル|Styles)$/});if(await tab.count())await tab.first().click();else {const button=inspector.getByRole('button',{name:/^(スタイル|Styles)$/});if(await button.count())await button.first().click();}
 const select=p.getByLabel('動画の縦横比',{exact:true});await select.waitFor({timeout:15000});assert.equal(await select.inputValue(),'390 / 844');
 await select.selectOption('9 / 16');assert.equal(await p.evaluate(id=>wp.data.select('core/block-editor').getBlock(id).attributes.style.dimensions.aspectRatio,id),'9 / 16');await select.selectOption('390 / 844');
 await p.screenshot({path:here+'output/video-inspector.png'});assert.deepEqual(r.errors,[]);r.passed=true;r.options=await select.locator('option').allTextContents();
}catch(e){r.passed=false;r.error=e.stack;if(page){await page.screenshot({path:here+'output/video-inspector-failed.png'});r.debug=await page.evaluate(()=>({selected:wp.data.select('core/block-editor').getSelectedBlock()?.name,classes:wp.data.select('core/block-editor').getSelectedBlock()?.attributes.className,sidebar:document.querySelector('.interface-interface-skeleton__sidebar')?.innerText,tabs:[...document.querySelectorAll('[role=tab]')].map(e=>({label:e.textContent,selected:e.getAttribute('aria-selected')}))}));}process.exitCode=1}
finally{if(browser)await browser.close();cli({ITMAR_VERIFY_TOKEN:session.token,ITMAR_VERIFY_USER:String(session.userId)});await writeFile(here+'output/video-inspector-results.json',JSON.stringify(r,null,2));console.log(JSON.stringify(r))}
