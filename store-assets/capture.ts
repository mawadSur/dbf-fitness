import { chromium, type Page } from '@playwright/test';
const BASE='http://localhost:8232';
const OUT='/Users/mawad/Desktop/dbf/store-assets/raw';
const EMAIL=process.env.WHO||'member@dbf.demo', PASS='password123';
const DAY='44444444-4444-4444-4444-444444444401';
const routes:[string,string][]=(process.env.ROUTES||`home:/,workout:/workout,day:/workout/${DAY},food:/food,community:/community,live:/community/live,calendar:/calendar,profile:/profile,effort:/effort,notes:/notes,signin:SIGNIN`).split(',').map(s=>{const i=s.indexOf(':');return [s.slice(0,i),s.slice(i+1)] as [string,string]});
const devices={ios:{viewport:{width:430,height:873},deviceScaleFactor:3},android:{viewport:{width:405,height:696},deviceScaleFactor:1080/405}};
async function clean(p:Page){await p.evaluate(()=>{for(const el of Array.from(document.body.children)){if(el.id!=='root'&&el.tagName!=='SCRIPT'&&el.tagName!=='NOSCRIPT')el.remove();}});}
(async()=>{
 const b=await chromium.launch();
 for (const [dev,opt] of Object.entries(devices)) {
  if (process.env.DEV && process.env.DEV!==dev) continue;
  const ctx=await b.newContext({...opt,isMobile:true,hasTouch:true,colorScheme:(process.env.SCHEME as any)||'light'});
  const p=await ctx.newPage();
  if (routes.some(r=>r[1]==='SIGNIN')) { await p.goto(BASE+'/sign-in',{waitUntil:'networkidle',timeout:120000}); await p.waitForTimeout(1500); await clean(p); await p.screenshot({path:`${OUT}/${dev}-signin.png`}); }
  await p.goto(BASE+'/sign-in',{waitUntil:'networkidle',timeout:120000});
  await p.getByTestId('sign-in-email').fill(EMAIL); await p.getByTestId('sign-in-password').fill(PASS); await p.getByTestId('sign-in-submit').click();
  try{await p.waitForURL(BASE+'/',{timeout:30000});}catch(e){await p.screenshot({path:OUT+'/fail-'+dev+'.png'});console.log('SIGNIN FAIL', (await p.evaluate(()=>document.body.innerText)).slice(0,500));throw e;} await p.waitForLoadState('networkidle');
  for (const [name,route] of routes) { if(route==='SIGNIN') continue;
   try { await p.goto(BASE+route,{waitUntil:'networkidle',timeout:60000}); await p.waitForTimeout(2500); if(name==='day'&&!process.env.NOTICK){const cb=p.getByRole('checkbox');const n=await cb.count();console.log('checkboxes',n);for(let i=0;i<Math.min(2,n);i++){if((await cb.nth(i).getAttribute('aria-checked'))!=='true'){await cb.nth(i).click();await p.waitForTimeout(1200);}}} await clean(p);
   await p.screenshot({path:`${OUT}/${dev}-${name}.png`}); console.log('saved',dev,name);} catch(e){console.log('FAIL',dev,name,String(e).slice(0,200));}
  }
  await ctx.close();
 }
 await b.close();
})();
