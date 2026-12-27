import './styles.css';
import { auth, canVisit } from './services/auth.js';
import { api } from './services/api.js';
import { layout, routes } from './components/layout.js';
import { toast, confirm } from './components/ui.js';
import { fullDate, escape as e } from './utils/format.js';
import { renderLogin } from './pages/login.js';
import { renderRegister } from './pages/register.js';
import { dashboard } from './pages/dashboard.js';
import { materials } from './pages/materials.js';
import { requests, approvals } from './pages/requests.js';
import { receipts, usages, adjustments } from './pages/transactions.js';
import { history } from './pages/history.js';
import { outletReceipts } from './pages/outlet-receipts.js';
import { reports } from './pages/reports.js';
import { accounts } from './pages/accounts.js';
const pages={dashboard,materials,requests,approvals,receipts,usages,adjustments,history,reports,accounts,outletReceipts};
const app=document.querySelector('#app');
const splash=document.querySelector('#splash');
if(splash){
  const splashKey='patawi2.splash.seen';
  if(sessionStorage.getItem(splashKey)!==null){
    splash.style.pointerEvents='none';
    splash.remove();
  }else{
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animationDuration=reducedMotion?150:2000;
    const holdDuration=reducedMotion?100:600;
    const fadeDuration=reducedMotion?150:400;
    splash.classList.add('splash--animate');
    sessionStorage.setItem(splashKey,'1');
    window.setTimeout(()=>{
      splash.style.pointerEvents='none';
      let fallback;
      const removeSplash=()=>{
        window.clearTimeout(fallback);
        splash.removeEventListener('transitionend',onTransitionEnd);
        splash.remove();
      };
      const onTransitionEnd=event=>{
        if(event.target===splash&&event.propertyName==='opacity')removeSplash();
      };
      splash.addEventListener('transitionend',onTransitionEnd);
      fallback=window.setTimeout(removeSplash,fadeDuration+100);
      splash.classList.add('splash--exit');
    },animationDuration+holdDuration);
  }
}
app.addEventListener('click', ev => {
  if (ev.target.closest('.skip-link')) {
    ev.preventDefault(); document.querySelector('#main-content')?.focus();
  }
});
let activeRoute='';
let renderNumber=0;
function navigate(route){if(location.hash===`#/${route}`)render();else location.hash=`#/${route}`;}
async function render(){
  const current=++renderNumber;
  document.querySelectorAll('dialog').forEach(d=>d.close());
  try{
    const [path,query='']=location.hash.replace(/^#\/?/,'').split('?');
    let data=null;
    if(auth.signedIn()){
      try{data=await api.state();}
      catch(err){if(err.status!==401)throw err;await auth.logout();}
      if(current!==renderNumber)return;
    }
    const user=data?.users.find(u=>u.id===api.userId());
    if(!user){
      activeRoute=path==='register'?'register':'login';
      document.title=`${activeRoute==='register'?'Daftar akun':'Masuk'} · Stok PATAWI`;
      if(activeRoute==='register')renderRegister(app);else renderLogin(app,navigate);
      return;
    }
    let route=path||'dashboard';
    if(!pages[route])route='dashboard';
    if(!canVisit(user,route)){toast('Halaman ini tidak tersedia untuk role Anda.','error');navigate('dashboard');return;}
    activeRoute=route;document.title=`${routes[route][0]} · Stok PATAWI`;
    app.innerHTML=layout(user,route,route==='dashboard'?fullDate():routes[route][1]);
    const ctx={user,data,params:new URLSearchParams(query),outlet:user.outlet,refresh:render,navigate};
    const page=pages[route](ctx);const root=document.querySelector('#page');root.innerHTML=page.html;page.mount?.(root);
    const toggle=document.querySelector('.menu-toggle'),sidebar=document.querySelector('.sidebar'),backdrop=document.querySelector('.drawer-backdrop');
    const closeDrawer=()=>{document.body.classList.remove('drawer-open');backdrop.hidden=true;sidebar.removeAttribute('data-open');toggle.setAttribute('aria-expanded','false');};
    toggle.onclick=()=>{document.body.classList.add('drawer-open');backdrop.hidden=false;sidebar.setAttribute('data-open','true');toggle.setAttribute('aria-expanded','true');sidebar.querySelector('a').focus();};
    backdrop.onclick=()=>{closeDrawer();toggle.focus();};sidebar.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeDrawer));
    document.querySelector('#logout').onclick=async()=>{if(await confirm('Keluar dari aplikasi?','Anda perlu masuk lagi untuk melanjutkan.','Ya, keluar')){closeDrawer();await auth.logout();navigate('login');}};
    closeDrawer();
  }catch(err){
    if(current!==renderNumber)return;
    app.innerHTML=`<main class="recovery card"><h1>Data tidak dapat dimuat</h1><p>${e(err.message)}</p><button type="button" id="retry" class="btn primary">Coba lagi</button></main>`;
    document.querySelector('#retry').onclick=()=>render();
  }
}
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render();});
document.addEventListener('keydown',ev=>{
  if(ev.key==='Escape'&&document.body.classList.contains('drawer-open')){document.body.classList.remove('drawer-open');document.querySelector('.drawer-backdrop').hidden=true;document.querySelector('.sidebar').removeAttribute('data-open');document.querySelector('.menu-toggle').setAttribute('aria-expanded','false');document.querySelector('.menu-toggle').focus();}
  if(ev.key==='Tab'&&document.body.classList.contains('drawer-open')){const items=[...document.querySelector('.sidebar').querySelectorAll('a,button')];const first=items[0],last=items.at(-1);if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}}
});
setInterval(()=>{if(activeRoute==='dashboard'){const p=document.querySelector('.header-title p');if(p)p.textContent=fullDate();}},60000);
render();
