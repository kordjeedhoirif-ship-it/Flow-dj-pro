const { webkit, devices } = require('playwright-core');
const assert = require('node:assert/strict');

(async()=>{
  const browser=await webkit.launch();
  try{
    const page=await browser.newPage({...devices['iPhone 13']});
    const errors=[];
    page.on('pageerror',err=>{errors.push(err.message);console.error(err)});
    page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:8765/');
    const A=page.locator('.deck.A'),B=page.locator('.deck.B');
    const tap=(root,k)=>root.locator('[data-action='+k+']:visible').first().tap();
    try{
      await page.waitForFunction(()=>[...document.querySelectorAll('.artist')].every(x=>x.textContent.startsWith('Flow ·')));
      await page.screenshot({path:'screens/touch-portrait.png',scale:'css'});
      await tap(page,'settings');
      console.log(await page.locator('#body').innerText());
      await tap(page,'close');
      await tap(A,'play');
      await page.waitForFunction(()=>document.querySelector('.track.A .timer').textContent!=='00:04.0'&&document.querySelector('.deck.A .play').classList.contains('on'));
      await tap(B,'sync');
      await tap(B,'play');
      assert.equal(await page.locator('.track.B .bpm strong').innerText(),'120.0');
      await tap(A,'loopEdit');
      await page.locator('#enableLoop').tap();
      await tap(page,'close');
      assert.equal(await A.locator('[data-action=loopEdit]').getAttribute('aria-pressed'),'true');
      await tap(A,'bank');
      await tap(A,'pad');
      assert.equal(await A.locator('.pads button.set:visible').count(),1);
      await page.setViewportSize({width:844,height:390});
      await page.screenshot({path:'screens/touch-landscape.png',scale:'css'});
      assert.deepEqual(errors,[]);
      console.log('WebKit touch test passed');
    }catch(error){
      console.log((await page.locator('body').innerText()).slice(0,600));
      await page.screenshot({path:'screens/touch-failure.png',scale:'css'});
      throw error;
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
