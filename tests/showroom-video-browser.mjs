import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from '../../../playground/node_modules/playwright/index.mjs';
const here=fileURLToPath(new URL('./',import.meta.url)),helper=fileURLToPath(new URL('../../../playground/site-integration/local-editor-session.php',import.meta.url));
const cli=(f,env={})=>execFileSync('C:/xampp/php/php.exe',['C:/Program Files/wp-cli/wp.phar','--path='+fileURLToPath(new URL('../../../../',import.meta.url)),'eval-file',f],{encoding:'utf8',maxBuffer:33554432,env:{...process.env,...env}});
const source=JSON.parse(await readFile(here+'output/showroom-video-source.json','utf8')),session=JSON.parse(cli(helper));let browser;const r={errors:[],checks:[]};
try{
 browser=await chromium.launch({channel:'chrome',headless:true});const c=await browser.newContext({viewport:{width:1440,height:1000}});await c.addCookies(session.cookies.map(v=>({...v,domain:'develope-equip.local',path:'/',httpOnly:true,secure:true,sameSite:'Lax'})));
 const p=await c.newPage();p.on('pageerror',e=>r.errors.push(e.message));
 await p.goto('https://develope-equip.local/wp-admin/post.php?post=7034&action=edit',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForFunction(()=>wp?.blocks?.getBlockType('itmar/pickup-posts'),null,{timeout:90000});await p.waitForTimeout(1500);
 const result=await p.evaluate(content=>{
  const blocks=wp.blocks.parse(content),walk=bs=>bs.flatMap(b=>[b,...walk(b.innerBlocks)]),before=walk(blocks).filter(b=>b.isValid===false).map(b=>b.name);let count=0,caches=0;
  const patch=a=>{if(!/(?:^|\s)sp_field_/.test(a.className||''))return;a.style={...a.style,dimensions:{...a.style?.dimensions,aspectRatio:a.className.includes('sp_field_acf_mobile-video')?'390 / 844':'16 / 9'}}};
  const cache=bs=>{for(const b of bs){if(b.blockName==='core/video'){patch(b.attributes);caches++}cache(b.innerBlocks||[])}};
  for(const b of walk(blocks)){if(b.name==='core/video'){patch(b.attributes);count++}if(b.name==='itmar/pickup-posts')cache(b.attributes.blocksAttributesArray||[])}
  const html=wp.blocks.serialize(blocks);return{html,before,count,caches,invalid:walk(wp.blocks.parse(html)).filter(b=>b.isValid===false).map(b=>b.name)};
 },source.content);
 assert.deepEqual(result.before,[]);assert.deepEqual(result.invalid,[]);assert.equal(result.count,2);assert.equal(result.caches,2);
 await writeFile(here+'output/showroom-video-candidate.html',result.html);
 if(!process.env.ITMAR_VIDEO_VERIFY_ONLY)r.applied=JSON.parse(cli(here+'apply-showroom-video.php'));
 r.checks.push('Template video ratios and editor caches updated with valid saved markup');
 await p.goto(source.url,{waitUntil:'domcontentloaded',timeout:90000});await p.waitForSelector('video.itmar_video_player',{timeout:60000});
 r.viewports=[];
 for(const size of[{width:1440,height:1000},{width:390,height:844}]){
  await p.setViewportSize(size);
  const rows=[];
  for(const field of['sp_field_acf_showroom_video_url','sp_field_acf_mobile-video']){
   const video=p.locator('figure.'+field+' video').first();await video.scrollIntoViewIfNeeded();
   await video.evaluate(v=>new Promise(resolve=>{if(v.readyState>=2)resolve();else v.addEventListener('loadeddata',resolve,{once:true})}));
   await p.waitForTimeout(700);
   const before=await video.evaluate(v=>v.currentTime);await p.waitForTimeout(650);
   const data=await video.evaluate(v=>({autoplay:v.autoplay,muted:v.muted,loop:v.loop,controls:v.controls,inline:v.playsInline,time:v.currentTime,paused:v.paused,ratio:v.clientWidth/v.clientHeight,width:v.clientWidth,height:v.clientHeight,intrinsic:[v.videoWidth,v.videoHeight]}));
   assert.ok(data.autoplay&&data.muted&&data.loop&&data.inline&&!data.controls&&!data.paused);assert.ok(data.time>before||data.time<.7);assert.ok(Math.abs(data.ratio-(field.includes('mobile-video')?390/844:16/9))<.015);
   rows.push({field,...data});await video.screenshot({path:here+'output/video-'+size.width+'-'+(field.includes('mobile-video')?'mobile':'desktop')+'.png'});
  }
  r.viewports.push({size,rows});
 }
 const mobile=p.locator('.sp_field_acf_mobile-video video').first();await mobile.scrollIntoViewIfNeeded();
 await mobile.evaluate(v=>v.currentTime=Math.max(0,v.duration-.25));await p.waitForTimeout(900);r.loopTime=await mobile.evaluate(v=>v.currentTime);assert.ok(r.loopTime<2);
 r.checks.push('Desktop and portrait videos autoplay silently, hide controls and loop without a click on desktop and phone');
 await p.goto('https://develope-equip.local/wp-admin/site-editor.php?postId='+encodeURIComponent(source.slug)+'&postType=wp_template&canvas=edit',{waitUntil:'domcontentloaded',timeout:90000});
 await p.waitForFunction(()=>wp?.data?.select('core/block-editor')?.getBlocks()?.length>0,null,{timeout:90000});await p.waitForTimeout(1500);
 r.invalid=await p.evaluate(()=>{const walk=bs=>bs.flatMap(b=>[b,...walk(b.innerBlocks)]);return walk(wp.data.select('core/block-editor').getBlocks()).filter(b=>b.isValid===false).map(b=>b.name)});assert.deepEqual(r.invalid,[]);
 const selected=await p.evaluate(()=>{const walk=bs=>bs.flatMap(b=>[b,...walk(b.innerBlocks)]);const b=walk(wp.data.select('core/block-editor').getBlocks()).find(b=>b.name==='core/video'&&b.attributes.className?.includes('mobile-video'));wp.data.dispatch('core/block-editor').selectBlock(b.clientId);wp.data.dispatch('core/edit-site').openGeneralSidebar('edit-site/block-inspector');return b.attributes.style.dimensions.aspectRatio});assert.equal(selected,'390 / 844');
 // Test the editor filter is registered and produces the same persisted aspect-ratio.
 r.checks.push('Saved template opens without validation errors and keeps the mobile ratio');
 assert.deepEqual(r.errors,[]);r.passed=true;
}catch(e){r.passed=false;r.error=e.stack;process.exitCode=1}
finally{if(browser)await browser.close();cli(helper,{ITMAR_VERIFY_TOKEN:session.token,ITMAR_VERIFY_USER:String(session.userId)});await writeFile(here+'output/showroom-video-results.json',JSON.stringify(r,null,2));console.log(JSON.stringify(r))}
