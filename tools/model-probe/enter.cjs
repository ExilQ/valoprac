// shared: enter live play. module.exports=async(p,lang)=>{}
module.exports=async(p,lang)=>{await p.goto('http://localhost:4199/',{waitUntil:'networkidle'});
 await p.locator('button').filter({hasText:lang==='en'?/Start training/i:/훈련 시작/}).first().click();await p.waitForTimeout(3500);
 await p.locator('button').filter({hasText:lang==='en'?/Click to start/i:/클릭하여 훈련 시작/}).first().click();
 for(let i=0;i<5;i++){await p.waitForTimeout(1800);if(await p.evaluate(()=>!!document.pointerLockElement))return true;const c=p.locator('button').filter({hasText:/계속하기|Continue|Resume/}).first();if(await c.count())await c.click();}
 return false;};
