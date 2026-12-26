// Run from the project root with the static web/ directory served on port 8765.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required']});
  try{
    await fs.mkdir('screens',{recursive:true});
    const page=await browser.newPage({viewport:{width:1366,height:840}});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',err=>{errors.push(err.message);console.error(err)});
    page.on('console',m=>{if(['warning','error'].includes(m.type()))console.error(m.text())});
    const A=page.locator('.deck.A'),B=page.locator('.deck.B');
    const qa=s=>page.locator(s);
    const act=(root,k)=>root.locator('[data-action='+k+']:visible').first().click();
    await page.goto('http://127.0.0.1:8765/');
    await page.waitForFunction(()=>[...document.querySelectorAll('.artist')].every(x=>x.textContent.startsWith('Flow ·')));
    for(const [w,h] of [[390,844],[375,667],[667,375],[844,390],[1366,840]]){
      await page.setViewportSize({width:w,height:h});
      await page.waitForFunction(()=>document.querySelector('.wave canvas').width===Math.floor(innerWidth*devicePixelRatio));
      await page.screenshot({path:'screens/flow-'+w+'.png',fullPage:true});
      const stats=await page.evaluate(()=>{
        const qs=s=>document.querySelector(s);
        const box=s=>qs(s).getBoundingClientRect();
        return [innerWidth,document.documentElement.scrollWidth,innerHeight,document.documentElement.scrollHeight,
          box('.disc').width,box('.xf').bottom,qs('#state').textContent];
      });
      console.log('viewport',stats);
      assert.ok(stats[1]<=w+2&&stats[3]<=h+2&&stats[4]>70&&stats[5]<=h+1);
    }
    await act(page,'settings');
    const status=await qa('#body').innerText();console.log(status);
    if(process.env.REQUIRE_RUST)assert.match(status,/Rust \/ Rust/);
    await act(page,'close');
    await act(A,'play');
    await page.waitForFunction(()=>document.querySelector('.deck.A .play').classList.contains('on')&&parseFloat(document.querySelector('.fader.A .meter i').style.height)<95);
    await act(page.locator('.track.B'),'bpm');
    await qa('#keylock').click();
    await page.waitForSelector('#keylock.selected').catch(async e=>{console.log('LOCK STATUS',await qa('dialog').textContent());throw e});
    await act(page,'close');
    await act(B,'sync');
    await act(B,'play');
    assert.equal(await qa('.track.B .bpm strong').innerText(),'120.0');
    await page.waitForFunction(()=>parseFloat(document.querySelector('.fader.B .meter i').style.height)<95);
    const box=await A.locator('.disc').boundingBox();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*.85,box.y+box.height*.5,{steps:10});
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.2,{steps:10});
    await page.mouse.up();
    await page.waitForSelector('.deck.A .play.on');
    await act(A,'loop');
    assert.equal(await A.locator('[data-action=loop]').getAttribute('aria-pressed'),'true');
    await act(A,'loop');
    await act(B,'effects');
    await qa('dialog [data-control=echo]').press('ArrowRight');
    await act(page,'close');
    await act(page,'record');
    await page.waitForFunction(()=>document.querySelector('.record time').textContent==='00:01');
    await act(page,'record');
    await page.waitForSelector('dialog audio');
    const bytes=await page.evaluate(async ()=>(await (await fetch(document.querySelector('dialog audio').src)).blob()).size);
    console.log('recording bytes',bytes);assert.ok(bytes>500);
    await act(page,'close');
    await act(A,'play');await act(B,'play');
    await qa('.track.A input[type=file]').setInputFiles(path.resolve('web/media/sol.mp3'));
    await page.waitForFunction(()=>document.querySelector('.track.A .artist').textContent==='Fichier local');
    console.log('import BPM',await qa('.track.A .bpm strong').textContent());
    await page.setViewportSize({width:390,height:844});
    await act(A,'pad');assert.ok(await A.locator('.pads button.set').count());
    {
      const pads=A.locator('.pads button');
      await act(A,'fxpads');
      await pads.nth(1).click();
      assert.equal(await pads.nth(1).getAttribute('aria-pressed'),'true');
      await pads.nth(7).click();
      assert.equal(await A.locator('.pads button.set').count(),0);
      await act(A,'stems');
      await page.locator('#estimate').click();
      await page.waitForSelector('dialog',{state:'hidden'});
      await pads.nth(0).click();
      assert.equal(await pads.nth(0).getAttribute('aria-pressed'),'false');
      await pads.nth(5).click();
      assert.equal(await pads.nth(5).getAttribute('aria-pressed'),'true');
      await act(A,'stems');
      await page.locator('#original').click();
    }
    await act(A,'stems');
    for(const input of await qa('.stemFile input').all())await input.setInputFiles(path.resolve('web/media/sol.mp3'));
    await qa('#combine').click();
    await page.waitForSelector('dialog',{state:'hidden'});
    await act(A,'play');
    await A.locator('.pads button').nth(4).click();
    await act(A,'play');
    await act(A,'stems');
    await qa('#original').click();
    await page.locator('.dock button').nth(1).click();await page.waitForSelector('dialog [data-control=low]');
    await act(page,'close');
    await page.locator('.dock button').last().click();
    await qa('input[type=search]').fill('mirage');
    assert.equal(await qa('.trackItem').count(),1);
    await act(page,'close');
    // On first install the worker claims this tab. The next reload must work
    // with an offline browser, including both locally cached examples.
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForFunction(()=>[...document.querySelectorAll('.artist')].every(x=>x.textContent.startsWith('Flow ·')));
    console.log('Offline restart:',await qa('#state').textContent());
    if(process.env.REQUIRE_RUST)assert.match(await qa('#state').textContent(),/Rust/);
    await act(A,'play');
    await page.waitForFunction(()=>parseFloat(document.querySelector('.channel .meter i').style.height)<95);
    await act(A,'play');
    console.log('Offline playback OK');
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
