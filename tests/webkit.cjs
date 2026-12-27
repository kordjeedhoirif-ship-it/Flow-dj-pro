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
      await page.locator('[data-deck="1"]').tap();
      await page.locator('[data-deck="0"]').tap();
      await A.locator('.pads button').nth(4).tap();
      assert.equal(await A.locator('.pads button.set:visible').count(),5);
    {
      const pads=A.locator('.pads button');
      await tap(A,'sampler');await pads.first().tap();
      await page.locator('#sampleLoop').tap();await page.locator('[data-capture="1"]').tap();
      await pads.first().tap();
      await page.waitForSelector('.pads button.sounding');await pads.first().tap();
      await tap(A,'fxpads');
      assert.match(await pads.first().innerText(),/Reverb/);
      await pads.first().tap();
      assert.equal(await pads.first().getAttribute('aria-pressed'),'true');
      await pads.last().tap();
      await tap(A,'fxpads');
      await pads.nth(1).tap();
      assert.equal(await pads.nth(1).getAttribute('aria-pressed'),'true');
      await page.screenshot({path:'screens/touch-fx.png',scale:'css'});
      await pads.nth(7).tap();
      assert.equal(await A.locator('.pads button.set').count(),0);
      await tap(A,'stems');
      await pads.first().tap();
      assert.equal(await page.locator('dialog[open]').count(),0);
      const manage=async()=>{
        await page.locator('.dock button').last().tap();
        await page.locator('#stemScan').tap();
        await page.locator('#stemChoices button').first().tap();
      };
      await manage();
      await page.locator('#estimate').tap();
      await page.waitForSelector('dialog',{state:'hidden'});
      await pads.nth(0).tap();
      assert.equal(await pads.nth(0).getAttribute('aria-pressed'),'false');
      await pads.nth(5).tap();
      assert.equal(await pads.nth(5).getAttribute('aria-pressed'),'true');
      await manage();
      await page.locator('#original').tap();
    }
      await page.setViewportSize({width:844,height:390});
      await page.waitForFunction(()=>[...document.querySelectorAll('.wave canvas')].every(canvas=>{
        if(canvas.width!==2*innerWidth)return false;
        // Look for colored waveform ink off the center line. Neither the
        // grid nor the near-black canvas background can pass this test.
        const pixels=canvas.getContext('2d').getImageData(0,Math.floor(canvas.height*.4),canvas.width,1).data;
        let signal=0;
        for(let x=0;x<pixels.length;x+=4)if(Math.abs(pixels[x]-pixels[x+2])>70)signal++;
        return signal>canvas.width*.05;
      }));
      console.log('Both waveforms visible after rotation');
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
